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
        params.push(`%${search}%`);
        const p = `$${params.length}`;
        where += `
          AND (
            kt.kot_number ILIKE ${p}
            OR o.order_number ILIKE ${p}
            OR kt.station_name ILIKE ${p}
            OR COALESCE(dt.table_number, '') ILIKE ${p}
            OR COALESCE(o.customer_name, '') ILIKE ${p}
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
        `SELECT kt.id, kt.kot_number, kt.order_id, kt.station_name, kt.printer_id, kt.status,
                kt.print_count, kt.notes, kt.created_at, kt.updated_at,
                o.order_number, o.order_type, o.status AS order_status, o.order_notes, o.customer_name,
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
                      'status', ki.status
                    ) ORDER BY ki.created_at ASC
                  ) FILTER (WHERE ki.id IS NOT NULL), '[]'
                ) AS items
         FROM kot_tickets kt
         JOIN orders o ON o.id = kt.order_id
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         LEFT JOIN printers p ON p.id = kt.printer_id
         LEFT JOIN kot_items ki ON ki.kot_ticket_id = kt.id
         WHERE ${where}
         GROUP BY kt.id, o.order_number, o.order_type, o.status, o.order_notes, o.customer_name,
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
        const ordRes = await client.query<{
          id: string;
          branch_id: string;
          order_number: string;
          order_type: string;
          status: string;
          order_notes: string | null;
          table_id: string | null;
        }>(
          `SELECT id, branch_id, order_number, order_type, status, order_notes, table_id
           FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.body.orderId, req.auth!.tenantId]
        );
        const ord = ordRes.rows[0];
        if (!ord) throw new NotFoundError('Order not found');
        if (['paid', 'cancelled'].includes(ord.status)) {
          throw new ConflictError(`Cannot send KOT for a ${ord.status} order`);
        }

        const pendingRes = await client.query<{
          id: string;
          item_name_snapshot: string;
          variant_name_snapshot: string | null;
          kitchen_station_snapshot: string;
          quantity: number;
          kot_sent_qty: number;
          item_notes: string | null;
          modifiers_summary: string | null;
        }>(
          `SELECT oi.id, oi.item_name_snapshot, oi.variant_name_snapshot, oi.kitchen_station_snapshot,
                  oi.quantity, oi.kot_sent_qty, oi.item_notes,
                  (SELECT string_agg(oim.option_name_snapshot, ', ')
                   FROM order_item_modifiers oim WHERE oim.order_item_id = oi.id) AS modifiers_summary
           FROM order_items oi
           WHERE oi.order_id = $1 AND oi.tenant_id = $2
             AND oi.prep_status <> 'cancelled'
             AND oi.quantity > oi.kot_sent_qty
           ORDER BY oi.created_at ASC`,
          [ord.id, req.auth!.tenantId]
        );

        if (pendingRes.rows.length === 0) {
          throw new BadRequestError('No new or additional item quantities to send to kitchen');
        }

        // Group incremental quantities by kitchen station
        const byStation = new Map<string, typeof pendingRes.rows>();
        for (const item of pendingRes.rows) {
          const station = item.kitchen_station_snapshot || 'Main Kitchen';
          const list = byStation.get(station) || [];
          list.push(item);
          byStation.set(station, list);
        }

        const settingsRes = await client.query<{ kot_prefix: string; next_kot_seq: number }>(
          `SELECT kot_prefix, next_kot_seq FROM restaurant_settings WHERE tenant_id = $1 FOR UPDATE`,
          [req.auth!.tenantId]
        );
        let seq = settingsRes.rows[0].next_kot_seq;
        const kotPrefix = settingsRes.rows[0].kot_prefix;

        const createdTicketIds: string[] = [];

        for (const [station, stationItems] of byStation.entries()) {
          const kotNumber = `${kotPrefix}-${String(seq).padStart(4, '0')}`;
          seq += 1;

          const printerRes = await client.query<{ id: string }>(
            `SELECT id FROM printers
             WHERE tenant_id = $1 AND branch_id = $2 AND printer_type = 'kot' AND is_active = TRUE
               AND (LOWER(station_name) = LOWER($3) OR is_default = TRUE)
             ORDER BY (LOWER(COALESCE(station_name, '')) = LOWER($3)) DESC, is_default DESC
             LIMIT 1`,
            [req.auth!.tenantId, ord.branch_id, station]
          );

          const ktRes = await client.query<{ id: string }>(
            `INSERT INTO kot_tickets (
              tenant_id, branch_id, order_id, kot_number, station_name, printer_id, status, notes, created_by_user_id
            ) VALUES ($1, $2, $3, $4, $5, $6, 'new', $7, $8) RETURNING id`,
            [
              req.auth!.tenantId,
              ord.branch_id,
              ord.id,
              kotNumber,
              station,
              printerRes.rows[0]?.id ?? null,
              req.body.notes ?? ord.order_notes ?? null,
              req.auth!.userId
            ]
          );
          const ticketId = ktRes.rows[0].id;
          createdTicketIds.push(ticketId);

          for (const stItem of stationItems) {
            const deltaQty = stItem.quantity - stItem.kot_sent_qty;
            await client.query(
              `INSERT INTO kot_items (
                tenant_id, kot_ticket_id, order_item_id, item_name_snapshot, variant_name_snapshot,
                modifiers_summary, quantity, item_notes, status
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'new')`,
              [
                req.auth!.tenantId,
                ticketId,
                stItem.id,
                stItem.item_name_snapshot,
                stItem.variant_name_snapshot,
                stItem.modifiers_summary ?? null,
                deltaQty,
                stItem.item_notes ?? null
              ]
            );

            await client.query(
              `UPDATE order_items SET kot_sent_qty = $1, prep_status = 'sent' WHERE id = $2 AND tenant_id = $3`,
              [stItem.quantity, stItem.id, req.auth!.tenantId]
            );
          }

          await writeAuditLog(client, {
            tenantId: req.auth!.tenantId!,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            actorScope: 'tenant_user',
            action: 'KOT_CREATED',
            entityType: 'kot_ticket',
            entityId: ticketId,
            summary: `Generated KOT ${kotNumber} (${station}) for order ${ord.order_number}`,
            metadata: {
              orderId: ord.id,
              kotNumber,
              stationName: station,
              itemsCount: stationItems.length,
              items: stationItems.map(
                (i) => `${i.item_name_snapshot} x${i.quantity - i.kot_sent_qty}`
              )
            },
            ipAddress: req.ip
          });
        }

        await client.query(`UPDATE restaurant_settings SET next_kot_seq = $1 WHERE tenant_id = $2`, [
          seq,
          req.auth!.tenantId
        ]);

        if (ord.status === 'draft') {
          await client.query(
            `UPDATE orders SET status = 'placed', updated_by_user_id = $1 WHERE id = $2 AND tenant_id = $3`,
            [req.auth!.userId, ord.id, req.auth!.tenantId]
          );
        }

        const fullTickets = await client.query(
          `SELECT kt.id, kt.kot_number, kt.order_id, kt.station_name, kt.status, kt.print_count, kt.notes, kt.created_at,
                  o.order_number, o.order_type, dt.table_number,
                  p.paper_width AS printer_paper_width,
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
           JOIN orders o ON o.id = kt.order_id
           LEFT JOIN dining_tables dt ON dt.id = o.table_id
           LEFT JOIN printers p ON p.id = kt.printer_id
           LEFT JOIN kot_items ki ON ki.kot_ticket_id = kt.id
           WHERE kt.id = ANY($1::uuid[]) AND kt.tenant_id = $2
           GROUP BY kt.id, o.order_number, o.order_type, dt.table_number, p.paper_width`,
          [createdTicketIds, req.auth!.tenantId]
        );

        return fullTickets.rows;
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
          `SELECT kt.id, kt.kot_number, kt.order_id, kt.station_name, kt.status, kt.print_count, kt.notes, kt.created_at,
                  o.order_number, o.order_type, dt.table_number, p.paper_width AS printer_paper_width,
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
           JOIN orders o ON o.id = kt.order_id
           LEFT JOIN dining_tables dt ON dt.id = o.table_id
           LEFT JOIN printers p ON p.id = kt.printer_id
           LEFT JOIN kot_items ki ON ki.kot_ticket_id = kt.id
           WHERE kt.id = $1 AND kt.tenant_id = $2
           GROUP BY kt.id, o.order_number, o.order_type, dt.table_number, p.paper_width`,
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
