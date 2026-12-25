import type { PoolClient } from 'pg';
import { writeAuditLog } from '../../utils/audit.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { allocateKotSequences } from '../../utils/sequences.js';

export interface SendPendingKotInput {
  tenantId: string;
  orderId: string;
  actorUserId: string;
  actorUsername: string;
  notes?: string | null;
  ipAddress?: string;
}

/**
 * Generates station-grouped KOT tickets for any un-sent item quantities on an order.
 * Returns [] when all active items already have kot_sent_qty >= quantity.
 */
export async function sendPendingKotForOrder(
  client: PoolClient,
  input: SendPendingKotInput
): Promise<any[]> {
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
    [input.orderId, input.tenantId]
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
    [ord.id, input.tenantId]
  );

  if (pendingRes.rows.length === 0) {
    return [];
  }

  const byStation = new Map<string, typeof pendingRes.rows>();
  for (const item of pendingRes.rows) {
    const station = item.kitchen_station_snapshot || 'Main Kitchen';
    const list = byStation.get(station) || [];
    list.push(item);
    byStation.set(station, list);
  }

  const stationEntries = Array.from(byStation.entries());
  const allocatedKots = await allocateKotSequences(client, input.tenantId, stationEntries.length);

  const createdTicketIds: string[] = [];

  for (let idx = 0; idx < stationEntries.length; idx += 1) {
    const [station, stationItems] = stationEntries[idx];
    const { businessDate, dailyKotNumber, kotSerialNumber, kotNumber } = allocatedKots[idx];

    const printerRes = await client.query<{ id: string }>(
      `SELECT id FROM printers
       WHERE tenant_id = $1 AND branch_id = $2 AND printer_type = 'kot' AND is_active = TRUE
         AND (LOWER(station_name) = LOWER($3) OR is_default = TRUE)
       ORDER BY (LOWER(COALESCE(station_name, '')) = LOWER($3)) DESC, is_default DESC
       LIMIT 1`,
      [input.tenantId, ord.branch_id, station]
    );

    const ktRes = await client.query<{ id: string }>(
      `INSERT INTO kot_tickets (
        tenant_id, branch_id, order_id, business_date, daily_kot_number, kot_serial_number,
        kot_number, station_name, printer_id, status, notes, created_by_user_id
      ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, 'new', $10, $11) RETURNING id`,
      [
        input.tenantId,
        ord.branch_id,
        ord.id,
        businessDate,
        dailyKotNumber,
        kotSerialNumber,
        kotNumber,
        station,
        printerRes.rows[0]?.id ?? null,
        input.notes ?? ord.order_notes ?? null,
        input.actorUserId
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
          input.tenantId,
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
        [stItem.quantity, stItem.id, input.tenantId]
      );
    }

    await writeAuditLog(client, {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorUsername: input.actorUsername,
      actorScope: 'tenant_user',
      action: 'KOT_CREATED',
      entityType: 'kot_ticket',
      entityId: ticketId,
      summary: `Generated KOT ${kotNumber} (Serial #${kotSerialNumber}, ${station}) for order ${ord.order_number}`,
      metadata: {
        orderId: ord.id,
        kotNumber,
        businessDate,
        dailyKotNumber,
        kotSerialNumber,
        stationName: station,
        itemsCount: stationItems.length,
        items: stationItems.map((i) => `${i.item_name_snapshot} x${i.quantity - i.kot_sent_qty}`)
      },
      ipAddress: input.ipAddress
    });
  }

  if (ord.status === 'draft') {
    await client.query(
      `UPDATE orders SET status = 'placed', updated_by_user_id = $1 WHERE id = $2 AND tenant_id = $3`,
      [input.actorUserId, ord.id, input.tenantId]
    );
  }

  const fullTickets = await client.query(
    `SELECT kt.id, kt.kot_number, kt.daily_kot_number, kt.kot_serial_number,
            TO_CHAR(kt.business_date, 'YYYY-MM-DD') AS business_date,
            kt.order_id, kt.station_name, kt.status, kt.print_count, kt.notes, kt.created_at,
            o.order_number, o.daily_order_number, o.order_serial_number, o.order_type, dt.table_number,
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
     WHERE kt.id = ANY($1::uuid[]) AND kt.tenant_id = $2
     GROUP BY kt.id, o.order_number, o.daily_order_number, o.order_serial_number, o.order_type, dt.table_number, p.paper_width`,
    [createdTicketIds, input.tenantId]
  );

  return fullTickets.rows;
}
