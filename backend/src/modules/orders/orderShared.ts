import type { PoolClient } from 'pg';
import { z } from 'zod';
import { loadAppConfig } from '../../config/config.js';
import { writeAuditLog } from '../../utils/audit.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { allocateOrderSequence } from '../../utils/sequences.js';
import { resolveOrUpsertOrderCustomer } from '../customers/customer.service.js';
import { recalculateAndSaveOrder } from './orders.recalc.js';

export const OrderItemInputSchema = z.object({
  menuItemId: z.string().uuid(),
  variantId: z.string().uuid().optional().nullable(),
  modifierOptionIds: z.array(z.string().uuid()).optional().default([]),
  quantity: z.coerce.number().int().min(1).max(200),
  customUnitPrice: z.coerce.number().min(0).max(999999).optional().nullable(),
  itemNotes: z.string().trim().max(300).optional().nullable()
});

export type OrderItemInput = z.infer<typeof OrderItemInputSchema>;

export interface ResolvedOrderLine {
  menuItemId: string;
  variantId: string | null;
  modifierOptionIds: string[];
  itemName: string;
  variantName: string | null;
  sku: string | null;
  foodType: string;
  kitchenStation: string;
  quantity: number;
  unitPrice: string;
  modifiersUnitTotal: string;
  taxRatePercent: string;
  taxInclusive: boolean;
  itemNotes: string | null;
  modSnapshots: Array<{
    modifierId: string;
    optionId: string;
    modifierName: string;
    optionName: string;
    priceDelta: string;
  }>;
  priceOverrideInfo: { catalogPrice: string; overridePrice: string } | null;
}

/**
 * Validates menu items, variants, modifiers, GST slabs, and price overrides against current database truth.
 * Shared cleanly between temp draft previewing and committed official order creation.
 */
export async function resolveValidatedOrderLines(
  client: PoolClient,
  opts: {
    tenantId: string;
    canOverridePrice: boolean;
    items: OrderItemInput[];
  }
): Promise<ResolvedOrderLine[]> {
  const resolved: ResolvedOrderLine[] = [];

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
    const modSnapshots: ResolvedOrderLine['modSnapshots'] = [];
    const optIds = itemIn.modifierOptionIds || [];

    if (optIds.length > 0) {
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
        [optIds, opts.tenantId]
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

    resolved.push({
      menuItemId: menu.id,
      variantId: itemIn.variantId ?? null,
      modifierOptionIds: modSnapshots.map((m) => m.optionId),
      itemName: menu.name,
      variantName,
      sku,
      foodType: menu.food_type,
      kitchenStation: menu.kitchen_station,
      quantity: itemIn.quantity,
      unitPrice,
      modifiersUnitTotal: modifiersUnitTotal.toFixed(2),
      taxRatePercent: menu.tax_rate_percent,
      taxInclusive: menu.tax_inclusive,
      itemNotes: itemIn.itemNotes ?? null,
      modSnapshots,
      priceOverrideInfo
    });
  }

  return resolved;
}

export async function insertOrderItemsServerValidated(
  client: PoolClient,
  opts: {
    tenantId: string;
    orderId: string;
    userId: string;
    username: string;
    canOverridePrice: boolean;
    ipAddress?: string;
    items: OrderItemInput[];
  }
) {
  const validated = await resolveValidatedOrderLines(client, {
    tenantId: opts.tenantId,
    canOverridePrice: opts.canOverridePrice,
    items: opts.items
  });

  for (const line of validated) {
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
        line.menuItemId,
        line.variantId,
        line.itemName,
        line.variantName,
        line.sku,
        line.foodType,
        line.kitchenStation,
        line.quantity,
        line.unitPrice,
        line.modifiersUnitTotal,
        line.taxRatePercent,
        line.taxInclusive,
        line.itemNotes,
        opts.userId
      ]
    );

    for (const ms of line.modSnapshots) {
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

    if (line.priceOverrideInfo) {
      await writeAuditLog(client, {
        tenantId: opts.tenantId,
        actorUserId: opts.userId,
        actorUsername: opts.username,
        actorScope: 'tenant_user',
        action: 'ORDER_ITEM_PRICE_OVERRIDE',
        entityType: 'order_item',
        entityId: insertedItem.rows[0].id,
        summary: `Price override on "${line.itemName}": ₹${line.priceOverrideInfo.catalogPrice} -> ₹${line.priceOverrideInfo.overridePrice}`,
        metadata: {
          orderId: opts.orderId,
          menuItemId: line.menuItemId,
          catalogUnitPrice: line.priceOverrideInfo.catalogPrice,
          overrideUnitPrice: line.priceOverrideInfo.overridePrice
        },
        ipAddress: opts.ipAddress
      });
    }
  }
}

export function validateDiscountLimit(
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

export async function createOfficialOrderInTx(
  client: PoolClient,
  opts: {
    tenantId: string;
    userId: string;
    username: string;
    roles: Array<{ slug: string }>;
    permissions: string[];
    maxDiscountPercent: number;
    maxDiscountAmount: number | null;
    monthlyOrdersLimit: number;
    ipAddress?: string;
    branchId?: string | null;
    orderType: 'dine_in' | 'takeaway' | 'delivery';
    tableId?: string | null;
    customerId?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    customerGstin?: string | null;
    deliveryAddress?: string | null;
    customerTags?: string | null;
    guestCount?: number;
    orderNotes?: string | null;
    taxMode?: 'cgst_sgst' | 'igst';
    discountType?: 'none' | 'percent' | 'fixed';
    discountValue?: number;
    discountReason?: string | null;
    serviceChargeOverride?: boolean | null;
    serviceChargePercentOverride?: number | null;
    packagingChargeOverride?: number | null;
    deliveryChargeOverride?: number | null;
    idempotencyKey?: string | null;
    items: OrderItemInput[];
  }
): Promise<{ orderId: string; orderNumber: string }> {
  const cfg = loadAppConfig();
  if (opts.orderType === 'delivery' && !cfg.features.enableDelivery) {
    throw new ForbiddenError('Delivery orders are disabled in platform configuration');
  }
  if (opts.orderType === 'dine_in' && !opts.tableId) {
    throw new BadRequestError('Please select a dining table for dine-in orders');
  }

  const monthCountRes = await client.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM orders
     WHERE tenant_id = $1 AND created_at >= date_trunc('month', NOW())`,
    [opts.tenantId]
  );
  const monthlyCount = Number(monthCountRes.rows[0].cnt);
  if (monthlyCount >= opts.monthlyOrdersLimit) {
    throw new ForbiddenError(
      `Monthly plan order limit reached (${opts.monthlyOrdersLimit}). Upgrade your subscription plan.`,
      'PLAN_LIMIT_REACHED'
    );
  }

  let branchId = opts.branchId || null;
  if (!branchId) {
    const br = await client.query<{ id: string }>(
      `SELECT id FROM branches WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY is_default DESC LIMIT 1`,
      [opts.tenantId]
    );
    branchId = br.rows[0]?.id ?? null;
  }
  if (!branchId) throw new BadRequestError('No active branch available');

  if (opts.orderType === 'dine_in' && opts.tableId) {
    const tblRes = await client.query<{
      id: string;
      table_number: string;
      branch_id: string;
      active_order_id: string | null;
    }>(
      `SELECT id, table_number, branch_id, active_order_id
       FROM dining_tables
       WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL FOR UPDATE`,
      [opts.tableId, opts.tenantId]
    );
    const tbl = tblRes.rows[0];
    if (!tbl) throw new BadRequestError('Selected dining table not found');
    if (tbl.active_order_id) {
      throw new ConflictError(`Table ${tbl.table_number} already has an active order`);
    }
    branchId = tbl.branch_id;
  }

  const seqAlloc = await allocateOrderSequence(client, opts.tenantId);
  const { businessDate, dailyOrderNumber, orderSerialNumber, orderNumber, gstMode } = seqAlloc;

  const resolvedCustomer = await resolveOrUpsertOrderCustomer(client, {
    tenantId: opts.tenantId,
    customerId: opts.customerId ?? null,
    customerName: opts.customerName ?? null,
    customerPhone: opts.customerPhone ?? null,
    customerGstin: opts.customerGstin ?? null,
    deliveryAddress: opts.deliveryAddress ?? null,
    customerTags: opts.customerTags ?? null
  });

  const orderRes = await client.query<{ id: string }>(
    `INSERT INTO orders (
      tenant_id, branch_id, business_date, daily_order_number, order_serial_number,
      order_number, idempotency_key, order_type, status, table_id,
      customer_id, customer_name, customer_phone, customer_gstin, delivery_address,
      guest_count, order_notes, tax_mode,
      discount_type, discount_value, discount_reason,
      service_charge_override, service_charge_percent_override,
      packaging_charge_override, delivery_charge_override,
      created_by_user_id, updated_by_user_id
    ) VALUES (
      $1, $2, $3::date, $4, $5,
      $6, $7, $8, 'draft', $9,
      $10, $11, $12, $13, $14,
      $15, $16, $17,
      $18, $19, $20,
      $21, $22, $23, $24,
      $25, $25
    ) RETURNING id`,
    [
      opts.tenantId,
      branchId,
      businessDate,
      dailyOrderNumber,
      orderSerialNumber,
      orderNumber,
      opts.idempotencyKey ?? null,
      opts.orderType,
      opts.tableId ?? null,
      resolvedCustomer.customerId,
      resolvedCustomer.customerName,
      resolvedCustomer.customerPhone,
      resolvedCustomer.customerGstin,
      resolvedCustomer.deliveryAddress,
      opts.guestCount ?? 1,
      opts.orderNotes ?? null,
      opts.taxMode ?? gstMode,
      opts.discountType ?? 'none',
      Number(opts.discountValue ?? 0).toFixed(2),
      opts.discountReason ?? null,
      opts.serviceChargeOverride ?? null,
      opts.serviceChargePercentOverride === null || opts.serviceChargePercentOverride === undefined
        ? null
        : Number(opts.serviceChargePercentOverride).toFixed(2),
      opts.packagingChargeOverride === null || opts.packagingChargeOverride === undefined
        ? null
        : Number(opts.packagingChargeOverride).toFixed(2),
      opts.deliveryChargeOverride === null || opts.deliveryChargeOverride === undefined
        ? null
        : Number(opts.deliveryChargeOverride).toFixed(2),
      opts.userId
    ]
  );
  const orderId = orderRes.rows[0].id;

  if (opts.orderType === 'dine_in' && opts.tableId) {
    await client.query(
      `UPDATE dining_tables SET status = 'occupied', active_order_id = $1 WHERE id = $2 AND tenant_id = $3`,
      [orderId, opts.tableId, opts.tenantId]
    );
  }

  const isOwner = opts.roles.some((r) => r.slug === 'owner');
  const canOverridePrice = opts.permissions.includes('pos:apply_discount') || isOwner;
  if (opts.items.length > 0) {
    await insertOrderItemsServerValidated(client, {
      tenantId: opts.tenantId,
      orderId,
      userId: opts.userId,
      username: opts.username,
      canOverridePrice,
      ipAddress: opts.ipAddress,
      items: opts.items
    });
  }

  const recalc = await recalculateAndSaveOrder(client, opts.tenantId, orderId);

  if (
    opts.discountType &&
    opts.discountType !== 'none' &&
    (opts.discountValue ?? 0) > 0 &&
    !isOwner
  ) {
    if (!opts.permissions.includes('pos:apply_discount')) {
      throw new ForbiddenError('Missing pos:apply_discount permission');
    }
    validateDiscountLimit(
      opts.maxDiscountPercent,
      opts.maxDiscountAmount,
      opts.discountType,
      opts.discountValue ?? 0,
      Number(recalc.order.subtotal || 0)
    );
  }

  await writeAuditLog(client, {
    tenantId: opts.tenantId,
    actorUserId: opts.userId,
    actorUsername: opts.username,
    actorScope: 'tenant_user',
    action: 'ORDER_CREATED',
    entityType: 'order',
    entityId: orderId,
    summary: `Created ${opts.orderType} order ${orderNumber} (Serial #${orderSerialNumber})`,
    metadata: {
      businessDate,
      dailyOrderNumber,
      orderSerialNumber
    },
    ipAddress: opts.ipAddress
  });

  return { orderId, orderNumber };
}

export async function fetchHydratedOrder(client: PoolClient, tenantId: string, orderId: string) {
  const ordRes = await client.query(
    `SELECT o.*, dt.table_number, dt.floor_section, b.name AS branch_name,
            EXISTS (
              SELECT 1 FROM dining_tables adt
              WHERE adt.active_order_id = o.id AND adt.tenant_id = o.tenant_id
            ) AS has_active_table,
            c.tags AS customer_tags,
            u.full_name AS created_by_name,
            cu.full_name AS cancelled_by_name
     FROM orders o
     LEFT JOIN dining_tables dt ON dt.id = o.table_id
     LEFT JOIN customers c ON c.id = o.customer_id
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
                  'order_item_id', ki.order_item_id,
                  'item_name', ki.item_name_snapshot,
                  'variant_name', ki.variant_name_snapshot,
                  'modifiers_summary', ki.modifiers_summary,
                  'quantity', ki.quantity,
                  'item_notes', ki.item_notes,
                  'status', ki.status,
                  'cancellation_reason', ki.cancellation_reason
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
    `SELECT i.*,
            o.is_payment_held,
            o.payment_hold_note,
            o.payment_held_at,
            o.table_id,
            o.status AS order_status,
            rs.upi_id AS live_upi_id,
            rs.upi_payee_name AS live_upi_payee_name,
            rs.show_upi_qr_on_bill AS live_show_upi_qr_on_bill,
            EXISTS (
              SELECT 1 FROM dining_tables adt
              WHERE adt.active_order_id = o.id AND adt.tenant_id = o.tenant_id
            ) AS has_active_table,
            (SELECT COALESCE(SUM(rf.amount), 0) FROM refunds rf WHERE rf.invoice_id = i.id AND rf.tenant_id = i.tenant_id) AS refunded_total
     FROM invoices i
     JOIN orders o ON o.id = i.order_id AND o.tenant_id = i.tenant_id
     LEFT JOIN restaurant_settings rs ON rs.tenant_id = i.tenant_id
     WHERE i.order_id = $1 AND i.tenant_id = $2
     ORDER BY i.created_at DESC`,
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
