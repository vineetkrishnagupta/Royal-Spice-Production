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
import { recalculateAndSaveOrder } from '../orders/orders.recalc.js';
import { sendPendingKotForOrder } from '../kot/kot.service.js';
import type { PoolClient } from 'pg';

export const billingRouter = Router();
billingRouter.use(authenticate, requireTenantUser);

async function fetchHydratedInvoice(client: PoolClient, tenantId: string, invoiceId: string) {
  const invRes = await client.query(
    `SELECT i.*, o.order_number, o.service_charge_amount,
            COALESCE(NULLIF(i.packaging_charge_amount, 0), o.packaging_charge_amount, 0) AS packaging_charge_amount,
            COALESCE(NULLIF(i.delivery_charge_amount, 0), o.delivery_charge_amount, 0) AS delivery_charge_amount,
            o.delivery_address, o.order_notes, o.discount_reason,
            o.is_payment_held, o.payment_hold_note, o.payment_held_at, o.table_id,
            (SELECT COALESCE(SUM(r.amount), 0) FROM refunds r WHERE r.invoice_id = i.id) AS refunded_total
     FROM invoices i
     JOIN orders o ON o.id = i.order_id
     WHERE i.id = $1 AND i.tenant_id = $2`,
    [invoiceId, tenantId]
  );
  const invoice = invRes.rows[0];
  if (!invoice) throw new NotFoundError('Invoice not found');

  const itemsRes = await client.query(
    `SELECT * FROM invoice_items WHERE invoice_id = $1 AND tenant_id = $2 ORDER BY created_at ASC`,
    [invoiceId, tenantId]
  );
  const paymentsRes = await client.query(
    `SELECT p.*, u.full_name AS received_by_name
     FROM payments p
     LEFT JOIN app_users u ON u.id = p.received_by_user_id
     WHERE p.invoice_id = $1 AND p.tenant_id = $2
     ORDER BY p.paid_at ASC`,
    [invoiceId, tenantId]
  );
  const refundsRes = await client.query(
    `SELECT r.*, u.full_name AS processed_by_name
     FROM refunds r
     LEFT JOIN app_users u ON u.id = r.processed_by_user_id
     WHERE r.invoice_id = $1 AND r.tenant_id = $2
     ORDER BY r.refunded_at ASC`,
    [invoiceId, tenantId]
  );

  return {
    ...invoice,
    items: itemsRes.rows,
    payments: paymentsRes.rows,
    refunds: refundsRes.rows
  };
}

billingRouter.get('/invoices/:id', requirePermission('billing:view', 'pos:view'), async (req, res, next) => {
  try {
    const data = await withReqTenant(req, (client) =>
      fetchHydratedInvoice(client, req.auth!.tenantId!, String(req.params.id))
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

billingRouter.post(
  '/invoices',
  requireActiveSubscription,
  requirePermission('billing:generate_invoice'),
  validateBody(
    z.object({
      orderId: z.string().uuid(),
      idempotencyKey: z.string().trim().min(4).max(120).optional(),
      sendPendingKot: z.boolean().optional().default(false)
    })
  ),
  async (req, res, next) => {
    try {
      const idempKey =
        (req.get('Idempotency-Key') || req.body.idempotencyKey || '').trim() || null;
      const canAutoSendKot =
        Boolean(req.body.sendPendingKot) &&
        (req.auth!.permissions.includes('kot:send') ||
          req.auth!.permissions.includes('pos:create_order'));

      const invoice = await withReqTenant(req, async (client) => {
        if (idempKey) {
          const existingByKey = await client.query<{ id: string }>(
            `SELECT id FROM invoices WHERE tenant_id = $1 AND idempotency_key = $2 AND status <> 'void'`,
            [req.auth!.tenantId, idempKey]
          );
          if (existingByKey.rows[0]) {
            const hydrated = await fetchHydratedInvoice(
              client,
              req.auth!.tenantId!,
              existingByKey.rows[0].id
            );
            return { ...hydrated, generatedKotTickets: [] };
          }
        }

        const ordRes = await client.query<{
          id: string;
          branch_id: string;
          order_number: string;
          order_type: string;
          status: string;
          table_id: string | null;
          customer_name: string | null;
          customer_phone: string | null;
          customer_gstin: string | null;
          tax_mode: 'cgst_sgst' | 'igst';
        }>(
          `SELECT id, branch_id, order_number, order_type, status, table_id,
                  customer_name, customer_phone, customer_gstin, tax_mode
           FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.body.orderId, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (ord.status === 'cancelled') {
          throw new ConflictError('Cannot generate an invoice for a cancelled order');
        }

        let generatedKotTickets: any[] = [];
        if (canAutoSendKot && !['paid', 'cancelled'].includes(ord.status)) {
          generatedKotTickets = await sendPendingKotForOrder(client, {
            tenantId: req.auth!.tenantId!,
            orderId: ord.id,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            ipAddress: req.ip
          });
        }

        // Check if active non-void invoice already exists for this order
        const existingInv = await client.query<{ id: string }>(
          `SELECT id FROM invoices WHERE order_id = $1 AND tenant_id = $2 AND status <> 'void' LIMIT 1`,
          [ord.id, req.auth!.tenantId]
        );
        if (existingInv.rows[0]) {
          const hydrated = await fetchHydratedInvoice(
            client,
            req.auth!.tenantId!,
            existingInv.rows[0].id
          );
          return { ...hydrated, generatedKotTickets };
        }

        // Recalculate server-side before snapping invoice
        const { order: recalcOrder, calculation } = await recalculateAndSaveOrder(
          client,
          req.auth!.tenantId!,
          ord.id
        );

        if (calculation.lines.length === 0) {
          throw new BadRequestError('Cannot generate an invoice for an order with no items');
        }

        const tenantRes = await client.query(
          `SELECT name, display_name FROM tenants WHERE id = $1`,
          [req.auth!.tenantId]
        );
        const settingsRes = await client.query(
          `SELECT * FROM restaurant_settings WHERE tenant_id = $1 FOR UPDATE`,
          [req.auth!.tenantId]
        );
        const settings = settingsRes.rows[0];
        const invSeq = settings.next_invoice_seq;
        const invoiceNumber = `${settings.invoice_prefix}-${String(invSeq).padStart(5, '0')}`;
        await client.query(
          `UPDATE restaurant_settings SET next_invoice_seq = next_invoice_seq + 1 WHERE tenant_id = $1`,
          [req.auth!.tenantId]
        );

        let tableNumberSnap: string | null = null;
        if (ord.table_id) {
          const tbl = await client.query<{ table_number: string }>(
            `SELECT table_number FROM dining_tables WHERE id = $1`,
            [ord.table_id]
          );
          tableNumberSnap = tbl.rows[0]?.table_number ?? null;
        }

        const restaurantSnapshot = {
          name: tenantRes.rows[0].name,
          displayName: tenantRes.rows[0].display_name,
          address: settings.address,
          city: settings.city,
          state: settings.state,
          pinCode: settings.pin_code,
          phone: settings.phone,
          email: settings.email,
          gstin: settings.gstin,
          fssaiNumber: settings.fssai_number,
          receiptHeader: settings.receipt_header,
          receiptFooter: settings.receipt_footer,
          serviceChargeLabel: settings.service_charge_label,
          packagingChargeLabel: settings.packaging_charge_label || 'Packaging Charge',
          deliveryChargeLabel: settings.delivery_charge_label || 'Delivery Charge',
          logoUrl: settings.show_logo_on_receipt ? settings.logo_url : null,
          paperWidth: settings.print_paper_width,
          showReprintWatermark: settings.show_reprint_watermark
        };

        const invInsert = await client.query<{ id: string }>(
          `INSERT INTO invoices (
            tenant_id, branch_id, order_id, invoice_number, idempotency_key, status,
            customer_name, customer_phone, customer_gstin, order_type, table_number_snapshot,
            cashier_user_id, cashier_name_snapshot, restaurant_snapshot, tax_mode,
            subtotal, item_discount_total, bill_discount_total, taxable_amount,
            cgst_amount, sgst_amount, igst_amount, total_tax_amount,
            service_charge_amount, packaging_charge_amount, delivery_charge_amount,
            round_off, grand_total, paid_amount, due_amount
          ) VALUES (
            $1, $2, $3, $4, $5, 'issued',
            $6, $7, $8, $9, $10,
            $11, $12, $13::jsonb, $14,
            $15, $16, $17, $18,
            $19, $20, $21, $22,
            $23, $24, $25, $26, $27, 0, $27
          ) RETURNING id`,
          [
            req.auth!.tenantId,
            ord.branch_id,
            ord.id,
            invoiceNumber,
            idempKey,
            ord.customer_name,
            ord.customer_phone,
            ord.customer_gstin,
            ord.order_type,
            tableNumberSnap,
            req.auth!.userId,
            req.auth!.fullName,
            JSON.stringify(restaurantSnapshot),
            ord.tax_mode,
            recalcOrder.subtotal,
            recalcOrder.item_discount_total,
            recalcOrder.bill_discount_total,
            recalcOrder.taxable_amount,
            recalcOrder.cgst_amount,
            recalcOrder.sgst_amount,
            recalcOrder.igst_amount,
            recalcOrder.tax_amount,
            recalcOrder.service_charge_amount,
            recalcOrder.packaging_charge_amount ?? 0,
            recalcOrder.delivery_charge_amount ?? 0,
            recalcOrder.round_off,
            recalcOrder.grand_total
          ]
        );
        const invoiceId = invInsert.rows[0].id;

        const orderItemsRes = await client.query<{
          id: string;
          item_name_snapshot: string;
          variant_name_snapshot: string | null;
          quantity: number;
          unit_price: string;
          modifiers_unit_total: string;
          discount_amount: string;
          tax_rate_percent: string;
          tax_inclusive: boolean;
          taxable_amount: string;
          cgst_amount: string;
          sgst_amount: string;
          igst_amount: string;
          tax_amount: string;
          line_total: string;
          modifiers_summary: string | null;
        }>(
          `SELECT oi.*,
                  (SELECT string_agg(oim.option_name_snapshot, ', ')
                   FROM order_item_modifiers oim WHERE oim.order_item_id = oi.id) AS modifiers_summary
           FROM order_items oi
           WHERE oi.order_id = $1 AND oi.tenant_id = $2 AND oi.prep_status <> 'cancelled'`,
          [ord.id, req.auth!.tenantId]
        );

        for (const oi of orderItemsRes.rows) {
          const combinedUnit = new Decimal(oi.unit_price).plus(oi.modifiers_unit_total || 0).toFixed(2);
          await client.query(
            `INSERT INTO invoice_items (
              tenant_id, invoice_id, order_item_id, item_name_snapshot, variant_name_snapshot,
              modifiers_summary, quantity, unit_price, discount_amount, tax_rate_percent,
              tax_inclusive, taxable_amount, cgst_amount, sgst_amount, igst_amount, tax_amount, line_total
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
            [
              req.auth!.tenantId,
              invoiceId,
              oi.id,
              oi.item_name_snapshot,
              oi.variant_name_snapshot,
              oi.modifiers_summary ?? null,
              oi.quantity,
              combinedUnit,
              oi.discount_amount,
              oi.tax_rate_percent,
              oi.tax_inclusive,
              oi.taxable_amount,
              oi.cgst_amount,
              oi.sgst_amount,
              oi.igst_amount,
              oi.tax_amount,
              oi.line_total
            ]
          );
        }

        await client.query(
          `UPDATE orders SET status = 'billed', billed_at = NOW(), updated_by_user_id = $1
           WHERE id = $2 AND tenant_id = $3 AND status NOT IN ('partially_paid', 'paid')`,
          [req.auth!.userId, ord.id, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'INVOICE_GENERATED',
          entityType: 'invoice',
          entityId: invoiceId,
          summary: `Generated invoice ${invoiceNumber} (₹${recalcOrder.grand_total}) for order ${ord.order_number}`,
          metadata: { orderId: ord.id, invoiceNumber },
          ipAddress: req.ip
        });

        const hydrated = await fetchHydratedInvoice(client, req.auth!.tenantId!, invoiceId);
        return { ...hydrated, generatedKotTickets };
      });

      res.status(201).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

billingRouter.post(
  '/invoices/:id/hold',
  requireActiveSubscription,
  requirePermission('billing:record_payment', 'pos:update_order'),
  validateBody(
    z.object({
      releaseTable: z.boolean().optional().default(false),
      note: z.string().trim().max(250).optional().nullable()
    })
  ),
  async (req, res, next) => {
    try {
      const { releaseTable, note } = req.body;
      const invoice = await withReqTenant(req, async (client) => {
        const invRes = await client.query<{
          id: string;
          order_id: string;
          invoice_number: string;
          status: string;
          due_amount: string;
        }>(
          `SELECT id, order_id, invoice_number, status, due_amount
           FROM invoices WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const inv = invRes.rows[0];
        if (!inv) throw new NotFoundError('Invoice not found');
        if (!['issued', 'partially_paid'].includes(inv.status) || Number(inv.due_amount) <= 0) {
          throw new ConflictError(`Cannot hold payment on a ${inv.status} invoice`);
        }

        await client.query(
          `UPDATE orders
           SET is_payment_held = TRUE,
               payment_hold_note = COALESCE($1, payment_hold_note),
               payment_held_at = NOW(),
               payment_held_by_user_id = $2
           WHERE id = $3 AND tenant_id = $4`,
          [note?.trim() || null, req.auth!.userId, inv.order_id, req.auth!.tenantId]
        );

        let releasedTableNumber: string | null = null;
        if (releaseTable) {
          const tblRes = await client.query<{ id: string; table_number: string }>(
            `UPDATE dining_tables
             SET status = 'available', active_order_id = NULL
             WHERE active_order_id = $1 AND tenant_id = $2
             RETURNING id, table_number`,
            [inv.order_id, req.auth!.tenantId]
          );
          if (tblRes.rows[0]) {
            releasedTableNumber = tblRes.rows[0].table_number;
            await writeAuditLog(client, {
              tenantId: req.auth!.tenantId!,
              actorUserId: req.auth!.userId,
              actorUsername: req.auth!.username,
              actorScope: 'tenant_user',
              action: 'TABLE_RELEASED_ON_HOLD',
              entityType: 'dining_table',
              entityId: tblRes.rows[0].id,
              summary: `Released Table ${releasedTableNumber} while placing ${inv.invoice_number} on payment hold`,
              metadata: { orderId: inv.order_id, tableNumber: releasedTableNumber },
              ipAddress: req.ip
            });
          }
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'PAYMENT_HELD',
          entityType: 'invoice',
          entityId: inv.id,
          summary: `Placed invoice ${inv.invoice_number} (Due ₹${inv.due_amount}) on payment hold${
            releasedTableNumber ? ` & released Table ${releasedTableNumber}` : ''
          }${note ? ` — ${note}` : ''}`,
          metadata: { orderId: inv.order_id, invoiceNumber: inv.invoice_number },
          ipAddress: req.ip
        });

        return fetchHydratedInvoice(client, req.auth!.tenantId!, inv.id);
      });

      res.json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

const RecordPaymentSchema = z.object({
  invoiceId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  holdRemaining: z.boolean().optional().default(false),
  holdNote: z.string().trim().max(250).optional().nullable(),
  releaseTable: z.boolean().optional().default(false),
  payments: z
    .array(
      z.object({
        paymentMethod: z.enum(['cash', 'upi', 'card', 'other']),
        amount: z.coerce.number().positive(),
        referenceNumber: z.string().trim().max(120).optional().nullable(),
        notes: z.string().trim().max(300).optional().nullable()
      })
    )
    .min(1)
});

billingRouter.post(
  '/payments',
  requireActiveSubscription,
  requirePermission('billing:record_payment'),
  validateBody(RecordPaymentSchema),
  async (req, res, next) => {
    try {
      const baseIdempKey = (req.get('Idempotency-Key') || req.body.idempotencyKey || '').trim() || null;

      const invoice = await withReqTenant(req, async (client) => {
        if (baseIdempKey) {
          const existingPay = await client.query<{ invoice_id: string }>(
            `SELECT invoice_id FROM payments WHERE tenant_id = $1 AND idempotency_key = $2 LIMIT 1`,
            [req.auth!.tenantId, `${baseIdempKey}:0`]
          );
          if (existingPay.rows[0]) {
            return fetchHydratedInvoice(client, req.auth!.tenantId!, existingPay.rows[0].invoice_id);
          }
        }

        const invRes = await client.query<{
          id: string;
          branch_id: string;
          order_id: string;
          invoice_number: string;
          status: string;
          grand_total: string;
          paid_amount: string;
          due_amount: string;
        }>(
          `SELECT id, branch_id, order_id, invoice_number, status, grand_total, paid_amount, due_amount
           FROM invoices WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.body.invoiceId, req.auth!.tenantId]
        );
        const inv = invRes.rows[0];
        if (!inv) throw new NotFoundError('Invoice not found');
        if (['void', 'refunded', 'paid'].includes(inv.status)) {
          throw new ConflictError(`Invoice is already ${inv.status}`);
        }

        const settingsRes = await client.query<{
          allow_split_payments: boolean;
          allow_partial_payments: boolean;
        }>(
          `SELECT allow_split_payments, allow_partial_payments FROM restaurant_settings WHERE tenant_id = $1`,
          [req.auth!.tenantId]
        );
        const settings = settingsRes.rows[0];

        if (req.body.payments.length > 1 && !settings?.allow_split_payments) {
          throw new ForbiddenError('Split payments are disabled in restaurant settings');
        }

        let totalBatch = new Decimal(0);
        for (const p of req.body.payments) {
          totalBatch = totalBatch.plus(new Decimal(p.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP));
        }

        const currentDue = new Decimal(inv.due_amount);
        if (totalBatch.gt(currentDue.plus(new Decimal('0.01')))) {
          throw new BadRequestError(
            `Payment total (₹${totalBatch.toFixed(2)}) exceeds due balance (₹${currentDue.toFixed(2)})`
          );
        }

        const nextPaid = new Decimal(inv.paid_amount).plus(totalBatch);
        const nextDue = Decimal.max(new Decimal(0), new Decimal(inv.grand_total).minus(nextPaid));
        const isFullyPaid = nextDue.lte(new Decimal('0.01'));

        if (!isFullyPaid && !settings?.allow_partial_payments) {
          throw new ForbiddenError('Partial payments are disabled; full invoice settlement is required');
        }

        for (let idx = 0; idx < req.body.payments.length; idx++) {
          const p = req.body.payments[idx];
          const amt = new Decimal(p.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
          const itemIdemp = baseIdempKey ? `${baseIdempKey}:${idx}` : null;
          await client.query(
            `INSERT INTO payments (
              tenant_id, branch_id, invoice_id, order_id, idempotency_key,
              payment_method, amount, reference_number, status, notes, received_by_user_id
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'completed', $9, $10)`,
            [
              req.auth!.tenantId,
              inv.branch_id,
              inv.id,
              inv.order_id,
              itemIdemp,
              p.paymentMethod,
              amt,
              p.referenceNumber ?? null,
              p.notes ?? null,
              req.auth!.userId
            ]
          );
        }

        const nextStatus = isFullyPaid ? 'paid' : 'partially_paid';
        const effectiveDue = isFullyPaid ? '0.00' : nextDue.toFixed(2);

        await client.query(
          `UPDATE invoices SET paid_amount = $1, due_amount = $2, status = $3 WHERE id = $4 AND tenant_id = $5`,
          [nextPaid.toFixed(2), effectiveDue, nextStatus, inv.id, req.auth!.tenantId]
        );

        const holdRequested = !isFullyPaid && Boolean(req.body.holdRemaining);
        const holdNoteVal = req.body.holdNote?.trim() || null;

        await client.query(
          `UPDATE orders
           SET paid_amount = $1,
               due_amount = $2,
               status = $3,
               closed_at = CASE WHEN $4 THEN NOW() ELSE closed_at END,
               is_payment_held = CASE WHEN $4 THEN FALSE WHEN $7 THEN TRUE ELSE is_payment_held END,
               payment_hold_note = CASE WHEN $4 THEN NULL WHEN $7 THEN COALESCE($8, payment_hold_note) ELSE payment_hold_note END,
               payment_held_at = CASE WHEN $4 THEN NULL WHEN $7 THEN NOW() ELSE payment_held_at END,
               payment_held_by_user_id = CASE WHEN $4 THEN NULL WHEN $7 THEN $9 ELSE payment_held_by_user_id END
           WHERE id = $5 AND tenant_id = $6`,
          [
            nextPaid.toFixed(2),
            effectiveDue,
            nextStatus,
            isFullyPaid,
            inv.order_id,
            req.auth!.tenantId,
            holdRequested,
            holdNoteVal,
            req.auth!.userId
          ]
        );

        if (isFullyPaid) {
          // Close KOTs and release table cleanly
          await client.query(
            `UPDATE kot_tickets SET status = 'completed' WHERE order_id = $1 AND tenant_id = $2 AND status <> 'cancelled'`,
            [inv.order_id, req.auth!.tenantId]
          );
          await client.query(
            `UPDATE dining_tables SET status = 'available', active_order_id = NULL
             WHERE active_order_id = $1 AND tenant_id = $2`,
            [inv.order_id, req.auth!.tenantId]
          );
        } else if (holdRequested && req.body.releaseTable) {
          const releasedTbl = await client.query<{ id: string; table_number: string }>(
            `UPDATE dining_tables
             SET status = 'available', active_order_id = NULL
             WHERE active_order_id = $1 AND tenant_id = $2
             RETURNING id, table_number`,
            [inv.order_id, req.auth!.tenantId]
          );
          if (releasedTbl.rows[0]) {
            await writeAuditLog(client, {
              tenantId: req.auth!.tenantId!,
              actorUserId: req.auth!.userId,
              actorUsername: req.auth!.username,
              actorScope: 'tenant_user',
              action: 'TABLE_RELEASED_ON_HOLD',
              entityType: 'dining_table',
              entityId: releasedTbl.rows[0].id,
              summary: `Released Table ${releasedTbl.rows[0].table_number} while holding remaining ₹${effectiveDue} on ${inv.invoice_number}`,
              ipAddress: req.ip
            });
          }
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'PAYMENT_RECORDED',
          entityType: 'invoice',
          entityId: inv.id,
          summary: `Recorded payment of ₹${totalBatch.toFixed(2)} on invoice ${inv.invoice_number} (${nextStatus})`,
          metadata: {
            orderId: inv.order_id,
            invoiceNumber: inv.invoice_number,
            methods: req.body.payments.map((p: any) => `${p.paymentMethod}:${p.amount}`)
          },
          ipAddress: req.ip
        });

        return fetchHydratedInvoice(client, req.auth!.tenantId!, inv.id);
      });

      res.status(201).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

billingRouter.post(
  '/invoices/:id/hold',
  requireActiveSubscription,
  requirePermission('billing:record_payment', 'pos:update_order'),
  validateBody(
    z.object({
      releaseTable: z.boolean().optional().default(false),
      note: z.string().trim().max(250).optional().nullable()
    })
  ),
  async (req, res, next) => {
    try {
      const { releaseTable, note } = req.body;
      const invoice = await withReqTenant(req, async (client) => {
        const invRes = await client.query<{
          id: string;
          order_id: string;
          invoice_number: string;
          status: string;
          due_amount: string;
        }>(
          `SELECT id, order_id, invoice_number, status, due_amount
           FROM invoices WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const inv = invRes.rows[0];
        if (!inv) throw new NotFoundError('Invoice not found');
        if (!['issued', 'partially_paid'].includes(inv.status) || Number(inv.due_amount) <= 0) {
          throw new ConflictError(`Cannot hold payment on a ${inv.status} invoice`);
        }

        await client.query(
          `UPDATE orders
           SET is_payment_held = TRUE,
               payment_hold_note = COALESCE($1, payment_hold_note),
               payment_held_at = NOW(),
               payment_held_by_user_id = $2
           WHERE id = $3 AND tenant_id = $4`,
          [note?.trim() || null, req.auth!.userId, inv.order_id, req.auth!.tenantId]
        );

        let releasedTableNumber: string | null = null;
        if (releaseTable) {
          const tblRes = await client.query<{ id: string; table_number: string }>(
            `UPDATE dining_tables
             SET status = 'available', active_order_id = NULL
             WHERE active_order_id = $1 AND tenant_id = $2
             RETURNING id, table_number`,
            [inv.order_id, req.auth!.tenantId]
          );
          if (tblRes.rows[0]) {
            releasedTableNumber = tblRes.rows[0].table_number;
            await writeAuditLog(client, {
              tenantId: req.auth!.tenantId!,
              actorUserId: req.auth!.userId,
              actorUsername: req.auth!.username,
              actorScope: 'tenant_user',
              action: 'TABLE_RELEASED_ON_HOLD',
              entityType: 'dining_table',
              entityId: tblRes.rows[0].id,
              summary: `Released Table ${releasedTableNumber} while placing ${inv.invoice_number} on payment hold`,
              metadata: { orderId: inv.order_id, tableNumber: releasedTableNumber },
              ipAddress: req.ip
            });
          }
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'PAYMENT_HELD',
          entityType: 'invoice',
          entityId: inv.id,
          summary: `Placed invoice ${inv.invoice_number} (Due ₹${inv.due_amount}) on payment hold${
            releasedTableNumber ? ` & released Table ${releasedTableNumber}` : ''
          }${note ? ` — ${note}` : ''}`,
          metadata: { orderId: inv.order_id, invoiceNumber: inv.invoice_number },
          ipAddress: req.ip
        });

        return fetchHydratedInvoice(client, req.auth!.tenantId!, inv.id);
      });

      res.json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

billingRouter.post(
  '/invoices/:id/reprint',
  requireActiveSubscription,
  requirePermission('billing:reprint_invoice', 'billing:view'),
  async (req, res, next) => {
    try {
      const invoice = await withReqTenant(req, async (client) => {
        const upd = await client.query<{
          id: string;
          order_id: string;
          invoice_number: string;
          reprint_count: number;
        }>(
          `UPDATE invoices SET reprint_count = reprint_count + 1 WHERE id = $1 AND tenant_id = $2 RETURNING id, order_id, invoice_number, reprint_count`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!upd.rows[0]) throw new NotFoundError('Invoice not found');

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'INVOICE_REPRINTED',
          entityType: 'invoice',
          entityId: upd.rows[0].id,
          summary: `Reprinted invoice ${upd.rows[0].invoice_number} (reprint #${upd.rows[0].reprint_count})`,
          metadata: {
            orderId: upd.rows[0].order_id,
            invoiceNumber: upd.rows[0].invoice_number,
            reprintCount: upd.rows[0].reprint_count
          },
          ipAddress: req.ip
        });

        const data = await fetchHydratedInvoice(client, req.auth!.tenantId!, upd.rows[0].id);
        return { ...data, isReprint: true };
      });
      res.json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

billingRouter.post(
  '/refunds',
  requireActiveSubscription,
  requirePermission('billing:refund_void'),
  validateBody(
    z.object({
      invoiceId: z.string().uuid(),
      idempotencyKey: z.string().trim().min(4).max(120).optional(),
      amount: z.coerce.number().positive(),
      refundMethod: z.enum(['cash', 'upi', 'card', 'other']),
      reason: z.string().trim().min(2).max(300),
      referenceNumber: z.string().trim().max(120).optional().nullable()
    })
  ),
  async (req, res, next) => {
    try {
      const idempKey = (req.get('Idempotency-Key') || req.body.idempotencyKey || '').trim() || null;

      const invoice = await withReqTenant(req, async (client) => {
        if (idempKey) {
          const ex = await client.query<{ invoice_id: string }>(
            `SELECT invoice_id FROM refunds WHERE tenant_id = $1 AND idempotency_key = $2`,
            [req.auth!.tenantId, idempKey]
          );
          if (ex.rows[0]) return fetchHydratedInvoice(client, req.auth!.tenantId!, ex.rows[0].invoice_id);
        }

        const invRes = await client.query<{
          id: string;
          order_id: string;
          branch_id: string;
          invoice_number: string;
          paid_amount: string;
        }>(
          `SELECT id, order_id, branch_id, invoice_number, paid_amount FROM invoices WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.body.invoiceId, req.auth!.tenantId]
        );
        const inv = invRes.rows[0];
        if (!inv) throw new NotFoundError('Invoice not found');

        const prevRefunds = await client.query<{ total: string }>(
          `SELECT COALESCE(SUM(amount), 0)::text AS total FROM refunds WHERE invoice_id = $1 AND tenant_id = $2`,
          [inv.id, req.auth!.tenantId]
        );
        const refundedSoFar = new Decimal(prevRefunds.rows[0].total);
        const maxRefundable = new Decimal(inv.paid_amount).minus(refundedSoFar);
        const reqAmt = new Decimal(req.body.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

        if (reqAmt.gt(maxRefundable)) {
          throw new BadRequestError(`Refund exceeds refundable amount (₹${maxRefundable.toFixed(2)})`);
        }

        await client.query(
          `INSERT INTO refunds (
            tenant_id, branch_id, invoice_id, idempotency_key, amount, refund_method, reason, reference_number, processed_by_user_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            req.auth!.tenantId,
            inv.branch_id,
            inv.id,
            idempKey,
            reqAmt.toFixed(2),
            req.body.refundMethod,
            req.body.reason,
            req.body.referenceNumber ?? null,
            req.auth!.userId
          ]
        );

        const totalRefundedAfter = refundedSoFar.plus(reqAmt);
        if (totalRefundedAfter.gte(new Decimal(inv.paid_amount))) {
          await client.query(`UPDATE invoices SET status = 'refunded' WHERE id = $1 AND tenant_id = $2`, [
            inv.id,
            req.auth!.tenantId
          ]);
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'REFUND_ISSUED',
          entityType: 'invoice',
          entityId: inv.id,
          summary: `Issued ₹${reqAmt.toFixed(2)} refund on invoice ${inv.invoice_number}: ${req.body.reason}`,
          metadata: { orderId: inv.order_id, invoiceNumber: inv.invoice_number, amount: reqAmt.toFixed(2) },
          ipAddress: req.ip
        });

        return fetchHydratedInvoice(client, req.auth!.tenantId!, inv.id);
      });

      res.status(201).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

billingRouter.post(
  '/invoices/:id/void',
  requireActiveSubscription,
  requirePermission('billing:refund_void'),
  validateBody(z.object({ reason: z.string().trim().min(2).max(300) })),
  async (req, res, next) => {
    try {
      const invoice = await withReqTenant(req, async (client) => {
        const invRes = await client.query<{
          id: string;
          order_id: string;
          invoice_number: string;
          status: string;
          paid_amount: string;
        }>(
          `SELECT id, order_id, invoice_number, status, paid_amount FROM invoices WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const inv = invRes.rows[0];
        if (!inv) throw new NotFoundError('Invoice not found');
        if (inv.status === 'void') throw new ConflictError('Invoice is already void');
        if (Number(inv.paid_amount) > 0 && inv.status !== 'refunded') {
          throw new ConflictError('Refund collected payments before voiding this invoice');
        }

        await client.query(
          `UPDATE invoices SET status = 'void', voided_at = NOW(), voided_by_user_id = $1, void_reason = $2
           WHERE id = $3 AND tenant_id = $4`,
          [req.auth!.userId, req.body.reason, inv.id, req.auth!.tenantId]
        );
        await client.query(
          `UPDATE orders SET status = 'placed' WHERE id = $1 AND tenant_id = $2 AND status = 'billed'`,
          [inv.order_id, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'INVOICE_VOIDED',
          entityType: 'invoice',
          entityId: inv.id,
          summary: `Voided invoice ${inv.invoice_number}: ${req.body.reason}`,
          ipAddress: req.ip
        });

        return fetchHydratedInvoice(client, req.auth!.tenantId!, inv.id);
      });
      res.json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);
