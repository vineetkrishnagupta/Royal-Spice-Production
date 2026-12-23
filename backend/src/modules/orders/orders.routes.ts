import type { PoolClient } from 'pg';
import { Router } from 'express';
import { z } from 'zod';
import { loadAppConfig } from '../../config/config.js';
import {
  authenticate,
  requireActiveSubscription,
  requirePermission,
  requireTenantUser,
  withReqTenant
} from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { writeAuditLog } from '../../utils/audit.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { parsePagination } from '../../utils/pagination.js';
import { allocateOrderSequence } from '../../utils/sequences.js';
import { resolveOrUpsertOrderCustomer } from '../customers/customer.service.js';
import { recalculateAndSaveOrder } from './orders.recalc.js';

export const ordersRouter = Router();
ordersRouter.use(authenticate, requireTenantUser);

const ORDER_TRANSITIONS: Record<string, string[]> = {
  draft: ['placed', 'billed', 'cancelled'],
  placed: ['preparing', 'ready', 'served', 'billed', 'cancelled'],
  preparing: ['ready', 'served', 'billed', 'cancelled'],
  ready: ['served', 'billed', 'cancelled'],
  served: ['billed', 'cancelled'],
  billed: ['partially_paid', 'paid', 'cancelled'],
  partially_paid: ['paid'],
  paid: [],
  cancelled: []
};

const OrderItemInputSchema = z.object({
  menuItemId: z.string().uuid(),
  variantId: z.string().uuid().optional().nullable(),
  modifierOptionIds: z.array(z.string().uuid()).optional().default([]),
  quantity: z.coerce.number().int().min(1).max(200),
  customUnitPrice: z.coerce.number().min(0).max(999999).optional().nullable(),
  itemNotes: z.string().trim().max(300).optional().nullable()
});

async function insertOrderItemsServerValidated(
  client: PoolClient,
  opts: {
    tenantId: string;
    orderId: string;
    userId: string;
    username: string;
    canOverridePrice: boolean;
    ipAddress?: string;
    items: Array<z.infer<typeof OrderItemInputSchema>>;
  }
) {
  const pricingModeRes = await client.query<{ gst_pricing_mode: string | null; tax_inclusive_default: boolean | null }>(
    `SELECT gst_pricing_mode, tax_inclusive_default FROM restaurant_settings WHERE tenant_id = $1`,
    [opts.tenantId]
  );
  const pricingMode = pricingModeRes.rows[0]?.gst_pricing_mode;
  const legacyDefault = pricingModeRes.rows[0]?.tax_inclusive_default;

  for (const itemIn of opts.items) {
    const menuRes = await client.query<{
      id: string;
      name: string;
      sku: string | null;
      base_price: string;
      tax_inclusive: boolean;
      food_type: string;
      kitchen_station: string;
      is_available: boolean;
      is_active: boolean;
      tax_rate_percent: string;
    }>(
      `SELECT m.id, m.name, m.sku, m.base_price, m.tax_inclusive, m.food_type,
              m.kitchen_station, m.is_available, m.is_active,
              COALESCE(tr.rate_percent, 0) AS tax_rate_percent
       FROM menu_items m
       LEFT JOIN tax_rates tr ON tr.id = m.tax_rate_id
       WHERE m.id = $1 AND m.tenant_id = $2 AND m.archived_at IS NULL`,
      [itemIn.menuItemId, opts.tenantId]
    );
    const menu = menuRes.rows[0];
    if (!menu || !menu.is_active) {
      throw new BadRequestError('Selected menu item is no longer active');
    }
    if (!menu.is_available) {
      throw new BadRequestError(`"${menu.name}" is currently marked Out of Stock`);
    }

    let unitPrice = menu.base_price;
    let variantName: string | null = null;
    let sku = menu.sku;

    if (itemIn.variantId) {
      const varRes = await client.query<{
        id: string;
        name: string;
        sku: string | null;
        price: string;
        is_available: boolean;
      }>(
        `SELECT id, name, sku, price, is_available
         FROM item_variants
         WHERE id = $1 AND menu_item_id = $2 AND tenant_id = $3 AND archived_at IS NULL`,
        [itemIn.variantId, menu.id, opts.tenantId]
      );
      const variant = varRes.rows[0];
      if (!variant || !variant.is_available) {
        throw new BadRequestError(`Selected variant for "${menu.name}" is unavailable`);
      }
      unitPrice = variant.price;
      variantName = variant.name;
      if (variant.sku) sku = variant.sku;
    }

    let priceOverrideInfo: { catalogPrice: string; overridePrice: string } | null = null;
    if (itemIn.customUnitPrice !== undefined && itemIn.customUnitPrice !== null) {
      const customNum = Number(itemIn.customUnitPrice);
      const catalogNum = Number(unitPrice);
      if (Math.abs(customNum - catalogNum) > 0.009) {
        if (!opts.canOverridePrice) {
          throw new ForbiddenError('Missing pos:apply_discount permission to change item prices');
        }
        priceOverrideInfo = {
          catalogPrice: unitPrice,
          overridePrice: customNum.toFixed(2)
        };
        unitPrice = customNum.toFixed(2);
      }
    }

    let modifiersUnitTotal = 0;
    const modSnapshots: Array<{
      modifierId: string;
      optionId: string;
      modifierName: string;
      optionName: string;
      priceDelta: string;
    }> = [];

    if (itemIn.modifierOptionIds.length > 0) {
      const modRes = await client.query<{
        option_id: string;
        modifier_id: string;
        modifier_name: string;
        option_name: string;
        price_delta: string;
      }>(
        `SELECT mo.id AS option_id, m.id AS modifier_id, m.name AS modifier_name,
                mo.name AS option_name, mo.price_delta
         FROM modifier_options mo
         JOIN modifiers m ON m.id = mo.modifier_id
         WHERE mo.id = ANY($1::uuid[]) AND mo.tenant_id = $2 AND mo.is_available = TRUE`,
        [itemIn.modifierOptionIds, opts.tenantId]
      );
      for (const mr of modRes.rows) {
        modifiersUnitTotal += Number(mr.price_delta);
        modSnapshots.push({
          modifierId: mr.modifier_id,
          optionId: mr.option_id,
          modifierName: mr.modifier_name,
          optionName: mr.option_name,
          priceDelta: mr.price_delta
        });
      }
    }

    const resolvedTaxInclusive =
      pricingMode === 'included'
        ? true
        : pricingMode === 'excluded'
        ? false
        : pricingMode === 'product_wise'
        ? menu.tax_inclusive
        : legacyDefault
        ? true
        : menu.tax_inclusive;

    const insertedItem = await client.query<{ id: string }>(
      `INSERT INTO order_items (
        tenant_id, order_id, menu_item_id, variant_id,
        item_name_snapshot, variant_name_snapshot, sku_snapshot,
        food_type_snapshot, kitchen_station_snapshot,
        quantity, unit_price, modifiers_unit_total,
        tax_rate_percent, tax_inclusive, item_notes, created_by_user_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING id`,
      [
        opts.tenantId,
        opts.orderId,
        menu.id,
        itemIn.variantId ?? null,
        menu.name,
        variantName,
        sku,
        menu.food_type,
        menu.kitchen_station,
        itemIn.quantity,
        unitPrice,
        modifiersUnitTotal.toFixed(2),
        menu.tax_rate_percent,
        resolvedTaxInclusive,
        itemIn.itemNotes ?? null,
        opts.userId
      ]
    );

    for (const ms of modSnapshots) {
      await client.query(
        `INSERT INTO order_item_modifiers (
          tenant_id, order_item_id, modifier_id, modifier_option_id,
          modifier_name_snapshot, option_name_snapshot, price_delta
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          opts.tenantId,
          insertedItem.rows[0].id,
          ms.modifierId,
          ms.optionId,
          ms.modifierName,
          ms.optionName,
          ms.priceDelta
        ]
      );
    }

    if (priceOverrideInfo) {
      await writeAuditLog(client, {
        tenantId: opts.tenantId,
        actorUserId: opts.userId,
        actorUsername: opts.username,
        actorScope: 'tenant_user',
        action: 'ORDER_ITEM_PRICE_OVERRIDE',
        entityType: 'order_item',
        entityId: insertedItem.rows[0].id,
        summary: `Price override on "${menu.name}": ₹${priceOverrideInfo.catalogPrice} -> ₹${priceOverrideInfo.overridePrice}`,
        metadata: {
          orderId: opts.orderId,
          menuItemId: menu.id,
          catalogUnitPrice: priceOverrideInfo.catalogPrice,
          overrideUnitPrice: priceOverrideInfo.overridePrice
        },
        ipAddress: opts.ipAddress
      });
    }
  }
}

function validateDiscountLimit(
  maxPct: number,
  maxAmt: number | null,
  discountType: 'none' | 'percent' | 'fixed',
  discountValue: number,
  baseAmount: number
) {
  if (discountType === 'none' || discountValue <= 0) return;
  const effectiveAmt = discountType === 'percent' ? (baseAmount * discountValue) / 100 : discountValue;
  const effectivePct = baseAmount > 0 ? (effectiveAmt / baseAmount) * 100 : 0;

  if (effectivePct > maxPct + 0.01) {
    throw new ForbiddenError(`Your role permits a maximum discount of ${maxPct}%`);
  }
  if (maxAmt !== null && effectiveAmt > maxAmt + 0.01) {
    throw new ForbiddenError(`Your role permits a maximum discount of ₹${maxAmt.toFixed(2)}`);
  }
}

export async function fetchHydratedOrder(client: PoolClient, tenantId: string, orderId: string) {
  const ordRes = await client.query(
    `SELECT o.*, dt.table_number, dt.floor_section, b.name AS branch_name,
            u.full_name AS created_by_name,
            cu.full_name AS cancelled_by_name
     FROM orders o
     LEFT JOIN dining_tables dt ON dt.id = o.table_id
     JOIN branches b ON b.id = o.branch_id
     LEFT JOIN app_users u ON u.id = o.created_by_user_id
     LEFT JOIN app_users cu ON cu.id = o.cancelled_by_user_id
     WHERE o.id = $1 AND o.tenant_id = $2`,
    [orderId, tenantId]
  );
  const order = ordRes.rows[0];
  if (!order) throw new NotFoundError('Order not found');

  const itemsRes = await client.query(
    `SELECT oi.*,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', oim.id,
                  'modifier_name', oim.modifier_name_snapshot,
                  'option_name', oim.option_name_snapshot,
                  'price_delta', oim.price_delta
                )
              ) FILTER (WHERE oim.id IS NOT NULL), '[]'
            ) AS modifiers
     FROM order_items oi
     LEFT JOIN order_item_modifiers oim ON oim.order_item_id = oi.id
     WHERE oi.order_id = $1 AND oi.tenant_id = $2
     GROUP BY oi.id
     ORDER BY oi.created_at ASC`,
    [orderId, tenantId]
  );

  const kotsRes = await client.query(
    `SELECT kt.*,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', ki.id,
                  'item_name', ki.item_name_snapshot,
                  'variant_name', ki.variant_name_snapshot,
                  'modifiers_summary', ki.modifiers_summary,
                  'quantity', ki.quantity,
                  'item_notes', ki.item_notes,
                  'status', ki.status
                )
              ) FILTER (WHERE ki.id IS NOT NULL), '[]'
            ) AS items
     FROM kot_tickets kt
     LEFT JOIN kot_items ki ON ki.kot_ticket_id = kt.id
     WHERE kt.order_id = $1 AND kt.tenant_id = $2
     GROUP BY kt.id
     ORDER BY kt.created_at ASC`,
    [orderId, tenantId]
  );

  const invRes = await client.query(
    `SELECT * FROM invoices WHERE order_id = $1 AND tenant_id = $2 ORDER BY created_at DESC`,
    [orderId, tenantId]
  );

  const payRes = await client.query(
    `SELECT p.*, pu.full_name AS received_by_name
     FROM payments p
     LEFT JOIN app_users pu ON pu.id = p.received_by_user_id
     WHERE p.order_id = $1 AND p.tenant_id = $2
     ORDER BY p.paid_at DESC`,
    [orderId, tenantId]
  );

  const refundsRes = await client.query(
    `SELECT rf.*, inv.invoice_number, pu.full_name AS processed_by_name
     FROM refunds rf
     JOIN invoices inv ON inv.id = rf.invoice_id
     LEFT JOIN app_users pu ON pu.id = rf.processed_by_user_id
     WHERE inv.order_id = $1 AND rf.tenant_id = $2
     ORDER BY rf.refunded_at DESC`,
    [orderId, tenantId]
  );

  const activityLogsRes = await client.query(
    `SELECT al.id, al.action, al.entity_type, al.entity_id, al.summary, al.metadata,
            al.actor_username,
            COALESCE(au.full_name, al.actor_username, 'System') AS actor_name,
            al.created_at
     FROM audit_logs al
     LEFT JOIN app_users au ON au.id = al.actor_user_id
     WHERE al.tenant_id = $1
       AND (
         (al.entity_type = 'order' AND al.entity_id = $2)
         OR (al.metadata->>'orderId' = $2::text)
         OR (al.entity_type = 'kot_ticket' AND al.entity_id IN (SELECT id FROM kot_tickets WHERE order_id = $2 AND tenant_id = $1))
         OR (al.entity_type = 'invoice' AND al.entity_id IN (SELECT id FROM invoices WHERE order_id = $2 AND tenant_id = $1))
         OR (al.entity_type = 'order_item' AND al.entity_id IN (SELECT id FROM order_items WHERE order_id = $2 AND tenant_id = $1))
       )
     ORDER BY al.created_at DESC`,
    [tenantId, orderId]
  );

  return {
    ...order,
    items: itemsRes.rows,
    kotTickets: kotsRes.rows,
    invoices: invRes.rows,
    payments: payRes.rows,
    refunds: refundsRes.rows,
    activityLogs: activityLogsRes.rows
  };
}

ordersRouter.get('/', requirePermission('pos:view', 'billing:view', 'reports:view'), async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 25);
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const orderType = typeof req.query.orderType === 'string' ? req.query.orderType : undefined;
    const activeOnly = req.query.activeOnly === 'true';
    const heldOnly = req.query.heldOnly === 'true';
    const rawFrom = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const rawTo = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
    const fromDate = isoDateRe.test(rawFrom) ? rawFrom : '';
    const toDate = isoDateRe.test(rawTo) ? rawTo : '';

    const allowedOrderTypes = new Set(['dine_in', 'takeaway', 'delivery']);
    const parsedOrderTypes = orderType
      ? orderType
          .split(',')
          .map((t) => t.trim())
          .filter((t) => allowedOrderTypes.has(t))
      : [];

    const data = await withReqTenant(req, async (client) => {
      const params: unknown[] = [req.auth!.tenantId];
      let where = `o.tenant_id = $1`;
      if (heldOnly) {
        where += ` AND o.is_payment_held = TRUE AND o.status IN ('billed', 'partially_paid') AND o.due_amount > 0`;
      } else if (activeOnly) {
        where += ` AND o.status NOT IN ('paid', 'cancelled')`;
      } else if (status) {
        params.push(status);
        where += ` AND o.status = $${params.length}`;
      }
      if (orderType) {
        if (parsedOrderTypes.length === 1) {
          params.push(parsedOrderTypes[0]);
          where += ` AND o.order_type = $${params.length}`;
        } else if (parsedOrderTypes.length > 1) {
          params.push(parsedOrderTypes);
          where += ` AND o.order_type = ANY($${params.length}::text[])`;
        } else {
          params.push(orderType);
          where += ` AND o.order_type = $${params.length}`;
        }
      }
      if (fromDate) {
        params.push(fromDate);
        where += ` AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`;
      }
      if (toDate) {
        params.push(toDate);
        where += ` AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`;
      }
      if (search) {
        const cleanSerialSearch = search.replace(/^#/, '');
        params.push(`%${search}%`);
        const likeParam = `$${params.length}`;
        if (/^\d+$/.test(cleanSerialSearch)) {
          params.push(Number(cleanSerialSearch));
          where += ` AND (o.order_number ILIKE ${likeParam} OR o.order_serial_number = $${params.length} OR o.daily_order_number = $${params.length} OR o.customer_name ILIKE ${likeParam} OR o.customer_phone ILIKE ${likeParam})`;
        } else {
          where += ` AND (o.order_number ILIKE ${likeParam} OR o.customer_name ILIKE ${likeParam} OR o.customer_phone ILIKE ${likeParam})`;
        }
      }

      const cntRes = await client.query<{
        cnt: string;
        open_cnt: string;
        billed_cnt: string;
        partially_paid_cnt: string;
        hold_cnt: string;
        paid_cnt: string;
        cancelled_cnt: string;
        dine_in_cnt: string;
        takeaway_cnt: string;
        delivery_cnt: string;
        total_amount: string;
        paid_amount: string;
        due_amount: string;
      }>(
        `SELECT
           COUNT(*)::text AS cnt,
           COUNT(*) FILTER (WHERE o.status NOT IN ('paid', 'cancelled'))::text AS open_cnt,
           COUNT(*) FILTER (WHERE o.status = 'billed')::text AS billed_cnt,
           COUNT(*) FILTER (WHERE o.status = 'partially_paid')::text AS partially_paid_cnt,
           COUNT(*) FILTER (WHERE o.is_payment_held = TRUE AND o.status IN ('billed', 'partially_paid') AND o.due_amount > 0)::text AS hold_cnt,
           COUNT(*) FILTER (WHERE o.status = 'paid')::text AS paid_cnt,
           COUNT(*) FILTER (WHERE o.status = 'cancelled')::text AS cancelled_cnt,
           COUNT(*) FILTER (WHERE o.order_type = 'dine_in')::text AS dine_in_cnt,
           COUNT(*) FILTER (WHERE o.order_type = 'takeaway')::text AS takeaway_cnt,
           COUNT(*) FILTER (WHERE o.order_type = 'delivery')::text AS delivery_cnt,
           COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.grand_total ELSE 0 END), 0)::text AS total_amount,
           COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.paid_amount ELSE 0 END), 0)::text AS paid_amount,
           COALESCE(SUM(CASE WHEN o.status NOT IN ('paid', 'cancelled') THEN GREATEST(o.due_amount, 0) ELSE 0 END), 0)::text AS due_amount
         FROM orders o WHERE ${where}`,
        params
      );

      params.push(limit, offset);
      const rowsRes = await client.query(
        `SELECT o.*, dt.table_number, dt.floor_section,
                (SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.prep_status <> 'cancelled') AS item_count,
                (SELECT id FROM invoices inv WHERE inv.order_id = o.id AND inv.status <> 'void' ORDER BY inv.created_at DESC LIMIT 1) AS active_invoice_id
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE ${where}
         ORDER BY o.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      const stats = cntRes.rows[0];
      return {
        items: rowsRes.rows,
        total: Number(stats.cnt),
        summary: {
          totalOrders: Number(stats.cnt),
          openOrders: Number(stats.open_cnt),
          billedOrders: Number(stats.billed_cnt),
          partiallyPaidOrders: Number(stats.partially_paid_cnt),
          holdOrders: Number(stats.hold_cnt),
          paidOrders: Number(stats.paid_cnt),
          cancelledOrders: Number(stats.cancelled_cnt),
          dineInOrders: Number(stats.dine_in_cnt),
          takeawayOrders: Number(stats.takeaway_cnt),
          deliveryOrders: Number(stats.delivery_cnt),
          totalAmount: Number(stats.total_amount),
          paidAmount: Number(stats.paid_amount),
          dueAmount: Number(stats.due_amount)
        },
        page,
        limit
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

ordersRouter.get('/:id', requirePermission('pos:view', 'billing:view', 'kot:view'), async (req, res, next) => {
  try {
    const order = await withReqTenant(req, (client) =>
      fetchHydratedOrder(client, req.auth!.tenantId!, String(req.params.id))
    );
    res.json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
});

const CreateOrderSchema = z.object({
  branchId: z.string().uuid().optional(),
  orderType: z.enum(['dine_in', 'takeaway', 'delivery']),
  tableId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().max(120).optional().nullable(),
  customerPhone: z.string().trim().max(25).optional().nullable(),
  customerGstin: z.string().trim().max(20).optional().nullable(),
  deliveryAddress: z.string().trim().max(500).optional().nullable(),
  guestCount: z.coerce.number().int().min(1).max(100).optional().default(1),
  orderNotes: z.string().trim().max(500).optional().nullable(),
  taxMode: z.enum(['cgst_sgst', 'igst']).optional(),
  items: z.array(OrderItemInputSchema).optional().default([])
});

ordersRouter.post(
  '/',
  requireActiveSubscription,
  requirePermission('pos:create_order'),
  validateBody(CreateOrderSchema),
  async (req, res, next) => {
    try {
      const cfg = loadAppConfig();
      const b = req.body;
      if (b.orderType === 'delivery' && !cfg.features.enableDelivery) {
        throw new ForbiddenError('Delivery orders are disabled in platform configuration');
      }
      if (b.orderType === 'dine_in' && !b.tableId) {
        throw new BadRequestError('Please select a dining table for dine-in orders');
      }

      const hydrated = await withReqTenant(req, async (client) => {
        // Check monthly order plan limit
        const monthCountRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM orders
           WHERE tenant_id = $1 AND created_at >= date_trunc('month', NOW())`,
          [req.auth!.tenantId]
        );
        const monthlyCount = Number(monthCountRes.rows[0].cnt);
        const limit = req.auth!.subscription?.limits.monthlyOrders ?? 500;
        if (monthlyCount >= limit) {
          throw new ForbiddenError(
            `Monthly plan order limit reached (${limit}). Upgrade your subscription plan.`,
            'PLAN_LIMIT_REACHED'
          );
        }

        let branchId = b.branchId || req.auth!.branchId;
        if (!branchId) {
          const br = await client.query<{ id: string }>(
            `SELECT id FROM branches WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY is_default DESC LIMIT 1`,
            [req.auth!.tenantId]
          );
          branchId = br.rows[0]?.id;
        }
        if (!branchId) throw new BadRequestError('No active branch available');

        if (b.orderType === 'dine_in' && b.tableId) {
          const tblRes = await client.query<{
            id: string;
            table_number: string;
            branch_id: string;
            active_order_id: string | null;
          }>(
            `SELECT id, table_number, branch_id, active_order_id
             FROM dining_tables
             WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL FOR UPDATE`,
            [b.tableId, req.auth!.tenantId]
          );
          const tbl = tblRes.rows[0];
          if (!tbl) throw new BadRequestError('Selected dining table not found');
          if (tbl.active_order_id) {
            throw new ConflictError(`Table ${tbl.table_number} already has an active order`);
          }
          branchId = tbl.branch_id;
        }

        const seqAlloc = await allocateOrderSequence(client, req.auth!.tenantId!);
        const { businessDate, dailyOrderNumber, orderSerialNumber, orderNumber, gstMode } = seqAlloc;

        const resolvedCustomer = await resolveOrUpsertOrderCustomer(client, {
          tenantId: req.auth!.tenantId!,
          customerId: b.customerId ?? null,
          customerName: b.customerName ?? null,
          customerPhone: b.customerPhone ?? null,
          customerGstin: b.customerGstin ?? null,
          deliveryAddress: b.deliveryAddress ?? null
        });

        const orderRes = await client.query<{ id: string }>(
          `INSERT INTO orders (
            tenant_id, branch_id, business_date, daily_order_number, order_serial_number,
            order_number, order_type, status, table_id,
            customer_id, customer_name, customer_phone, customer_gstin, delivery_address,
            guest_count, order_notes, tax_mode, created_by_user_id, updated_by_user_id
          ) VALUES ($1, $2, $3::date, $4, $5, $6, $7, 'draft', $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $17)
          RETURNING id`,
          [
            req.auth!.tenantId,
            branchId,
            businessDate,
            dailyOrderNumber,
            orderSerialNumber,
            orderNumber,
            b.orderType,
            b.tableId ?? null,
            resolvedCustomer.customerId,
            resolvedCustomer.customerName,
            resolvedCustomer.customerPhone,
            resolvedCustomer.customerGstin,
            resolvedCustomer.deliveryAddress,
            b.guestCount,
            b.orderNotes ?? null,
            b.taxMode ?? gstMode,
            req.auth!.userId
          ]
        );
        const orderId = orderRes.rows[0].id;

        if (b.orderType === 'dine_in' && b.tableId) {
          await client.query(
            `UPDATE dining_tables SET status = 'occupied', active_order_id = $1 WHERE id = $2 AND tenant_id = $3`,
            [orderId, b.tableId, req.auth!.tenantId]
          );
        }

        if (b.items.length > 0) {
          const canOverridePrice =
            req.auth!.permissions.includes('pos:apply_discount') ||
            req.auth!.roles.some((r) => r.slug === 'owner');
          await insertOrderItemsServerValidated(client, {
            tenantId: req.auth!.tenantId!,
            orderId,
            userId: req.auth!.userId,
            username: req.auth!.username,
            canOverridePrice,
            ipAddress: req.ip,
            items: b.items
          });
        }

        await recalculateAndSaveOrder(client, req.auth!.tenantId!, orderId);

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_CREATED',
          entityType: 'order',
          entityId: orderId,
          summary: `Created ${b.orderType} order ${orderNumber} (Serial #${orderSerialNumber})`,
          metadata: {
            businessDate,
            dailyOrderNumber,
            orderSerialNumber
          },
          ipAddress: req.ip
        });

        return fetchHydratedOrder(client, req.auth!.tenantId!, orderId);
      });

      res.status(201).json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.post(
  '/:id/items',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'pos:create_order'),
  validateBody(z.object({ items: z.array(OrderItemInputSchema).min(1) })),
  async (req, res, next) => {
    try {
      const hydrated = await withReqTenant(req, async (client) => {
        const ordRes = await client.query<{ id: string; order_number: string; status: string }>(
          `SELECT id, order_number, status FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status === 'billed') {
          throw new ConflictError('Order already has an active bill. Reopen the bill to modify items.');
        }
        if (['partially_paid', 'paid', 'cancelled'].includes(ord.status)) {
          throw new ConflictError(`Cannot add items to a ${ord.status.replace('_', ' ')} order`);
        }

        const canOverridePrice =
          req.auth!.permissions.includes('pos:apply_discount') ||
          req.auth!.roles.some((r) => r.slug === 'owner');
        await insertOrderItemsServerValidated(client, {
          tenantId: req.auth!.tenantId!,
          orderId: ord.id,
          userId: req.auth!.userId,
          username: req.auth!.username,
          canOverridePrice,
          ipAddress: req.ip,
          items: req.body.items
        });

        await client.query(`UPDATE orders SET updated_by_user_id = $1 WHERE id = $2`, [req.auth!.userId, ord.id]);
        await recalculateAndSaveOrder(client, req.auth!.tenantId!, ord.id);
        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_ITEMS_ADDED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Added ${req.body.items.length} line item(s) to order ${ord.order_number}`,
          metadata: { orderId: ord.id, addedCount: req.body.items.length },
          ipAddress: req.ip
        });
        return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
      });

      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

const UpdateOrderItemSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(200).optional(),
  itemNotes: z.string().trim().max(300).optional().nullable(),
  discountType: z.enum(['none', 'percent', 'fixed']).optional(),
  discountValue: z.coerce.number().min(0).optional()
});

ordersRouter.patch(
  '/:id/items/:itemId',
  requireActiveSubscription,
  requirePermission('pos:update_order'),
  validateBody(UpdateOrderItemSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const hydrated = await withReqTenant(req, async (client) => {
        const ordRes = await client.query<{ id: string; status: string }>(
          `SELECT id, status FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status === 'billed') {
          throw new ConflictError('Order already has an active bill. Reopen the bill to modify items.');
        }
        if (['partially_paid', 'paid', 'cancelled'].includes(ord.status)) {
          throw new ConflictError(`Cannot edit items on a ${ord.status.replace('_', ' ')} order`);
        }

        const itemRes = await client.query<{
          id: string;
          item_name_snapshot: string;
          quantity: number;
          kot_sent_qty: number;
          unit_price: string;
          modifiers_unit_total: string;
        }>(
          `SELECT id, item_name_snapshot, quantity, kot_sent_qty, unit_price, modifiers_unit_total
           FROM order_items WHERE id = $1 AND order_id = $2 AND tenant_id = $3 FOR UPDATE`,
          [req.params.itemId, ord.id, req.auth!.tenantId]
        );
        const item = itemRes.rows[0];
        if (!item) throw new NotFoundError('Order item not found');

        if (b.quantity !== undefined && b.quantity < item.kot_sent_qty) {
          throw new ConflictError(`Cannot reduce quantity below already-sent KOT quantity (${item.kot_sent_qty})`);
        }

        if (b.discountType && b.discountType !== 'none' && (b.discountValue ?? 0) > 0) {
          if (!req.auth!.permissions.includes('pos:apply_discount') && !req.auth!.roles.some((r) => r.slug === 'owner')) {
            throw new ForbiddenError('Missing pos:apply_discount permission');
          }
          const qty = b.quantity ?? item.quantity;
          const gross = (Number(item.unit_price) + Number(item.modifiers_unit_total)) * qty;
          validateDiscountLimit(
            req.auth!.maxDiscountPercent,
            req.auth!.maxDiscountAmount,
            b.discountType,
            b.discountValue ?? 0,
            gross
          );
        }

        await client.query(
          `UPDATE order_items
           SET quantity = COALESCE($1, quantity),
               item_notes = COALESCE($2, item_notes),
               discount_type = COALESCE($3, discount_type),
               discount_value = COALESCE($4, discount_value)
           WHERE id = $5 AND tenant_id = $6`,
          [
            b.quantity ?? null,
            b.itemNotes === undefined ? null : b.itemNotes,
            b.discountType ?? null,
            b.discountValue ?? null,
            item.id,
            req.auth!.tenantId
          ]
        );

        await recalculateAndSaveOrder(client, req.auth!.tenantId!, ord.id);
        const changeParts: string[] = [];
        if (b.quantity !== undefined && b.quantity !== item.quantity) {
          changeParts.push(`qty ${item.quantity} → ${b.quantity}`);
        }
        if (b.itemNotes !== undefined) changeParts.push('notes updated');
        if (b.discountType && b.discountType !== 'none') changeParts.push(`discount ${b.discountType} (${b.discountValue ?? 0})`);
        if (changeParts.length > 0) {
          await writeAuditLog(client, {
            tenantId: req.auth!.tenantId!,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            actorScope: 'tenant_user',
            action: 'ORDER_ITEM_UPDATED',
            entityType: 'order_item',
            entityId: item.id,
            summary: `Updated "${item.item_name_snapshot}" (${changeParts.join(', ')})`,
            metadata: { orderId: ord.id, orderItemId: item.id },
            ipAddress: req.ip
          });
        }
        return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.delete(
  '/:id/items/:itemId',
  requireActiveSubscription,
  requirePermission('pos:update_order'),
  async (req, res, next) => {
    try {
      const rawReason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
      const hydrated = await withReqTenant(req, async (client) => {
        const ordRes = await client.query<{ id: string; status: string }>(
          `SELECT id, status FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status === 'billed') {
          throw new ConflictError('Order already has an active bill. Reopen the bill to remove items.');
        }
        if (['partially_paid', 'paid', 'cancelled'].includes(ord.status)) {
          throw new ConflictError(`Cannot remove items from a ${ord.status.replace('_', ' ')} order`);
        }

        const itemRes = await client.query<{
          id: string;
          item_name_snapshot: string;
          kot_sent_qty: number;
          prep_status: string;
        }>(
          `SELECT id, item_name_snapshot, kot_sent_qty, prep_status
           FROM order_items WHERE id = $1 AND order_id = $2 AND tenant_id = $3 FOR UPDATE`,
          [req.params.itemId, ord.id, req.auth!.tenantId]
        );
        const item = itemRes.rows[0];
        if (!item) throw new NotFoundError('Order item not found');
        if (item.prep_status === 'cancelled') {
          return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
        }

        const refCheck = await client.query<{ has_refs: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM invoice_items WHERE order_item_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM kot_items WHERE order_item_id = $1 AND tenant_id = $2)
           ) AS has_refs`,
          [item.id, req.auth!.tenantId]
        );
        const hasRefs = Boolean(refCheck.rows[0]?.has_refs);

        if (item.kot_sent_qty > 0 || hasRefs) {
          await client.query(
            `UPDATE order_items SET prep_status = 'cancelled' WHERE id = $1 AND tenant_id = $2`,
            [item.id, req.auth!.tenantId]
          );
          await client.query(
            `UPDATE kot_items
             SET status = 'cancelled', updated_by_user_id = $3
             WHERE order_item_id = $1 AND tenant_id = $2 AND status <> 'cancelled'`,
            [item.id, req.auth!.tenantId, req.auth!.userId]
          );
          await writeAuditLog(client, {
            tenantId: req.auth!.tenantId!,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            actorScope: 'tenant_user',
            action: 'ORDER_ITEM_CANCELLED',
            entityType: 'order_item',
            entityId: item.id,
            summary: `Cancelled ${item.kot_sent_qty > 0 ? 'kitchen-sent' : 'billed-ref'} item "${item.item_name_snapshot}" on order${
              rawReason ? ` (${rawReason})` : ''
            }`,
            metadata: { orderId: ord.id, kotSentQty: item.kot_sent_qty, reason: rawReason || null },
            ipAddress: req.ip
          });
        } else {
          await client.query(`DELETE FROM order_items WHERE id = $1 AND tenant_id = $2`, [item.id, req.auth!.tenantId]);
          await writeAuditLog(client, {
            tenantId: req.auth!.tenantId!,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            actorScope: 'tenant_user',
            action: 'ORDER_ITEM_REMOVED',
            entityType: 'order',
            entityId: ord.id,
            summary: `Removed unsent item "${item.item_name_snapshot}" from order`,
            metadata: { orderId: ord.id, itemName: item.item_name_snapshot },
            ipAddress: req.ip
          });
        }

        await recalculateAndSaveOrder(client, req.auth!.tenantId!, ord.id);
        return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.post(
  '/:id/reopen',
  requireActiveSubscription,
  requirePermission('pos:update_order'),
  async (req, res, next) => {
    try {
      const hydrated = await withReqTenant(req, async (client) => {
        const ordRes = await client.query<{ id: string; status: string; paid_amount: string }>(
          `SELECT id, status, paid_amount FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status !== 'billed') {
          throw new ConflictError(`Only unpaid billed orders can be reopened (current: ${ord.status})`);
        }
        if (Number(ord.paid_amount || 0) > 0) {
          throw new ConflictError('Cannot reopen an order that already has recorded payments');
        }

        const payCheck = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM payments WHERE order_id = $1 AND tenant_id = $2`,
          [ord.id, req.auth!.tenantId]
        );
        if (Number(payCheck.rows[0].cnt) > 0) {
          throw new ConflictError('Cannot reopen an order with recorded payment transactions');
        }

        const voidedRes = await client.query<{ id: string; invoice_number: string }>(
          `UPDATE invoices
           SET status = 'void',
               voided_at = NOW(),
               voided_by_user_id = $3,
               void_reason = 'Reopened from POS for order edit',
               idempotency_key = NULL
           WHERE order_id = $1 AND tenant_id = $2 AND status = 'issued'
           RETURNING id, invoice_number`,
          [ord.id, req.auth!.tenantId, req.auth!.userId]
        );

        const kotSentRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt
           FROM order_items
           WHERE order_id = $1 AND tenant_id = $2 AND prep_status <> 'cancelled' AND kot_sent_qty > 0`,
          [ord.id, req.auth!.tenantId]
        );
        const nextStatus = Number(kotSentRes.rows[0].cnt) > 0 ? 'placed' : 'draft';

        await client.query(
          `UPDATE orders
           SET status = $1,
               billed_at = NULL,
               is_payment_held = FALSE,
               payment_hold_note = NULL,
               payment_held_at = NULL,
               payment_held_by_user_id = NULL,
               updated_by_user_id = $2
           WHERE id = $3 AND tenant_id = $4`,
          [nextStatus, req.auth!.userId, ord.id, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_REOPENED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Reopened billed order for item modification${
            voidedRes.rows[0] ? ` (voided unpaid ${voidedRes.rows[0].invoice_number})` : ''
          }`,
          ipAddress: req.ip
        });

        return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.patch(
  '/:id/discount',
  requireActiveSubscription,
  requirePermission('pos:apply_discount'),
  validateBody(
    z.object({
      discountType: z.enum(['none', 'percent', 'fixed']),
      discountValue: z.coerce.number().min(0),
      discountReason: z.string().trim().max(250).optional().nullable()
    })
  ),
  async (req, res, next) => {
    try {
      const b = req.body;
      const hydrated = await withReqTenant(req, async (client) => {
        const ordRes = await client.query<{ id: string; status: string; subtotal: string; item_discount_total: string }>(
          `SELECT id, status, subtotal, item_discount_total FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (['paid', 'cancelled'].includes(ord.status)) {
          throw new ConflictError(`Cannot modify discount on a ${ord.status} order`);
        }

        const base = Math.max(0, Number(ord.subtotal) - Number(ord.item_discount_total));
        if (!req.auth!.roles.some((r) => r.slug === 'owner')) {
          validateDiscountLimit(
            req.auth!.maxDiscountPercent,
            req.auth!.maxDiscountAmount,
            b.discountType,
            b.discountValue,
            base
          );
        }

        await client.query(
          `UPDATE orders
           SET discount_type = $1, discount_value = $2, discount_reason = $3, updated_by_user_id = $4
           WHERE id = $5 AND tenant_id = $6`,
          [b.discountType, b.discountValue, b.discountReason ?? null, req.auth!.userId, ord.id, req.auth!.tenantId]
        );

        await recalculateAndSaveOrder(client, req.auth!.tenantId!, ord.id);
        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_DISCOUNT_APPLIED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Applied ${b.discountType} discount (${b.discountValue})`,
          ipAddress: req.ip
        });
        return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.patch(
  '/:id/details',
  requireActiveSubscription,
  requirePermission('pos:update_order'),
  validateBody(
    z.object({
      customerId: z.string().uuid().optional().nullable(),
      customerName: z.string().trim().max(120).optional().nullable(),
      customerPhone: z.string().trim().max(25).optional().nullable(),
      customerGstin: z.string().trim().max(20).optional().nullable(),
      deliveryAddress: z.string().trim().max(500).optional().nullable(),
      orderNotes: z.string().trim().max(500).optional().nullable(),
      taxMode: z.enum(['cgst_sgst', 'igst']).optional()
    })
  ),
  async (req, res, next) => {
    try {
      const b = req.body;
      const hydrated = await withReqTenant(req, async (client) => {
        const ordRes = await client.query<{
          id: string;
          status: string;
          customer_id: string | null;
          customer_name: string | null;
          customer_phone: string | null;
          customer_gstin: string | null;
          delivery_address: string | null;
        }>(
          `SELECT id, status, customer_id, customer_name, customer_phone, customer_gstin, delivery_address
           FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const existingOrd = ordRes.rows[0];
        if (!existingOrd) throw new NotFoundError('Order not found');
        if (['paid', 'cancelled'].includes(existingOrd.status)) {
          throw new ConflictError('Cannot modify a closed order');
        }

        let nextCustomerId = existingOrd.customer_id;
        let nextCustomerName = b.customerName === undefined ? existingOrd.customer_name : b.customerName;
        let nextCustomerPhone = b.customerPhone === undefined ? existingOrd.customer_phone : b.customerPhone;
        let nextCustomerGstin = b.customerGstin === undefined ? existingOrd.customer_gstin : b.customerGstin;
        let nextDeliveryAddress = b.deliveryAddress === undefined ? existingOrd.delivery_address : b.deliveryAddress;

        const touchedCustomer =
          b.customerId !== undefined ||
          b.customerName !== undefined ||
          b.customerPhone !== undefined ||
          b.customerGstin !== undefined ||
          b.deliveryAddress !== undefined;

        if (touchedCustomer) {
          const phoneChanged =
            b.customerPhone !== undefined &&
            (b.customerPhone || '').trim() !== (existingOrd.customer_phone || '').trim();
          const resolved = await resolveOrUpsertOrderCustomer(client, {
            tenantId: req.auth!.tenantId!,
            customerId:
              b.customerId !== undefined ? b.customerId : phoneChanged ? null : existingOrd.customer_id,
            customerName: nextCustomerName,
            customerPhone: nextCustomerPhone,
            customerGstin: nextCustomerGstin,
            deliveryAddress: nextDeliveryAddress
          });
          nextCustomerId = resolved.customerId;
          nextCustomerName = resolved.customerName;
          nextCustomerPhone = resolved.customerPhone;
          nextCustomerGstin = resolved.customerGstin;
          nextDeliveryAddress = resolved.deliveryAddress;
        }

        await client.query(
          `UPDATE orders
           SET customer_id = $1,
               customer_name = $2,
               customer_phone = $3,
               customer_gstin = $4,
               delivery_address = $5,
               order_notes = COALESCE($6, order_notes),
               tax_mode = COALESCE($7, tax_mode),
               updated_by_user_id = $8
           WHERE id = $9 AND tenant_id = $10`,
          [
            nextCustomerId,
            nextCustomerName,
            nextCustomerPhone,
            nextCustomerGstin,
            nextDeliveryAddress,
            b.orderNotes === undefined ? null : b.orderNotes,
            b.taxMode ?? null,
            req.auth!.userId,
            req.params.id,
            req.auth!.tenantId
          ]
        );

        await recalculateAndSaveOrder(client, req.auth!.tenantId!, String(req.params.id));
        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_DETAILS_UPDATED',
          entityType: 'order',
          entityId: existingOrd.id,
          summary: `Updated customer details, notes, or tax mode (${Object.keys(b).join(', ')})`,
          metadata: { orderId: existingOrd.id, changedFields: Object.keys(b) },
          ipAddress: req.ip
        });
        return fetchHydratedOrder(client, req.auth!.tenantId!, String(req.params.id));
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.patch(
  '/:id/charges',
  requireActiveSubscription,
  requirePermission('pos:update_order'),
  validateBody(
    z.object({
      serviceChargeOverride: z.boolean().nullable().optional(),
      packagingChargeOverride: z.coerce.number().min(0).max(50000).nullable().optional(),
      deliveryChargeOverride: z.coerce.number().min(0).max(50000).nullable().optional()
    })
  ),
  async (req, res, next) => {
    try {
      const b = req.body;
      const hydrated = await withReqTenant(req, async (client) => {
        const ordRes = await client.query<{ id: string; order_number: string; status: string }>(
          `SELECT id, order_number, status FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status === 'billed') {
          throw new ConflictError('Order already has an active bill. Reopen the bill to change charges.');
        }
        if (['partially_paid', 'paid', 'cancelled'].includes(ord.status)) {
          throw new ConflictError(`Cannot change charges on a ${ord.status.replace('_', ' ')} order`);
        }

        const updates: string[] = [`updated_by_user_id = $1`];
        const params: unknown[] = [req.auth!.userId];

        if (b.serviceChargeOverride !== undefined) {
          params.push(b.serviceChargeOverride);
          updates.push(`service_charge_override = $${params.length}`);
        }
        if (b.packagingChargeOverride !== undefined) {
          params.push(
            b.packagingChargeOverride === null ? null : Number(b.packagingChargeOverride).toFixed(2)
          );
          updates.push(`packaging_charge_override = $${params.length}`);
        }
        if (b.deliveryChargeOverride !== undefined) {
          params.push(
            b.deliveryChargeOverride === null ? null : Number(b.deliveryChargeOverride).toFixed(2)
          );
          updates.push(`delivery_charge_override = $${params.length}`);
        }

        params.push(ord.id, req.auth!.tenantId);
        await client.query(
          `UPDATE orders SET ${updates.join(', ')} WHERE id = $${params.length - 1} AND tenant_id = $${params.length}`,
          params
        );

        await recalculateAndSaveOrder(client, req.auth!.tenantId!, ord.id);
        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_CHARGES_UPDATED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Updated charges overrides on ${ord.order_number}`,
          metadata: { orderId: ord.id, ...b },
          ipAddress: req.ip
        });
        return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.patch(
  '/:id/status',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'kot:update_status'),
  validateBody(
    z.object({
      status: z.enum(['placed', 'preparing', 'ready', 'served'])
    })
  ),
  async (req, res, next) => {
    try {
      const hydrated = await withReqTenant(req, async (client) => {
        const cur = await client.query<{ id: string; status: string; order_number: string }>(
          `SELECT id, status, order_number FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const ord = cur.rows[0];
        if (!ord) throw new NotFoundError('Order not found');

        const allowed = ORDER_TRANSITIONS[ord.status] || [];
        if (!allowed.includes(req.body.status)) {
          throw new ConflictError(`Invalid order status transition: ${ord.status} -> ${req.body.status}`);
        }

        await client.query(
          `UPDATE orders SET status = $1, updated_by_user_id = $2 WHERE id = $3 AND tenant_id = $4`,
          [req.body.status, req.auth!.userId, ord.id, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_STATUS_UPDATED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Order ${ord.order_number} transitioned ${ord.status} -> ${req.body.status}`,
          ipAddress: req.ip
        });

        return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.post(
  '/:id/transfer-table',
  requireActiveSubscription,
  requirePermission('pos:transfer_merge_table'),
  validateBody(z.object({ targetTableId: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const hydrated = await withReqTenant(req, async (client) => {
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          order_type: string;
          status: string;
          table_id: string | null;
        }>(
          `SELECT id, order_number, order_type, status, table_id
           FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.order_type !== 'dine_in') throw new BadRequestError('Only dine-in orders can transfer tables');
        if (['paid', 'cancelled'].includes(ord.status)) throw new ConflictError('Cannot transfer a closed order');

        const targetRes = await client.query<{ id: string; table_number: string; active_order_id: string | null }>(
          `SELECT id, table_number, active_order_id
           FROM dining_tables WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL FOR UPDATE`,
          [req.body.targetTableId, req.auth!.tenantId]
        );
        const target = targetRes.rows[0];
        if (!target) throw new NotFoundError('Target table not found');
        if (target.active_order_id) {
          throw new ConflictError(`Target table ${target.table_number} already has an active order`);
        }

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL WHERE id = $1 AND tenant_id = $2`,
            [ord.table_id, req.auth!.tenantId]
          );
        }

        await client.query(
          `UPDATE dining_tables SET status = 'occupied', active_order_id = $1 WHERE id = $2 AND tenant_id = $3`,
          [ord.id, target.id, req.auth!.tenantId]
        );
        await client.query(
          `UPDATE orders SET table_id = $1, updated_by_user_id = $2 WHERE id = $3 AND tenant_id = $4`,
          [target.id, req.auth!.userId, ord.id, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_TABLE_TRANSFERRED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Transferred order ${ord.order_number} to table ${target.table_number}`,
          ipAddress: req.ip
        });

        return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.post(
  '/:id/merge',
  requireActiveSubscription,
  requirePermission('pos:transfer_merge_table'),
  validateBody(z.object({ sourceOrderId: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const hydrated = await withReqTenant(req, async (client) => {
        if (req.params.id === req.body.sourceOrderId) {
          throw new BadRequestError('Cannot merge an order into itself');
        }
        const targetRes = await client.query<{ id: string; order_number: string; status: string }>(
          `SELECT id, order_number, status FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const sourceRes = await client.query<{ id: string; order_number: string; status: string; table_id: string | null }>(
          `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.body.sourceOrderId, req.auth!.tenantId]
        );
        const target = targetRes.rows[0];
        const source = sourceRes.rows[0];
        if (!target || !source) throw new NotFoundError('Order not found');
        if (['billed', 'partially_paid', 'paid', 'cancelled'].includes(target.status)) {
          throw new ConflictError('Target order cannot receive merged items in its current state');
        }
        if (['billed', 'partially_paid', 'paid', 'cancelled'].includes(source.status)) {
          throw new ConflictError('Source order cannot be merged in its current state');
        }

        await client.query(`UPDATE order_items SET order_id = $1 WHERE order_id = $2 AND tenant_id = $3`, [
          target.id,
          source.id,
          req.auth!.tenantId
        ]);
        await client.query(`UPDATE kot_tickets SET order_id = $1 WHERE order_id = $2 AND tenant_id = $3`, [
          target.id,
          source.id,
          req.auth!.tenantId
        ]);

        if (source.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL WHERE id = $1 AND tenant_id = $2`,
            [source.table_id, req.auth!.tenantId]
          );
        }

        await client.query(
          `UPDATE orders
           SET status = 'cancelled', cancellation_reason = $1, cancelled_by_user_id = $2, closed_at = NOW()
           WHERE id = $3 AND tenant_id = $4`,
          [`Merged into ${target.order_number}`, req.auth!.userId, source.id, req.auth!.tenantId]
        );

        await recalculateAndSaveOrder(client, req.auth!.tenantId!, target.id);

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDERS_MERGED',
          entityType: 'order',
          entityId: target.id,
          summary: `Merged order ${source.order_number} into ${target.order_number}`,
          ipAddress: req.ip
        });

        return fetchHydratedOrder(client, req.auth!.tenantId!, target.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.post(
  '/:id/cancel',
  requireActiveSubscription,
  requirePermission('pos:cancel_order'),
  validateBody(z.object({ reason: z.string().trim().min(2).max(300) })),
  async (req, res, next) => {
    try {
      const hydrated = await withReqTenant(req, async (client) => {
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          status: string;
          table_id: string | null;
          paid_amount: string;
        }>(
          `SELECT id, order_number, status, table_id, paid_amount
           FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status === 'paid' || Number(ord.paid_amount) > 0) {
          throw new ConflictError('Orders with recorded payments cannot be cancelled; void or refund the invoice instead');
        }
        if (ord.status === 'cancelled') {
          throw new ConflictError('Order is already cancelled');
        }

        await client.query(
          `UPDATE orders
           SET status = 'cancelled', cancellation_reason = $1, cancelled_by_user_id = $2, closed_at = NOW()
           WHERE id = $3 AND tenant_id = $4`,
          [req.body.reason, req.auth!.userId, ord.id, req.auth!.tenantId]
        );
        await client.query(
          `UPDATE kot_tickets SET status = 'cancelled' WHERE order_id = $1 AND tenant_id = $2 AND status <> 'completed'`,
          [ord.id, req.auth!.tenantId]
        );
        await client.query(
          `UPDATE invoices SET status = 'void', voided_at = NOW(), voided_by_user_id = $1, void_reason = $2
           WHERE order_id = $3 AND tenant_id = $4 AND status = 'issued'`,
          [req.auth!.userId, req.body.reason, ord.id, req.auth!.tenantId]
        );

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, req.auth!.tenantId, ord.id]
          );
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_CANCELLED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Cancelled order ${ord.order_number}: ${req.body.reason}`,
          ipAddress: req.ip
        });

        return fetchHydratedOrder(client, req.auth!.tenantId!, ord.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);
