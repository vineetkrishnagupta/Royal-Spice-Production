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
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import {
  applyInvoicePayment,
  fetchHydratedInvoice,
  generateOrGetOrderInvoice
} from './billing.service.js';

export const billingRouter = Router();
billingRouter.use(authenticate, requireTenantUser);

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

      const invoice = await withReqTenant(req, (client) =>
        generateOrGetOrderInvoice(client, {
          tenantId: req.auth!.tenantId!,
          orderId: req.body.orderId,
          userId: req.auth!.userId,
          username: req.auth!.username,
          fullName: req.auth!.fullName,
          idempKey,
          autoSendPendingKot: canAutoSendKot,
          ipAddress: req.ip
        })
      );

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

        const result = await applyInvoicePayment(client, {
          tenantId: req.auth!.tenantId!,
          invoiceId: req.body.invoiceId,
          userId: req.auth!.userId,
          username: req.auth!.username,
          payments: req.body.payments,
          baseIdempKey,
          holdRemaining: Boolean(req.body.holdRemaining),
          holdNote: req.body.holdNote ?? null,
          releaseTable: Boolean(req.body.releaseTable),
          ipAddress: req.ip
        });

        return result.invoice;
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
          due_amount: string;
        }>(
          `SELECT id, order_id, branch_id, invoice_number, paid_amount, due_amount FROM invoices WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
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
        const isInvoiceFullyRefunded =
          totalRefundedAfter.gte(new Decimal(inv.paid_amount)) &&
          new Decimal(inv.due_amount).lte(new Decimal('0.01'));
        if (isInvoiceFullyRefunded) {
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

        // If a paid order is now fully refunded, cancel the order automatically too
        if (isInvoiceFullyRefunded) {
          const ordRes = await client.query<{
            id: string;
            order_number: string;
            status: string;
            table_id: string | null;
            paid_amount: string;
          }>(
            `SELECT id, order_number, status, table_id, paid_amount
             FROM orders
             WHERE id = $1 AND tenant_id = $2
             FOR UPDATE`,
            [inv.order_id, req.auth!.tenantId]
          );
          const ord = ordRes.rows[0];

          if (ord && ord.status === 'paid' && new Decimal(ord.paid_amount).gt(0)) {
            const ordRefundRes = await client.query<{ total: string }>(
              `SELECT COALESCE(SUM(rf.amount), 0)::text AS total
               FROM refunds rf
               JOIN invoices i ON i.id = rf.invoice_id
               WHERE i.order_id = $1 AND i.tenant_id = $2 AND rf.tenant_id = $2`,
              [ord.id, req.auth!.tenantId]
            );
            const totalOrderRefunded = new Decimal(ordRefundRes.rows[0]?.total || 0);

            if (totalOrderRefunded.gte(new Decimal(ord.paid_amount))) {
              await client.query(
                `UPDATE orders
                 SET status = 'cancelled',
                     is_payment_held = FALSE,
                     payment_hold_note = NULL,
                     due_amount = 0.00,
                     cancellation_reason = $1,
                     cancelled_by_user_id = $2,
                     closed_at = COALESCE(closed_at, NOW())
                 WHERE id = $3 AND tenant_id = $4`,
                [req.body.reason, req.auth!.userId, ord.id, req.auth!.tenantId]
              );
              await client.query(
                `UPDATE order_items
                 SET prep_status = 'cancelled',
                     cancellation_reason = COALESCE(cancellation_reason, $1)
                 WHERE order_id = $2 AND tenant_id = $3 AND prep_status <> 'cancelled'`,
                [req.body.reason, ord.id, req.auth!.tenantId]
              );
              await client.query(
                `UPDATE kot_items
                 SET status = 'cancelled',
                     cancellation_reason = COALESCE(cancellation_reason, $1),
                     updated_by_user_id = $2
                 WHERE kot_ticket_id IN (
                   SELECT id FROM kot_tickets WHERE order_id = $3 AND tenant_id = $4
                 ) AND tenant_id = $4 AND status <> 'cancelled'`,
                [req.body.reason, req.auth!.userId, ord.id, req.auth!.tenantId]
              );
              await client.query(
                `UPDATE kot_tickets
                 SET status = 'cancelled'
                 WHERE order_id = $1 AND tenant_id = $2 AND status <> 'completed'`,
                [ord.id, req.auth!.tenantId]
              );
              if (ord.table_id) {
                await client.query(
                  `UPDATE dining_tables
                   SET status = 'available', active_order_id = NULL
                   WHERE id = $1 AND tenant_id = $2 AND active_order_id = $3`,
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
                summary: `Auto-cancelled order ${ord.order_number} after full refund of ₹${totalOrderRefunded.toFixed(2)}: ${req.body.reason}`,
                metadata: {
                  orderId: ord.id,
                  orderNumber: ord.order_number,
                  invoiceNumber: inv.invoice_number,
                  refundedTotal: totalOrderRefunded.toFixed(2),
                  autoCancelledByRefund: true
                },
                ipAddress: req.ip
              });
            }
          }
        }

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
