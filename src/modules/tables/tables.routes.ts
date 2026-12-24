import { Router } from 'express';
import { z } from 'zod';
import { runInSavepoint } from '../../db/pool.js';
import {
  authenticate,
  requireActiveSubscription,
  requirePermission,
  requireTenantUser,
  withReqTenant
} from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { writeAuditLog } from '../../utils/audit.js';
import {
  buildCsv,
  extractCsvTextFromUpload,
  parseBoolCsv,
  parseCsv,
  pickCsvField,
  uploadCsv
} from '../../utils/csv.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { encryptTableToken } from '../../utils/tableCrypto.js';

export const tablesRouter = Router();

tablesRouter.use(authenticate, requireTenantUser);

tablesRouter.get('/', requirePermission('tables:view', 'pos:view'), async (req, res, next) => {
  try {
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const rows = await withReqTenant(req, async (client) => {
      const params: unknown[] = [req.auth!.tenantId];
      let branchSql = '';
      if (branchId) {
        params.push(branchId);
        branchSql = ` AND dt.branch_id = $${params.length}`;
      }
      const r = await client.query(
        `SELECT dt.*,
                b.name AS branch_name,
                o.order_number AS active_order_number,
                o.order_serial_number AS active_order_serial_number,
                o.status AS active_order_status,
                o.grand_total AS active_order_total,
                o.due_amount AS active_order_due,
                o.is_payment_held AS active_order_payment_held,
                o.payment_hold_note AS active_order_hold_note,
                o.created_at AS active_order_created_at
         FROM dining_tables dt
         JOIN branches b ON b.id = dt.branch_id
         LEFT JOIN orders o ON o.id = dt.active_order_id
         WHERE dt.tenant_id = $1 AND dt.archived_at IS NULL ${branchSql}
         ORDER BY dt.floor_section ASC, dt.sort_order ASC, dt.table_number ASC`,
        params
      );
      // Ensure every table has an AES-256-GCM encrypted qr_token ID
      for (const row of r.rows) {
        if ('qr_token' in row && (!row.qr_token || !String(row.qr_token).startsWith('etbl_'))) {
          const encrypted = encryptTableToken(req.auth!.tenantId!, row.id);
          await client.query(
            `UPDATE dining_tables SET qr_token = $1 WHERE id = $2 AND tenant_id = $3`,
            [encrypted, row.id, req.auth!.tenantId]
          );
          row.qr_token = encrypted;
        }
      }
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

tablesRouter.get('/export-csv', requirePermission('tables:view', 'tables:manage'), async (req, res, next) => {
  try {
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT dt.id, dt.table_number, dt.floor_section, dt.capacity, dt.status, dt.is_active,
                (to_jsonb(dt)->>'qr_token') AS qr_token
         FROM dining_tables dt
         WHERE dt.tenant_id = $1 AND dt.archived_at IS NULL
         ORDER BY dt.floor_section ASC, dt.sort_order ASC, dt.table_number ASC`,
        [req.auth!.tenantId]
      );
      return r.rows;
    });
    const csv = buildCsv(
      ['table_number', 'floor_section', 'capacity', 'status', 'is_active', 'encrypted_id'],
      rows.map((r) => [
        r.table_number,
        r.floor_section,
        r.capacity,
        r.status,
        r.is_active,
        r.qr_token || encryptTableToken(req.auth!.tenantId!, r.id)
      ])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="dining-tables.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

tablesRouter.post(
  '/import-csv',
  requireActiveSubscription,
  requirePermission('tables:manage'),
  uploadCsv.single('file'),
  async (req, res, next) => {
    try {
      const csvText = extractCsvTextFromUpload(req.file, req.body?.csvText);
      const parsed = parseCsv(csvText);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        throw new BadRequestError('CSV must include a header row and at least one table row');
      }
      if (parsed.rows.length > 200) {
        throw new BadRequestError('Maximum 200 tables can be imported per CSV upload');
      }

      const updateExisting =
        String(req.query.updateExisting ?? req.body?.updateExisting ?? 'true').toLowerCase() !== 'false';

      const summary = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        let branchId = req.auth!.branchId;
        if (!branchId) {
          const br = await client.query<{ id: string }>(
            `SELECT id FROM branches WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY is_default DESC LIMIT 1`,
            [tenantId]
          );
          branchId = br.rows[0]?.id ?? null;
        }
        if (!branchId) throw new BadRequestError('Branch is required');

        const limit = req.auth!.subscription?.limits.tables ?? 15;
        const existingRes = await client.query<{ id: string; table_number: string; active_order_id: string | null }>(
          `SELECT id, table_number, active_order_id
           FROM dining_tables
           WHERE tenant_id = $1 AND archived_at IS NULL`,
          [tenantId]
        );
        const byNumber = new Map<string, { id: string; activeOrderId: string | null }>();
        for (const row of existingRes.rows) {
          byNumber.set(row.table_number.trim().toLowerCase(), {
            id: row.id,
            activeOrderId: row.active_order_id
          });
        }

        let currentCount = existingRes.rows.length;
        let created = 0;
        let updated = 0;
        let skipped = 0;
        const errors: Array<{ row: number; name: string; error: string }> = [];

        for (let idx = 0; idx < parsed.rows.length; idx++) {
          const rowNum = idx + 2;
          const raw = parsed.rows[idx];
          const tableNumber = pickCsvField(raw, ['table_number', 'table', 'number', 'table_no', 'name']);

          try {
            await runInSavepoint(client, 'csv_row', async () => {
              if (!tableNumber || tableNumber.length > 30) {
                throw new Error('Table number is required (1–30 chars)');
              }
              const floorSection =
                pickCsvField(raw, ['floor_section', 'section', 'floor', 'area']) || 'Main Hall';
              if (floorSection.length > 80) {
                throw new Error('Floor/section cannot exceed 80 chars');
              }
              const capRaw = pickCsvField(raw, ['capacity', 'seats', 'seating']);
              const capacity = capRaw ? Number(capRaw) : 4;
              if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) {
                throw new Error(`Invalid capacity "${capRaw}" (must be 1–50)`);
              }
              const rawStatus = pickCsvField(raw, ['status']).toLowerCase();
              const status =
                rawStatus === 'reserved' || rawStatus === 'cleaning' || rawStatus === 'available'
                  ? rawStatus
                  : 'available';
              const isActive = parseBoolCsv(pickCsvField(raw, ['is_active', 'active']), true);

              const key = tableNumber.toLowerCase();
              const existing = byNumber.get(key);
              if (existing) {
                if (!updateExisting) {
                  skipped++;
                  return;
                }
                await client.query(
                  `UPDATE dining_tables
                   SET floor_section = $1,
                       capacity = $2,
                       is_active = $3,
                       status = CASE WHEN active_order_id IS NULL THEN $4 ELSE status END
                   WHERE id = $5 AND tenant_id = $6`,
                  [floorSection, capacity, isActive, status, existing.id, tenantId]
                );
                updated++;
              } else {
                if (currentCount >= limit) {
                  throw new Error(`Plan table limit (${limit}) reached`);
                }
                const ins = await client.query<{ id: string }>(
                  `INSERT INTO dining_tables (
                    tenant_id, branch_id, floor_section, table_number, display_name, capacity, status, is_active
                  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
                  [
                    tenantId,
                    branchId,
                    floorSection,
                    tableNumber,
                    `Table ${tableNumber}`,
                    capacity,
                    status,
                    isActive
                  ]
                );
                const tableId = ins.rows[0].id;
                const encryptedToken = encryptTableToken(tenantId, tableId);
                await client.query(
                  `UPDATE dining_tables SET qr_token = $1 WHERE id = $2 AND tenant_id = $3`,
                  [encryptedToken, tableId, tenantId]
                );
                byNumber.set(key, { id: tableId, activeOrderId: null });
                currentCount++;
                created++;
              }
            });
          } catch (rowErr) {
            errors.push({
              row: rowNum,
              name: tableNumber || `Row ${rowNum}`,
              error: (rowErr as Error).message
            });
          }
        }

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'TABLES_CSV_IMPORTED',
          entityType: 'dining_table',
          summary: `CSV imported dining tables: ${created} added, ${updated} updated, ${skipped} skipped`,
          metadata: { created, updated, skipped, errorCount: errors.length },
          ipAddress: req.ip
        });

        return { totalRows: parsed.rows.length, created, updated, skipped, errors };
      });

      res.json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }
);

const TableSchema = z.object({
  branchId: z.string().uuid().optional(),
  floorSection: z.string().trim().min(1).max(80).default('Main Hall'),
  tableNumber: z.string().trim().min(1).max(30),
  displayName: z.string().trim().max(80).optional().nullable(),
  capacity: z.coerce.number().int().min(1).max(50).default(4),
  sortOrder: z.coerce.number().int().min(0).optional().default(0)
});

tablesRouter.post(
  '/',
  requireActiveSubscription,
  requirePermission('tables:manage'),
  validateBody(TableSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const row = await withReqTenant(req, async (client) => {
        const countRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM dining_tables WHERE tenant_id = $1 AND archived_at IS NULL`,
          [req.auth!.tenantId]
        );
        const count = Number(countRes.rows[0].cnt);
        const limit = req.auth!.subscription?.limits.tables ?? 15;
        if (count >= limit) {
          throw new ForbiddenError(
            `Plan table limit reached (${limit}). Upgrade your subscription to add more tables.`,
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
        if (!branchId) throw new BadRequestError('Branch is required');

        const r = await client.query<{ id: string }>(
          `INSERT INTO dining_tables (tenant_id, branch_id, floor_section, table_number, display_name, capacity, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [
            req.auth!.tenantId,
            branchId,
            b.floorSection,
            b.tableNumber,
            b.displayName || `Table ${b.tableNumber}`,
            b.capacity,
            b.sortOrder
          ]
        );
        const encryptedToken = encryptTableToken(req.auth!.tenantId!, r.rows[0].id);
        const updatedRow = await client.query(
          `UPDATE dining_tables SET qr_token = $1 WHERE id = $2 AND tenant_id = $3 RETURNING *`,
          [encryptedToken, r.rows[0].id, req.auth!.tenantId]
        );
        return updatedRow.rows[0];
      });
      res.status(201).json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

const UpdateTableSchema = TableSchema.partial().extend({
  status: z.enum(['available', 'occupied', 'reserved', 'cleaning']).optional(),
  isActive: z.boolean().optional()
});

tablesRouter.patch(
  '/:id',
  requireActiveSubscription,
  requirePermission('tables:manage', 'pos:update_order', 'pos:create_order'),
  validateBody(UpdateTableSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withReqTenant(req, async (client) => {
        const currentRes = await client.query<{
          id: string;
          table_number: string;
          status: string;
          active_order_id: string | null;
        }>(
          `SELECT id, table_number, status, active_order_id
           FROM dining_tables WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const current = currentRes.rows[0];
        if (!current) throw new NotFoundError('Table not found');

        // Critical SRS Rule: Do not mark a table available while an active unpaid order exists
        if (b.status && b.status !== 'occupied' && current.active_order_id) {
          const ordRes = await client.query<{ status: string; due_amount: string }>(
            `SELECT status, due_amount FROM orders WHERE id = $1 AND tenant_id = $2`,
            [current.active_order_id, req.auth!.tenantId]
          );
          const activeOrd = ordRes.rows[0];
          if (activeOrd && !['paid', 'cancelled'].includes(activeOrd.status)) {
            throw new ConflictError(
              `Table ${current.table_number} has an active unpaid order (${activeOrd.status}). Complete payment, cancel, or transfer the order before releasing the table.`
            );
          }
        }

        const r = await client.query(
          `UPDATE dining_tables
           SET floor_section = COALESCE($1, floor_section),
               table_number = COALESCE($2, table_number),
               display_name = COALESCE($3, display_name),
               capacity = COALESCE($4, capacity),
               sort_order = COALESCE($5, sort_order),
               status = COALESCE($6, status),
               is_active = COALESCE($7, is_active)
           WHERE id = $8 AND tenant_id = $9 RETURNING *`,
          [
            b.floorSection ?? null,
            b.tableNumber ?? null,
            b.displayName ?? null,
            b.capacity ?? null,
            b.sortOrder ?? null,
            b.status ?? null,
            b.isActive ?? null,
            req.params.id,
            req.auth!.tenantId
          ]
        );

        if (b.status && b.status !== current.status) {
          await writeAuditLog(client, {
            tenantId: req.auth!.tenantId!,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            actorScope: 'tenant_user',
            action: 'TABLE_STATUS_CHANGED',
            entityType: 'dining_table',
            entityId: current.id,
            summary: `Table ${current.table_number} changed from ${current.status} to ${b.status}`,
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

tablesRouter.post(
  '/:id/regenerate-qr',
  requireActiveSubscription,
  requirePermission('tables:manage'),
  async (req, res, next) => {
    try {
      const updated = await withReqTenant(req, async (client) => {
        const cur = await client.query<{ id: string; table_number: string }>(
          `SELECT id, table_number FROM dining_tables WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!cur.rows[0]) throw new NotFoundError('Table not found');
        const nextToken = encryptTableToken(req.auth!.tenantId!, cur.rows[0].id);
        const r = await client.query(
          `UPDATE dining_tables SET qr_token = $1 WHERE id = $2 AND tenant_id = $3 RETURNING *`,
          [nextToken, cur.rows[0].id, req.auth!.tenantId]
        );
        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'TABLE_QR_REGENERATED',
          entityType: 'dining_table',
          entityId: cur.rows[0].id,
          summary: `Regenerated encrypted QR ID for Table ${cur.rows[0].table_number}`,
          ipAddress: req.ip
        });
        return r.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

tablesRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('tables:manage'),
  async (req, res, next) => {
    try {
      await withReqTenant(req, async (client) => {
        const cur = await client.query<{ active_order_id: string | null }>(
          `SELECT active_order_id FROM dining_tables WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!cur.rows[0]) throw new NotFoundError('Table not found');
        if (cur.rows[0].active_order_id) {
          throw new ConflictError('Cannot delete a table with an active order');
        }
        await client.query(
          `UPDATE dining_tables SET archived_at = NOW(), is_active = FALSE WHERE id = $1 AND tenant_id = $2`,
          [req.params.id, req.auth!.tenantId]
        );
      });
      res.json({ success: true, data: { archived: true } });
    } catch (err) {
      next(err);
    }
  }
);
