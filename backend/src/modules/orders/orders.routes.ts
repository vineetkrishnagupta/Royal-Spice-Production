import { Router } from 'express';
import { Decimal } from 'decimal.js';
import { z } from 'zod';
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
import { resolveOrUpsertOrderCustomer } from '../customers/customer.service.js';
import { generateOrGetOrderInvoice } from '../billing/billing.service.js';
import { sendPendingKotForOrder } from '../kot/kot.service.js';
import {
  OrderItemInputSchema,
  createOfficialOrderInTx,
  fetchHydratedOrder,
  insertOrderItemsServerValidated,
  validateDiscountLimit
} from './orderShared.js';
import { recalculateAndSaveOrder } from './orders.recalc.js';

export { fetchHydratedOrder };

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

// Order item resolution, validation, discount checks & hydration live in ./orderShared.ts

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
      if (heldOnly || status === 'hold' || status === 'held') {
        where += ` AND o.is_payment_held = TRUE AND o.status IN ('billed', 'partially_paid') AND o.due_amount > 0`;
      } else if (status === 'refunded') {
        where += ` AND EXISTS (SELECT 1 FROM refunds rf JOIN invoices inv_r ON inv_r.id = rf.invoice_id WHERE inv_r.order_id = o.id AND inv_r.tenant_id = o.tenant_id)`;
      } else if (status === 'open' || activeOnly) {
        where += ` AND o.status NOT IN ('paid', 'cancelled')`;
      } else if (status) {
        params.push(status);
        where += ` AND o.status = $${params.length}`;
      }
      if (parsedOrderTypes.length === 1) {
        params.push(parsedOrderTypes[0]);
        where += ` AND o.order_type = $${params.length}`;
      } else if (parsedOrderTypes.length > 1) {
        params.push(parsedOrderTypes);
        where += ` AND o.order_type = ANY($${params.length}::text[])`;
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
                (SELECT id FROM invoices inv WHERE inv.order_id = o.id AND inv.status <> 'void' ORDER BY inv.created_at DESC LIMIT 1) AS active_invoice_id,
                (SELECT COALESCE(SUM(rf.amount), 0)::numeric(12,2)::text
                   FROM refunds rf
                   JOIN invoices inv_r ON inv_r.id = rf.invoice_id
                  WHERE inv_r.order_id = o.id AND inv_r.tenant_id = o.tenant_id) AS refunded_total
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
  customerTags: z.string().trim().max(200).optional().nullable(),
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
      const b = req.body;
      const hydrated = await withReqTenant(req, async (client) => {
        const { orderId } = await createOfficialOrderInTx(client, {
          tenantId: req.auth!.tenantId!,
          userId: req.auth!.userId,
          username: req.auth!.username,
          roles: req.auth!.roles,
          permissions: req.auth!.permissions,
          maxDiscountPercent: req.auth!.maxDiscountPercent,
          maxDiscountAmount: req.auth!.maxDiscountAmount,
          monthlyOrdersLimit: req.auth!.subscription?.limits.monthlyOrders ?? 500,
          ipAddress: req.ip,
          branchId: b.branchId,
          orderType: b.orderType,
          tableId: b.tableId,
          customerId: b.customerId,
          customerName: b.customerName,
          customerPhone: b.customerPhone,
          customerGstin: b.customerGstin,
          deliveryAddress: b.deliveryAddress,
          customerTags: b.customerTags,
          guestCount: b.guestCount,
          orderNotes: b.orderNotes,
          taxMode: b.taxMode,
          items: b.items
        });
        return fetchHydratedOrder(client, req.auth!.tenantId!, orderId);
      });

      res.status(201).json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

const CheckoutOrderSchema = z.object({
  action: z.enum(['kot', 'bill']),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  draftId: z.string().uuid().optional().nullable(),
  existingOrderId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  orderType: z.enum(['dine_in', 'takeaway', 'delivery']).optional(),
  tableId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().max(120).optional().nullable(),
  customerPhone: z.string().trim().max(25).optional().nullable(),
  customerGstin: z.string().trim().max(20).optional().nullable(),
  deliveryAddress: z.string().trim().max(500).optional().nullable(),
  customerTags: z.string().trim().max(200).optional().nullable(),
  guestCount: z.coerce.number().int().min(1).max(100).optional().default(1),
  orderNotes: z.string().trim().max(500).optional().nullable(),
  taxMode: z.enum(['cgst_sgst', 'igst']).optional(),
  discountType: z.enum(['none', 'percent', 'fixed']).optional(),
  discountValue: z.coerce.number().min(0).optional(),
  discountReason: z.string().trim().max(250).optional().nullable(),
  serviceChargeOverride: z.boolean().nullable().optional(),
  serviceChargePercentOverride: z.coerce.number().min(0).max(50).nullable().optional(),
  packagingChargeOverride: z.coerce.number().min(0).max(50000).nullable().optional(),
  deliveryChargeOverride: z.coerce.number().min(0).max(50000).nullable().optional(),
  items: z.array(OrderItemInputSchema).optional().default([])
});

/**
 * Single atomic transactional POS checkout endpoint:
 * - Creates official Order (allocating order_number / serial inside DB TX), OR locks existing Order
 * - Fires station-grouped KOT tickets inside the exact same transaction
 * - Generates Invoice (when action === 'bill') inside the exact same transaction
 * - Deletes the temporary draft row from pos_drafts inside the exact same transaction
 * Rolls back cleanly if ANY step or connection fails before commit, and supports Idempotency-Key replays.
 */
ordersRouter.post(
  '/checkout',
  requireActiveSubscription,
  requirePermission('pos:create_order', 'pos:update_order', 'kot:send', 'billing:generate_invoice'),
  validateBody(CheckoutOrderSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const perms = req.auth!.permissions;
      const isOwner = req.auth!.roles.some((r) => r.slug === 'owner');
      const canKot = perms.includes('kot:send') || perms.includes('pos:create_order') || isOwner;
      const canBill = perms.includes('billing:generate_invoice') || isOwner;

      if (!b.existingOrderId && !perms.includes('pos:create_order') && !isOwner) {
        throw new ForbiddenError('Missing pos:create_order permission');
      }
      if (b.existingOrderId && b.items.length > 0 && !perms.includes('pos:update_order') && !isOwner) {
        throw new ForbiddenError('Missing pos:update_order permission');
      }
      if (b.action === 'kot' && !canKot) {
        throw new ForbiddenError('Missing permission to send KOT');
      }
      if (b.action === 'bill' && !canBill) {
        throw new ForbiddenError('Missing billing:generate_invoice permission');
      }

      const idempKey =
        (req.get('Idempotency-Key') || b.idempotencyKey || '').trim() || null;

      const outcome = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        let orderId: string;
        let tableIdForCleanup: string | null = b.tableId ?? null;

        // Idempotent replay lookup when network dropped after commit on a draft->order checkout
        if (!b.existingOrderId && idempKey) {
          const existingByKey = await client.query<{ id: string; table_id: string | null }>(
            `SELECT id, table_id FROM orders WHERE tenant_id = $1 AND idempotency_key = $2 LIMIT 1`,
            [tenantId, idempKey]
          );
          if (existingByKey.rows[0]) {
            const foundId = existingByKey.rows[0].id;
            if (b.draftId) {
              await client.query(`DELETE FROM pos_drafts WHERE id = $1 AND tenant_id = $2`, [b.draftId, tenantId]);
            }
            if (existingByKey.rows[0].table_id) {
              await client.query(
                `DELETE FROM pos_drafts WHERE tenant_id = $1 AND table_id = $2 AND order_type = 'dine_in'`,
                [tenantId, existingByKey.rows[0].table_id]
              );
            }
            let replayInvoice: any = null;
            if (b.action === 'bill') {
              replayInvoice = await generateOrGetOrderInvoice(client, {
                tenantId,
                orderId: foundId,
                userId: req.auth!.userId,
                username: req.auth!.username,
                fullName: req.auth!.fullName,
                idempKey: `bill-${idempKey}`,
                autoSendPendingKot: canKot,
                ipAddress: req.ip
              });
            }
            const replayOrder = await fetchHydratedOrder(client, tenantId, foundId);
            return {
              order: replayOrder,
              kotTickets: replayOrder.kotTickets || [],
              invoice: replayInvoice,
              draftDeleted: true,
              deletedDraftId: b.draftId ?? null,
              idempotentReplay: true
            };
          }
        }

        if (!b.existingOrderId) {
          let draftRow: any = null;
          if (b.draftId) {
            const dRes = await client.query(
              `SELECT * FROM pos_drafts WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
              [b.draftId, tenantId]
            );
            draftRow = dRes.rows[0] ?? null;
          } else if (b.orderType === 'dine_in' && b.tableId) {
            const dRes = await client.query(
              `SELECT * FROM pos_drafts WHERE tenant_id = $1 AND table_id = $2 AND order_type = 'dine_in' FOR UPDATE`,
              [tenantId, b.tableId]
            );
            draftRow = dRes.rows[0] ?? null;
          }

          const effectiveOrderType = b.orderType || draftRow?.order_type;
          if (!effectiveOrderType) {
            throw new BadRequestError('Order type is required');
          }
          const effectiveTableId =
            effectiveOrderType === 'dine_in' ? (b.tableId ?? draftRow?.table_id ?? null) : null;
          tableIdForCleanup = effectiveTableId;

          const effectiveItems =
            b.items.length > 0
              ? b.items
              : Array.isArray(draftRow?.items_json)
              ? draftRow.items_json
              : [];

          if (effectiveItems.length === 0) {
            throw new BadRequestError('Add at least one item before sending KOT or generating bill');
          }

          const created = await createOfficialOrderInTx(client, {
            tenantId,
            userId: req.auth!.userId,
            username: req.auth!.username,
            roles: req.auth!.roles,
            permissions: req.auth!.permissions,
            maxDiscountPercent: req.auth!.maxDiscountPercent,
            maxDiscountAmount: req.auth!.maxDiscountAmount,
            monthlyOrdersLimit: req.auth!.subscription?.limits.monthlyOrders ?? 500,
            ipAddress: req.ip,
            branchId: b.branchId ?? draftRow?.branch_id ?? null,
            orderType: effectiveOrderType,
            tableId: effectiveTableId,
            customerId: b.customerId !== undefined ? b.customerId : (draftRow?.customer_id ?? null),
            customerName: b.customerName !== undefined ? b.customerName : (draftRow?.customer_name ?? null),
            customerPhone: b.customerPhone !== undefined ? b.customerPhone : (draftRow?.customer_phone ?? null),
            customerGstin: b.customerGstin !== undefined ? b.customerGstin : (draftRow?.customer_gstin ?? null),
            deliveryAddress: b.deliveryAddress !== undefined ? b.deliveryAddress : (draftRow?.delivery_address ?? null),
            customerTags: b.customerTags !== undefined ? b.customerTags : (draftRow?.preview_json?.customer_tags ?? null),
            guestCount: b.guestCount ?? draftRow?.guest_count ?? 1,
            orderNotes: b.orderNotes !== undefined ? b.orderNotes : (draftRow?.order_notes ?? null),
            taxMode: b.taxMode ?? draftRow?.tax_mode ?? undefined,
            discountType: b.discountType ?? draftRow?.discount_type ?? 'none',
            discountValue:
              b.discountValue !== undefined
                ? b.discountValue
                : Number(draftRow?.discount_value ?? 0),
            discountReason:
              b.discountReason !== undefined ? b.discountReason : (draftRow?.discount_reason ?? null),
            serviceChargeOverride:
              b.serviceChargeOverride !== undefined
                ? b.serviceChargeOverride
                : (draftRow?.service_charge_override ?? null),
            serviceChargePercentOverride:
              b.serviceChargePercentOverride !== undefined
                ? b.serviceChargePercentOverride
                : draftRow?.service_charge_percent_override !== null &&
                  draftRow?.service_charge_percent_override !== undefined
                ? Number(draftRow.service_charge_percent_override)
                : null,
            packagingChargeOverride:
              b.packagingChargeOverride !== undefined
                ? b.packagingChargeOverride
                : draftRow?.packaging_charge_override !== null && draftRow?.packaging_charge_override !== undefined
                ? Number(draftRow.packaging_charge_override)
                : null,
            deliveryChargeOverride:
              b.deliveryChargeOverride !== undefined
                ? b.deliveryChargeOverride
                : draftRow?.delivery_charge_override !== null && draftRow?.delivery_charge_override !== undefined
                ? Number(draftRow.delivery_charge_override)
                : null,
            idempotencyKey: idempKey,
            items: effectiveItems
          });
          orderId = created.orderId;
        } else {
          const ordRes = await client.query<{
            id: string;
            order_number: string;
            status: string;
            table_id: string | null;
          }>(
            `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
            [b.existingOrderId, tenantId]
          );
          const existingOrd = ordRes.rows[0];
          if (!existingOrd) throw new NotFoundError('Order not found');
          if (['paid', 'cancelled', 'partially_paid'].includes(existingOrd.status)) {
            throw new ConflictError(`Order is ${existingOrd.status.replace('_', ' ')} and cannot be checked out`);
          }
          orderId = existingOrd.id;
          tableIdForCleanup = existingOrd.table_id;

          if (b.items.length > 0) {
            if (existingOrd.status === 'billed') {
              throw new ConflictError('Order already has an active bill. Reopen the bill before adding items.');
            }
            const canOverridePrice = perms.includes('pos:apply_discount') || isOwner;
            await insertOrderItemsServerValidated(client, {
              tenantId,
              orderId,
              userId: req.auth!.userId,
              username: req.auth!.username,
              canOverridePrice,
              ipAddress: req.ip,
              items: b.items
            });
            await recalculateAndSaveOrder(client, tenantId, orderId);
          }
        }

        // Send station KOT tickets inside the exact same transaction
        let kotTickets: any[] = [];
        const shouldSendKot = b.action === 'kot' || (b.action === 'bill' && canKot);
        if (shouldSendKot) {
          kotTickets = await sendPendingKotForOrder(client, {
            tenantId,
            orderId,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            notes: b.orderNotes ?? null,
            ipAddress: req.ip
          });
          if (b.action === 'kot' && kotTickets.length === 0) {
            throw new BadRequestError('No pending item quantities to send to kitchen');
          }
        }

        // Generate official Invoice inside the exact same transaction when billing
        let invoice: any = null;
        if (b.action === 'bill') {
          const billKey = idempKey ? `bill-${idempKey}` : null;
          const generatedInv = await generateOrGetOrderInvoice(client, {
            tenantId,
            orderId,
            userId: req.auth!.userId,
            username: req.auth!.username,
            fullName: req.auth!.fullName,
            idempKey: billKey,
            autoSendPendingKot: false,
            ipAddress: req.ip
          });
          invoice = {
            ...generatedInv,
            generatedKotTickets: kotTickets
          };
        }

        // Delete temp draft from pos_drafts atomically inside the same transaction
        let deletedDraftId: string | null = null;
        if (b.draftId) {
          const delById = await client.query<{ id: string }>(
            `DELETE FROM pos_drafts WHERE id = $1 AND tenant_id = $2 RETURNING id`,
            [b.draftId, tenantId]
          );
          deletedDraftId = delById.rows[0]?.id ?? null;
        }
        if (tableIdForCleanup) {
          const delByTable = await client.query<{ id: string }>(
            `DELETE FROM pos_drafts WHERE tenant_id = $1 AND table_id = $2 AND order_type = 'dine_in' RETURNING id`,
            [tenantId, tableIdForCleanup]
          );
          if (!deletedDraftId) {
            deletedDraftId = delByTable.rows[0]?.id ?? null;
          }
        }

        const finalOrder = await fetchHydratedOrder(client, tenantId, orderId);
        return {
          order: finalOrder,
          kotTickets,
          invoice,
          draftDeleted: Boolean(deletedDraftId || b.draftId),
          deletedDraftId
        };
      });

      res.status(201).json({ success: true, data: outcome });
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
  '/:id',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'pos:cancel_order'),
  async (req, res, next) => {
    try {
      const deleted = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          status: string;
          table_id: string | null;
        }>(
          `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status !== 'draft') {
          throw new ConflictError('Only unsent draft orders can be deleted; cancel active orders instead');
        }

        const refsRes = await client.query<{ has_refs: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM kot_tickets WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM invoices WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM payments WHERE order_id = $1 AND tenant_id = $2)
           ) AS has_refs`,
          [ord.id, tenantId]
        );
        if (refsRes.rows[0]?.has_refs) {
          throw new ConflictError('Cannot delete draft that already has KOTs, bills, or payments');
        }

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL
             WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, tenantId, ord.id]
          );
        }

        await client.query(`DELETE FROM order_items WHERE order_id = $1 AND tenant_id = $2`, [
          ord.id,
          tenantId
        ]);
        await client.query(`DELETE FROM orders WHERE id = $1 AND tenant_id = $2`, [ord.id, tenantId]);

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'DRAFT_ORDER_DELETED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Deleted unsent draft order ${ord.order_number}`,
          ipAddress: req.ip
        });

        return { deleted: true, id: ord.id };
      });
      res.json({ success: true, data: deleted });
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
          const cancelReason = rawReason || null;
          await client.query(
            `UPDATE order_items
             SET prep_status = 'cancelled', cancellation_reason = COALESCE($3, cancellation_reason)
             WHERE id = $1 AND tenant_id = $2`,
            [item.id, req.auth!.tenantId, cancelReason]
          );
          await client.query(
            `UPDATE kot_items
             SET status = 'cancelled',
                 cancellation_reason = COALESCE($4, cancellation_reason),
                 updated_by_user_id = $3
             WHERE order_item_id = $1 AND tenant_id = $2 AND status <> 'cancelled'`,
            [item.id, req.auth!.tenantId, req.auth!.userId, cancelReason]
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

ordersRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'pos:cancel_order'),
  async (req, res, next) => {
    try {
      const deleted = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          status: string;
          table_id: string | null;
        }>(
          `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status !== 'draft') {
          throw new ConflictError('Only unsent draft orders can be deleted; cancel active orders instead');
        }

        const refsRes = await client.query<{ has_refs: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM kot_tickets WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM invoices WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM payments WHERE order_id = $1 AND tenant_id = $2)
           ) AS has_refs`,
          [ord.id, tenantId]
        );
        if (refsRes.rows[0]?.has_refs) {
          throw new ConflictError('Cannot delete draft that already has KOTs, bills, or payments');
        }

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL
             WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, tenantId, ord.id]
          );
        }

        await client.query(`DELETE FROM order_items WHERE order_id = $1 AND tenant_id = $2`, [
          ord.id,
          tenantId
        ]);
        await client.query(`DELETE FROM orders WHERE id = $1 AND tenant_id = $2`, [ord.id, tenantId]);

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'DRAFT_ORDER_DELETED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Deleted unsent draft order ${ord.order_number}`,
          ipAddress: req.ip
        });

        return { deleted: true, id: ord.id };
      });
      res.json({ success: true, data: deleted });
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

ordersRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'pos:cancel_order'),
  async (req, res, next) => {
    try {
      const deleted = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          status: string;
          table_id: string | null;
        }>(
          `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status !== 'draft') {
          throw new ConflictError('Only unsent draft orders can be deleted; cancel active orders instead');
        }

        const refsRes = await client.query<{ has_refs: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM kot_tickets WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM invoices WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM payments WHERE order_id = $1 AND tenant_id = $2)
           ) AS has_refs`,
          [ord.id, tenantId]
        );
        if (refsRes.rows[0]?.has_refs) {
          throw new ConflictError('Cannot delete draft that already has KOTs, bills, or payments');
        }

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL
             WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, tenantId, ord.id]
          );
        }

        await client.query(`DELETE FROM order_items WHERE order_id = $1 AND tenant_id = $2`, [
          ord.id,
          tenantId
        ]);
        await client.query(`DELETE FROM orders WHERE id = $1 AND tenant_id = $2`, [ord.id, tenantId]);

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'DRAFT_ORDER_DELETED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Deleted unsent draft order ${ord.order_number}`,
          ipAddress: req.ip
        });

        return { deleted: true, id: ord.id };
      });
      res.json({ success: true, data: deleted });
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

ordersRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'pos:cancel_order'),
  async (req, res, next) => {
    try {
      const deleted = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          status: string;
          table_id: string | null;
        }>(
          `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status !== 'draft') {
          throw new ConflictError('Only unsent draft orders can be deleted; cancel active orders instead');
        }

        const refsRes = await client.query<{ has_refs: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM kot_tickets WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM invoices WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM payments WHERE order_id = $1 AND tenant_id = $2)
           ) AS has_refs`,
          [ord.id, tenantId]
        );
        if (refsRes.rows[0]?.has_refs) {
          throw new ConflictError('Cannot delete draft that already has KOTs, bills, or payments');
        }

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL
             WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, tenantId, ord.id]
          );
        }

        await client.query(`DELETE FROM order_items WHERE order_id = $1 AND tenant_id = $2`, [
          ord.id,
          tenantId
        ]);
        await client.query(`DELETE FROM orders WHERE id = $1 AND tenant_id = $2`, [ord.id, tenantId]);

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'DRAFT_ORDER_DELETED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Deleted unsent draft order ${ord.order_number}`,
          ipAddress: req.ip
        });

        return { deleted: true, id: ord.id };
      });
      res.json({ success: true, data: deleted });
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
      customerTags: z.string().trim().max(200).optional().nullable(),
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
            deliveryAddress: nextDeliveryAddress,
            customerTags: b.customerTags ?? null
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
      serviceChargePercentOverride: z.coerce.number().min(0).max(50).nullable().optional(),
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
        if (b.serviceChargePercentOverride !== undefined) {
          params.push(
            b.serviceChargePercentOverride === null
              ? null
              : Number(b.serviceChargePercentOverride).toFixed(2)
          );
          updates.push(`service_charge_percent_override = $${params.length}`);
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

ordersRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'pos:cancel_order'),
  async (req, res, next) => {
    try {
      const deleted = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          status: string;
          table_id: string | null;
        }>(
          `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status !== 'draft') {
          throw new ConflictError('Only unsent draft orders can be deleted; cancel active orders instead');
        }

        const refsRes = await client.query<{ has_refs: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM kot_tickets WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM invoices WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM payments WHERE order_id = $1 AND tenant_id = $2)
           ) AS has_refs`,
          [ord.id, tenantId]
        );
        if (refsRes.rows[0]?.has_refs) {
          throw new ConflictError('Cannot delete draft that already has KOTs, bills, or payments');
        }

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL
             WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, tenantId, ord.id]
          );
        }

        await client.query(`DELETE FROM order_items WHERE order_id = $1 AND tenant_id = $2`, [
          ord.id,
          tenantId
        ]);
        await client.query(`DELETE FROM orders WHERE id = $1 AND tenant_id = $2`, [ord.id, tenantId]);

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'DRAFT_ORDER_DELETED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Deleted unsent draft order ${ord.order_number}`,
          ipAddress: req.ip
        });

        return { deleted: true, id: ord.id };
      });
      res.json({ success: true, data: deleted });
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

ordersRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'pos:cancel_order'),
  async (req, res, next) => {
    try {
      const deleted = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          status: string;
          table_id: string | null;
        }>(
          `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status !== 'draft') {
          throw new ConflictError('Only unsent draft orders can be deleted; cancel active orders instead');
        }

        const refsRes = await client.query<{ has_refs: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM kot_tickets WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM invoices WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM payments WHERE order_id = $1 AND tenant_id = $2)
           ) AS has_refs`,
          [ord.id, tenantId]
        );
        if (refsRes.rows[0]?.has_refs) {
          throw new ConflictError('Cannot delete draft that already has KOTs, bills, or payments');
        }

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL
             WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, tenantId, ord.id]
          );
        }

        await client.query(`DELETE FROM order_items WHERE order_id = $1 AND tenant_id = $2`, [
          ord.id,
          tenantId
        ]);
        await client.query(`DELETE FROM orders WHERE id = $1 AND tenant_id = $2`, [ord.id, tenantId]);

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'DRAFT_ORDER_DELETED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Deleted unsent draft order ${ord.order_number}`,
          ipAddress: req.ip
        });

        return { deleted: true, id: ord.id };
      });
      res.json({ success: true, data: deleted });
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

ordersRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'pos:cancel_order'),
  async (req, res, next) => {
    try {
      const deleted = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          status: string;
          table_id: string | null;
        }>(
          `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status !== 'draft') {
          throw new ConflictError('Only unsent draft orders can be deleted; cancel active orders instead');
        }

        const refsRes = await client.query<{ has_refs: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM kot_tickets WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM invoices WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM payments WHERE order_id = $1 AND tenant_id = $2)
           ) AS has_refs`,
          [ord.id, tenantId]
        );
        if (refsRes.rows[0]?.has_refs) {
          throw new ConflictError('Cannot delete draft that already has KOTs, bills, or payments');
        }

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL
             WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, tenantId, ord.id]
          );
        }

        await client.query(`DELETE FROM order_items WHERE order_id = $1 AND tenant_id = $2`, [
          ord.id,
          tenantId
        ]);
        await client.query(`DELETE FROM orders WHERE id = $1 AND tenant_id = $2`, [ord.id, tenantId]);

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'DRAFT_ORDER_DELETED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Deleted unsent draft order ${ord.order_number}`,
          ipAddress: req.ip
        });

        return { deleted: true, id: ord.id };
      });
      res.json({ success: true, data: deleted });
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
  validateBody(
    z.object({
      reason: z.string().trim().min(2).max(300),
      refundAmount: z.coerce.number().min(0).optional(),
      refundMethod: z.enum(['cash', 'upi', 'card', 'other']).optional(),
      refundReference: z.string().trim().max(120).optional().nullable()
    })
  ),
  async (req, res, next) => {
    try {
      const hydrated = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const ordRes = await client.query<{
          id: string;
          branch_id: string;
          order_number: string;
          status: string;
          table_id: string | null;
          paid_amount: string;
        }>(
          `SELECT id, branch_id, order_number, status, table_id, paid_amount
           FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status === 'cancelled') {
          throw new ConflictError('Order is already cancelled');
        }

        const invoicesRes = await client.query<{
          id: string;
          branch_id: string;
          invoice_number: string;
          status: string;
          paid_amount: string;
        }>(
          `SELECT id, branch_id, invoice_number, status, paid_amount
           FROM invoices
           WHERE order_id = $1 AND tenant_id = $2 AND status <> 'void'
           ORDER BY created_at DESC
           FOR UPDATE`,
          [ord.id, tenantId]
        );

        const prevRefundRes = await client.query<{ total: string }>(
          `SELECT COALESCE(SUM(rf.amount), 0)::text AS total
           FROM refunds rf
           JOIN invoices inv_r ON inv_r.id = rf.invoice_id
           WHERE inv_r.order_id = $1 AND rf.tenant_id = $2`,
          [ord.id, tenantId]
        );

        const paidAmt = new Decimal(ord.paid_amount || '0');
        const refundedSoFar = new Decimal(prevRefundRes.rows[0]?.total || '0');
        const remainingRefundable = Decimal.max(new Decimal(0), paidAmt.minus(refundedSoFar));

        let issuedRefundAmt = new Decimal(0);
        let isFullRefundCancel = true;
        if (remainingRefundable.gt(new Decimal('0.009'))) {
          const isOwner = req.auth!.roles.some((r) => r.slug === 'owner');
          if (!isOwner && !req.auth!.permissions.includes('billing:refund_void')) {
            throw new ForbiddenError(
              'Missing billing:refund_void permission to cancel and refund an order with collected payments'
            );
          }

          const targetRefund =
            req.body.refundAmount !== undefined
              ? new Decimal(req.body.refundAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
              : remainingRefundable.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

          if (targetRefund.lte(new Decimal(0))) {
            throw new BadRequestError('Full payment refund is required to cancel this order');
          }

          if (targetRefund.gt(remainingRefundable.plus(new Decimal('0.01')))) {
            throw new BadRequestError(
              `Refund amount (₹${targetRefund.toFixed(2)}) exceeds refundable balance (₹${remainingRefundable.toFixed(2)})`
            );
          }

          if (!req.body.refundMethod) {
            throw new BadRequestError(
              'Select a refund method (cash / upi / card / other) to refund collected payments'
            );
          }
          const targetInvoice =
            invoicesRes.rows.find((i) => new Decimal(i.paid_amount || '0').gt(0)) ||
            invoicesRes.rows[0];
          if (!targetInvoice) {
            throw new ConflictError('No active invoice found to record refund against');
          }

          isFullRefundCancel = targetRefund.gte(remainingRefundable.minus(new Decimal('0.01')));

          await client.query(
            `INSERT INTO refunds (
               tenant_id, branch_id, invoice_id, idempotency_key, amount,
               refund_method, reason, reference_number, processed_by_user_id
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
              tenantId,
              targetInvoice.branch_id || ord.branch_id,
              targetInvoice.id,
              `cancel-ref-${ord.id}-${Date.now()}`,
              targetRefund.toFixed(2),
              req.body.refundMethod,
              req.body.reason,
              req.body.refundReference ?? null,
              req.auth!.userId
            ]
          );
          issuedRefundAmt = targetRefund;

          if (isFullRefundCancel) {
            const invRefundedAfter = refundedSoFar.plus(targetRefund);
            if (invRefundedAfter.gte(new Decimal(targetInvoice.paid_amount || '0').minus(new Decimal('0.009')))) {
              await client.query(
                `UPDATE invoices SET status = 'refunded', due_amount = 0.00 WHERE id = $1 AND tenant_id = $2`,
                [targetInvoice.id, tenantId]
              );
            }
          }

          await writeAuditLog(client, {
            tenantId,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            actorScope: 'tenant_user',
            action: 'REFUND_ISSUED',
            entityType: 'invoice',
            entityId: targetInvoice.id,
            summary: isFullRefundCancel
              ? `Issued ₹${targetRefund.toFixed(2)} ${req.body.refundMethod.toUpperCase()} full refund while cancelling order ${ord.order_number}: ${req.body.reason}`
              : `Issued ₹${targetRefund.toFixed(2)} ${req.body.refundMethod.toUpperCase()} partial refund on order ${ord.order_number} (order kept active): ${req.body.reason}`,
            metadata: {
              orderId: ord.id,
              invoiceNumber: targetInvoice.invoice_number,
              amount: targetRefund.toFixed(2),
              refundMethod: req.body.refundMethod,
              reason: req.body.reason,
              partialRefundOnly: !isFullRefundCancel
            },
            ipAddress: req.ip
          });

          // Partial refund must NOT cancel the order, KOTs, or release the table
          if (!isFullRefundCancel) {
            return fetchHydratedOrder(client, tenantId, ord.id);
          }
        }

        await client.query(
          `UPDATE orders
           SET status = 'cancelled',
               is_payment_held = FALSE,
               payment_hold_note = NULL,
               due_amount = 0.00,
               cancellation_reason = $1,
               cancelled_by_user_id = $2,
               closed_at = NOW()
           WHERE id = $3 AND tenant_id = $4`,
          [req.body.reason, req.auth!.userId, ord.id, tenantId]
        );
        await client.query(
          `UPDATE order_items
           SET prep_status = 'cancelled',
               cancellation_reason = COALESCE(cancellation_reason, $1)
           WHERE order_id = $2 AND tenant_id = $3 AND prep_status <> 'cancelled'`,
          [req.body.reason, ord.id, tenantId]
        );
        await client.query(
          `UPDATE kot_items
           SET status = 'cancelled',
               cancellation_reason = COALESCE(cancellation_reason, $1),
               updated_by_user_id = $2
           WHERE kot_ticket_id IN (
             SELECT id FROM kot_tickets WHERE order_id = $3 AND tenant_id = $4
           ) AND tenant_id = $4 AND status <> 'cancelled'`,
          [req.body.reason, req.auth!.userId, ord.id, tenantId]
        );
        await client.query(
          `UPDATE kot_tickets SET status = 'cancelled' WHERE order_id = $1 AND tenant_id = $2 AND status <> 'completed'`,
          [ord.id, tenantId]
        );
        // Void only unpaid issued invoices; invoices with collected payments stay as 'refunded' / payment history
        await client.query(
          `UPDATE invoices SET status = 'void', voided_at = NOW(), voided_by_user_id = $1, void_reason = $2
           WHERE order_id = $3 AND tenant_id = $4 AND status = 'issued' AND paid_amount = 0`,
          [req.auth!.userId, req.body.reason, ord.id, tenantId]
        );

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, tenantId, ord.id]
          );
        }

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ORDER_CANCELLED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Cancelled order ${ord.order_number}${
            issuedRefundAmt.gt(0) ? ` (refunded ₹${issuedRefundAmt.toFixed(2)})` : ''
          }: ${req.body.reason}`,
          metadata: {
            reason: req.body.reason,
            refundedAmount: issuedRefundAmt.toFixed(2),
            refundMethod: issuedRefundAmt.gt(0) ? req.body.refundMethod : null
          },
          ipAddress: req.ip
        });

        return fetchHydratedOrder(client, tenantId, ord.id);
      });
      res.json({ success: true, data: hydrated });
    } catch (err) {
      next(err);
    }
  }
);

ordersRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('pos:update_order', 'pos:cancel_order'),
  async (req, res, next) => {
    try {
      const deleted = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const ordRes = await client.query<{
          id: string;
          order_number: string;
          status: string;
          table_id: string | null;
        }>(
          `SELECT id, order_number, status, table_id FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status !== 'draft') {
          throw new ConflictError('Only unsent draft orders can be deleted; cancel active orders instead');
        }

        const refsRes = await client.query<{ has_refs: boolean }>(
          `SELECT (
             EXISTS (SELECT 1 FROM kot_tickets WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM invoices WHERE order_id = $1 AND tenant_id = $2)
             OR EXISTS (SELECT 1 FROM payments WHERE order_id = $1 AND tenant_id = $2)
           ) AS has_refs`,
          [ord.id, tenantId]
        );
        if (refsRes.rows[0]?.has_refs) {
          throw new ConflictError('Cannot delete draft that already has KOTs, bills, or payments');
        }

        if (ord.table_id) {
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL
             WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
            [ord.table_id, tenantId, ord.id]
          );
        }

        await client.query(`DELETE FROM order_items WHERE order_id = $1 AND tenant_id = $2`, [
          ord.id,
          tenantId
        ]);
        await client.query(`DELETE FROM orders WHERE id = $1 AND tenant_id = $2`, [ord.id, tenantId]);

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'DRAFT_ORDER_DELETED',
          entityType: 'order',
          entityId: ord.id,
          summary: `Deleted unsent draft order ${ord.order_number}`,
          ipAddress: req.ip
        });

        return { deleted: true, id: ord.id };
      });
      res.json({ success: true, data: deleted });
    } catch (err) {
      next(err);
    }
  }
);
