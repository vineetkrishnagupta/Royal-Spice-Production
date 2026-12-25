import { Router } from 'express';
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
import { sendPendingKotForOrder } from './kot.service.js';

export const kotRouter = Router();
kotRouter.use(authenticate, requireTenantUser);

// Notice: Never returns payment amounts or invoice totals on KOT payload!
kotRouter.get('/', requirePermission('kot:view', 'pos:view'), async (req, res, next) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
    const activeOnly = req.query.activeOnly !== 'false';
    const posVisibleOnly = req.query.posVisibleOnly === 'true';
    const orderType = typeof req.query.orderType === 'string' ? req.query.orderType.trim() : '';
    const station = typeof req.query.station === 'string' ? req.query.station.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const rawFrom = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const rawTo = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
    const fromDate = isoDateRe.test(rawFrom) ? rawFrom : '';
    const toDate = isoDateRe.test(rawTo) ? rawTo : '';
    const rawLimit = Number(req.query.limit);
    const limitVal =
      Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(500, Math.floor(rawLimit)) : null;

    const rows = await withReqTenant(req, async (client) => {
      const params: unknown[] = [req.auth!.tenantId];
      let where = `kt.tenant_id = $1`;
      if (statusFilter) {
        params.push(statusFilter);
        where += ` AND kt.status = $${params.length}`;
      } else if (activeOnly) {
        where += ` AND kt.status IN ('new', 'preparing', 'ready')`;
      }

      if (posVisibleOnly) {
        where += `
          AND o.status NOT IN ('paid', 'cancelled')
          AND (
            o.order_type <> 'dine_in'
            OR dt.active_order_id = o.id
            OR o.is_payment_held = TRUE
            OR o.status = 'partially_paid'
          )
        `;
      }

      if (orderType && ['dine_in', 'takeaway', 'delivery'].includes(orderType)) {
        params.push(orderType);
        where += ` AND o.order_type = $${params.length}`;
      }

      if (station) {
        params.push(station);
        where += ` AND kt.station_name = $${params.length}`;
      }

      if (fromDate) {
        params.push(fromDate);
        where += ` AND (kt.created_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`;
      }

      if (toDate) {
        params.push(toDate);
        where += ` AND (kt.created_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`;
      }

      if (search) {
        const cleanSerial = search.replace(/^#/, '');
        params.push(`%${search}%`);
        const p = `$${params.length}`;
        const serialClause = /^\d+$/.test(cleanSerial)
          ? (() => {
              params.push(Number(cleanSerial));
              const sp = `$${params.length}`;
              return `OR kt.kot_serial_number = ${sp} OR kt.daily_kot_number = ${sp} OR o.order_serial_number = ${sp}`;
            })()
          : '';
        where += `
          AND (
            kt.kot_number ILIKE ${p}
            OR o.order_number ILIKE ${p}
            OR kt.station_name ILIKE ${p}
            OR COALESCE(dt.table_number, '') ILIKE ${p}
            OR COALESCE(o.customer_name, '') ILIKE ${p}
            ${serialClause}
            OR EXISTS (
              SELECT 1 FROM kot_items ki2
              WHERE ki2.kot_ticket_id = kt.id
                AND (ki2.item_name_snapshot ILIKE ${p} OR COALESCE(ki2.variant_name_snapshot, '') ILIKE ${p})
            )
          )
        `;
      }

      const orderDir = statusFilter === 'completed' || !activeOnly ? 'DESC' : 'ASC';
      const limitClause = limitVal
        ? (() => {
            params.push(limitVal);
            return `LIMIT $${params.length}`;
          })()
        : '';

      const r = await client.query(
        `SELECT kt.id, kt.kot_number, kt.daily_kot_number, kt.kot_serial_number,
                TO_CHAR(kt.business_date, 'YYYY-MM-DD') AS business_date,
                kt.order_id, kt.station_name, kt.printer_id, kt.status,
                kt.print_count, kt.notes, kt.created_at, kt.updated_at,
                o.order_number, o.daily_order_number, o.order_serial_number,
                o.order_type, o.status AS order_status, o.order_notes, o.customer_name,
                dt.table_number, dt.floor_section,
                p.name AS printer_name, p.paper_width AS printer_paper_width,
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
                    ) ORDER BY ki.created_at ASC
                  ) FILTER (WHERE ki.id IS NOT NULL), '[]'
                ) AS items
         FROM kot_tickets kt
         JOIN orders o ON o.id = kt.order_id
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         LEFT JOIN printers p ON p.id = kt.printer_id
         LEFT JOIN kot_items ki ON ki.kot_ticket_id = kt.id
         WHERE ${where}
         GROUP BY kt.id, o.order_number, o.daily_order_number, o.order_serial_number, o.order_type, o.status, o.order_notes, o.customer_name,
                  dt.table_number, dt.floor_section, p.name, p.paper_width
         ORDER BY kt.created_at ${orderDir}
         ${limitClause}`,
        params
      );
      return r.rows;
    });

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

kotRouter.post(
  '/send',
  requireActiveSubscription,
  requirePermission('kot:send', 'pos:create_order'),
  validateBody(
    z.object({
      orderId: z.string().uuid(),
      notes: z.string().trim().max(300).optional().nullable()
    })
  ),
  async (req, res, next) => {
    try {
      const tickets = await withReqTenant(req, async (client) => {
        const created = await sendPendingKotForOrder(client, {
          tenantId: req.auth!.tenantId!,
          orderId: req.body.orderId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          notes: req.body.notes ?? null,
          ipAddress: req.ip
        });
        if (created.length === 0) {
          throw new BadRequestError('No new or additional item quantities to send to kitchen');
        }
        return created;
      });

      res.status(201).json({ success: true, data: tickets });
    } catch (err) {
      next(err);
    }
  }
);

kotRouter.patch(
  '/:ticketId/status',
  requireActiveSubscription,
  requirePermission('kot:update_status'),
  validateBody(z.object({ status: z.enum(['new', 'preparing', 'ready', 'completed']) })),
  async (req, res, next) => {
    try {
      const updated = await withReqTenant(req, async (client) => {
        const ktRes = await client.query<{
          id: string;
          order_id: string;
          kot_number: string;
          station_name: string;
          status: string;
        }>(
          `SELECT id, order_id, kot_number, station_name, status FROM kot_tickets WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.ticketId, req.auth!.tenantId]
        );
        const kt = ktRes.rows[0];
        if (!kt) throw new NotFoundError('KOT ticket not found');
        if (kt.status === 'cancelled') throw new ConflictError('Cannot update a cancelled KOT');

        const r = await client.query(
          `UPDATE kot_tickets SET status = $1 WHERE id = $2 AND tenant_id = $3 RETURNING *`,
          [req.body.status, kt.id, req.auth!.tenantId]
        );

        const itemStatus = req.body.status === 'completed' ? 'ready' : req.body.status;
        await client.query(
          `UPDATE kot_items SET status = $1, updated_by_user_id = $2 WHERE kot_ticket_id = $3 AND tenant_id = $4 AND status <> 'cancelled'`,
          [itemStatus, req.auth!.userId, kt.id, req.auth!.tenantId]
        );

        if (req.body.status === 'preparing' || req.body.status === 'ready') {
          await client.query(
            `UPDATE orders SET status = $1, updated_by_user_id = $2
             WHERE id = $3 AND tenant_id = $4 AND status IN ('placed', 'preparing', 'ready')`,
            [req.body.status, req.auth!.userId, kt.order_id, req.auth!.tenantId]
          );
          await client.query(
            `UPDATE order_items SET prep_status = $1
             WHERE id IN (SELECT order_item_id FROM kot_items WHERE kot_ticket_id = $2) AND tenant_id = $3 AND prep_status <> 'cancelled'`,
            [req.body.status, kt.id, req.auth!.tenantId]
          );
        }

        if (kt.status !== req.body.status) {
          await writeAuditLog(client, {
            tenantId: req.auth!.tenantId!,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            actorScope: 'tenant_user',
            action: 'KOT_STATUS_UPDATED',
            entityType: 'kot_ticket',
            entityId: kt.id,
            summary: `KOT ${kt.kot_number} (${kt.station_name}) status: ${kt.status} → ${req.body.status}`,
            metadata: {
              orderId: kt.order_id,
              kotNumber: kt.kot_number,
              stationName: kt.station_name,
              fromStatus: kt.status,
              toStatus: req.body.status
            },
            ipAddress: req.ip
          });
        }

        return r.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

kotRouter.post(
  '/:ticketId/reprint',
  requireActiveSubscription,
  requirePermission('kot:reprint', 'kot:send'),
  async (req, res, next) => {
    try {
      const ticket = await withReqTenant(req, async (client) => {
        const upd = await client.query<{
          id: string;
          order_id: string;
          kot_number: string;
          print_count: number;
        }>(
          `UPDATE kot_tickets SET print_count = print_count + 1 WHERE id = $1 AND tenant_id = $2 RETURNING id, order_id, kot_number, print_count`,
          [req.params.ticketId, req.auth!.tenantId]
        );
        if (!upd.rows[0]) throw new NotFoundError('KOT ticket not found');

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'KOT_REPRINTED',
          entityType: 'kot_ticket',
          entityId: upd.rows[0].id,
          summary: `Reprinted KOT ${upd.rows[0].kot_number} (print #${upd.rows[0].print_count})`,
          metadata: {
            orderId: upd.rows[0].order_id,
            kotNumber: upd.rows[0].kot_number,
            printCount: upd.rows[0].print_count
          },
          ipAddress: req.ip
        });

        const full = await client.query(
          `SELECT kt.id, kt.kot_number, kt.daily_kot_number, kt.kot_serial_number,
                  TO_CHAR(kt.business_date, 'YYYY-MM-DD') AS business_date,
                  kt.order_id, kt.station_name, kt.status, kt.print_count, kt.notes, kt.created_at,
                  o.order_number, o.daily_order_number, o.order_serial_number, o.order_type, dt.table_number, p.paper_width AS printer_paper_width,
                  COALESCE(
                    json_agg(
                      json_build_object(
                        'id', ki.id,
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
           JOIN orders o ON o.id = kt.order_id
           LEFT JOIN dining_tables dt ON dt.id = o.table_id
           LEFT JOIN printers p ON p.id = kt.printer_id
           LEFT JOIN kot_items ki ON ki.kot_ticket_id = kt.id
           WHERE kt.id = $1 AND kt.tenant_id = $2
           GROUP BY kt.id, o.order_number, o.daily_order_number, o.order_serial_number, o.order_type, dt.table_number, p.paper_width`,
          [req.params.ticketId, req.auth!.tenantId]
        );
        return { ...full.rows[0], isReprint: true };
      });
      res.json({ success: true, data: ticket });
    } catch (err) {
      next(err);
    }
  }
);
