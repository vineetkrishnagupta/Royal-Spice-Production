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
import {
  buildCsv,
  extractCsvTextFromUpload,
  parseBoolCsv,
  parseCsv,
  pickCsvField,
  uploadCsv
} from '../../utils/csv.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import {
  indianMobileSchema,
  isValidEmail,
  isValidIndianGstin,
  isValidIndianMobile,
  optionalEmailSchema,
  optionalGstinSchema
} from '../../utils/validators.js';

export const customersRouter = Router();
customersRouter.use(authenticate, requireTenantUser);

const CUSTOMER_CSV_HEADERS = ['name', 'phone', 'email', 'gstin', 'address', 'tags', 'notes', 'is_active'];

const CustomerBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: indianMobileSchema,
  email: optionalEmailSchema,
  gstin: optionalGstinSchema,
  address: z.string().trim().max(500).optional().nullable(),
  tags: z.string().trim().max(200).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional().default(true)
});

customersRouter.get(
  '/',
  requirePermission('customers:view', 'customers:manage', 'pos:view'),
  async (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const sort = typeof req.query.sort === 'string' ? req.query.sort : 'recent';
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(500, Math.max(1, Number(req.query.limit || 50)));
      const offset = (page - 1) * limit;
      const orderBy =
        sort === 'name'
          ? 'LOWER(c.name) ASC, c.created_at DESC'
          : sort === 'orders'
          ? 'COALESCE(stats.total_orders, 0) DESC, COALESCE(stats.last_order_at, c.created_at) DESC, c.name ASC'
          : 'COALESCE(stats.last_order_at, c.created_at) DESC, c.name ASC';

      const data = await withReqTenant(req, async (client) => {
        const params: unknown[] = [req.auth!.tenantId];
        let where = `c.tenant_id = $1 AND c.archived_at IS NULL`;

        if (status === 'active') where += ` AND c.is_active = TRUE`;
        if (status === 'inactive') where += ` AND c.is_active = FALSE`;
        if (search) {
          params.push(`%${search}%`);
          where += ` AND (c.name ILIKE $${params.length} OR c.phone ILIKE $${params.length} OR COALESCE(c.email, '') ILIKE $${params.length} OR COALESCE(c.gstin, '') ILIKE $${params.length} OR COALESCE(c.tags, '') ILIKE $${params.length} OR COALESCE(c.address, '') ILIKE $${params.length})`;
        }

        const countRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM customers c WHERE ${where}`,
          params
        );

        params.push(limit, offset);
        const listRes = await client.query(
          `SELECT c.*,
                  COALESCE(stats.total_orders, 0)::int AS total_orders,
                  COALESCE(stats.total_spent, 0)::numeric(12,2) AS total_spent,
                  stats.last_order_at
           FROM customers c
           LEFT JOIN LATERAL (
             SELECT COUNT(*) AS total_orders,
                    SUM(o.grand_total) AS total_spent,
                    MAX(o.created_at) AS last_order_at
             FROM orders o
             WHERE o.tenant_id = c.tenant_id
               AND o.status <> 'cancelled'
               AND (
                 o.customer_id = c.id
                 OR (o.customer_id IS NULL AND c.phone <> '' AND o.customer_phone = c.phone)
               )
           ) stats ON TRUE
           WHERE ${where}
           ORDER BY ${orderBy}
           LIMIT $${params.length - 1} OFFSET $${params.length}`,
          params
        );

        const summaryRes = await client.query<{
          total_customers: string;
          active_customers: string;
          repeat_customers: string;
          total_revenue: string;
        }>(
          `WITH cust_stats AS (
             SELECT c.id,
                    c.is_active,
                    COUNT(o.id) AS ord_cnt,
                    COALESCE(SUM(o.grand_total), 0) AS spent
             FROM customers c
             LEFT JOIN orders o
               ON o.tenant_id = c.tenant_id
               AND o.status <> 'cancelled'
               AND (o.customer_id = c.id OR (o.customer_id IS NULL AND c.phone <> '' AND o.customer_phone = c.phone))
             WHERE c.tenant_id = $1 AND c.archived_at IS NULL
             GROUP BY c.id, c.is_active
           )
           SELECT COUNT(*)::text AS total_customers,
                  COUNT(*) FILTER (WHERE is_active = TRUE)::text AS active_customers,
                  COUNT(*) FILTER (WHERE ord_cnt >= 2)::text AS repeat_customers,
                  COALESCE(SUM(spent), 0)::numeric(12,2)::text AS total_revenue
           FROM cust_stats`,
          [req.auth!.tenantId]
        );

        const s = summaryRes.rows[0];
        return {
          items: listRes.rows,
          total: Number(countRes.rows[0].cnt),
          page,
          limit,
          summary: {
            totalCustomers: Number(s?.total_customers || 0),
            activeCustomers: Number(s?.active_customers || 0),
            repeatCustomers: Number(s?.repeat_customers || 0),
            totalRevenue: Number(s?.total_revenue || 0)
          }
        };
      });

      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

customersRouter.get(
  '/import-template',
  requirePermission('customers:view', 'customers:manage'),
  (_req, res) => {
    const csv = buildCsv(CUSTOMER_CSV_HEADERS, [
      ['Ananya Sharma', '9876543210', 'ananya@example.com', '27ABCDE1234F1Z5', 'MG Road, Pune', 'VIP, Regular', 'Prefers less spicy', 'true'],
      ['Rohan Kapoor', '9811122233', '', '', 'Sector 18, Noida', 'Corporate', '', 'true']
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="customers-import-template.csv"');
    res.send(csv);
  }
);

customersRouter.get(
  '/export',
  requirePermission('customers:view', 'customers:manage'),
  async (req, res, next) => {
    try {
      const rows = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `SELECT c.name, c.phone, c.email, c.gstin, c.address, c.tags, c.notes, c.is_active,
                  COALESCE(stats.total_orders, 0)::int AS total_orders,
                  COALESCE(stats.total_spent, 0)::numeric(12,2) AS total_spent
           FROM customers c
           LEFT JOIN LATERAL (
             SELECT COUNT(*) AS total_orders,
                    SUM(o.grand_total) AS total_spent
             FROM orders o
             WHERE o.tenant_id = c.tenant_id
               AND o.status <> 'cancelled'
               AND (o.customer_id = c.id OR (o.customer_id IS NULL AND c.phone <> '' AND o.customer_phone = c.phone))
           ) stats ON TRUE
           WHERE c.tenant_id = $1 AND c.archived_at IS NULL
           ORDER BY c.name ASC`,
          [req.auth!.tenantId]
        );
        return r.rows;
      });

      const csv = buildCsv(
        [...CUSTOMER_CSV_HEADERS, 'total_orders', 'total_spent'],
        rows.map((r) => [
          r.name,
          r.phone,
          r.email ?? '',
          r.gstin ?? '',
          r.address ?? '',
          r.tags ?? '',
          r.notes ?? '',
          r.is_active,
          r.total_orders,
          r.total_spent
        ])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="customers.csv"');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  }
);

customersRouter.post(
  '/import-csv',
  requireActiveSubscription,
  requirePermission('customers:manage'),
  uploadCsv.single('file'),
  async (req, res, next) => {
    try {
      const csvText = extractCsvTextFromUpload(req.file, req.body?.csvText);
      const parsed = parseCsv(csvText);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        throw new BadRequestError('CSV must include a header row and at least one customer row');
      }
      if (parsed.rows.length > 200) {
        throw new BadRequestError('Maximum 200 customers can be imported per CSV upload');
      }

      const updateExisting =
        String(req.query.updateExisting ?? req.body?.updateExisting ?? 'true').toLowerCase() !== 'false';

      const summary = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const existingRes = await client.query<{ id: string; phone: string }>(
          `SELECT id, phone FROM customers WHERE tenant_id = $1 AND archived_at IS NULL`,
          [tenantId]
        );
        const byPhone = new Map<string, string>();
        for (const row of existingRes.rows) {
          byPhone.set(row.phone.trim().toLowerCase(), row.id);
        }

        let created = 0;
        let updated = 0;
        let skipped = 0;
        const errors: Array<{ row: number; name: string; error: string }> = [];

        for (let idx = 0; idx < parsed.rows.length; idx++) {
          const rowNum = idx + 2;
          const raw = parsed.rows[idx];
          const name = pickCsvField(raw, ['name', 'customer_name', 'full_name']);
          const phone = pickCsvField(raw, ['phone', 'mobile', 'mobile_number', 'contact']);

          try {
            if (!name || name.length < 2 || name.length > 120) {
              throw new Error('Customer name is required (2-120 chars)');
            }
            if (!phone || !isValidIndianMobile(phone)) {
              throw new Error('Phone must be a valid 10-digit Indian mobile number (starts with 6-9)');
            }
            const email = pickCsvField(raw, ['email', 'email_address']) || null;
            if (email && !isValidEmail(email)) {
              throw new Error(`Invalid email "${email}"`);
            }
            const gstinRaw = pickCsvField(raw, ['gstin', 'gst_number']).toUpperCase();
            if (gstinRaw && !isValidIndianGstin(gstinRaw)) {
              throw new Error(`Invalid 15-character GSTIN "${gstinRaw}"`);
            }
            const gstin = gstinRaw || null;
            const address = pickCsvField(raw, ['address', 'delivery_address']) || null;
            const tags = pickCsvField(raw, ['tags', 'tag', 'segment']) || null;
            const notes = pickCsvField(raw, ['notes', 'note', 'remarks']) || null;
            const isActive = parseBoolCsv(pickCsvField(raw, ['is_active', 'active', 'status']), true);

            const key = phone.toLowerCase();
            const existingId = byPhone.get(key);
            if (existingId) {
              if (!updateExisting) {
                skipped++;
                continue;
              }
              await client.query(
                `UPDATE customers
                 SET name = $1,
                     email = COALESCE($2, email),
                     gstin = COALESCE($3, gstin),
                     address = COALESCE($4, address),
                     tags = COALESCE($5, tags),
                     notes = COALESCE($6, notes),
                     is_active = $7
                 WHERE id = $8 AND tenant_id = $9`,
                [name, email, gstin, address, tags, notes, isActive, existingId, tenantId]
              );
              updated++;
            } else {
              const ins = await client.query<{ id: string }>(
                `INSERT INTO customers (tenant_id, name, phone, email, gstin, address, tags, notes, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                 RETURNING id`,
                [tenantId, name, phone, email, gstin, address, tags, notes, isActive]
              );
              byPhone.set(key, ins.rows[0].id);
              created++;
            }
          } catch (rowErr) {
            errors.push({
              row: rowNum,
              name: name || phone || `Row ${rowNum}`,
              error: rowErr instanceof Error ? rowErr.message : 'Invalid row'
            });
          }
        }

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'CUSTOMERS_CSV_IMPORTED',
          entityType: 'customer',
          summary: `Customer CSV import: ${created} created, ${updated} updated, ${skipped} skipped, ${errors.length} error(s)`,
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

customersRouter.get(
  '/:id',
  requirePermission('customers:view', 'customers:manage', 'pos:view'),
  async (req, res, next) => {
    try {
      const data = await withReqTenant(req, async (client) => {
        const custRes = await client.query(
          `SELECT c.*,
                  COALESCE(stats.total_orders, 0)::int AS total_orders,
                  COALESCE(stats.total_spent, 0)::numeric(12,2) AS total_spent,
                  stats.last_order_at
           FROM customers c
           LEFT JOIN LATERAL (
             SELECT COUNT(*) AS total_orders,
                    SUM(o.grand_total) AS total_spent,
                    MAX(o.created_at) AS last_order_at
             FROM orders o
             WHERE o.tenant_id = c.tenant_id
               AND o.status <> 'cancelled'
               AND (o.customer_id = c.id OR (o.customer_id IS NULL AND c.phone <> '' AND o.customer_phone = c.phone))
           ) stats ON TRUE
           WHERE c.id = $1 AND c.tenant_id = $2 AND c.archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        const customer = custRes.rows[0];
        if (!customer) throw new NotFoundError('Customer not found');

        const ordersRes = await client.query(
          `SELECT o.id, o.order_number, o.order_type, o.status, o.grand_total, o.paid_amount, o.due_amount,
                  o.created_at, dt.table_number
           FROM orders o
           LEFT JOIN dining_tables dt ON dt.id = o.table_id
           WHERE o.tenant_id = $1
             AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))
           ORDER BY o.created_at DESC
           LIMIT 50`,
          [req.auth!.tenantId, customer.id, customer.phone]
        );

        return { ...customer, orders: ordersRes.rows };
      });

      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

customersRouter.post(
  '/',
  requireActiveSubscription,
  requirePermission('customers:manage', 'pos:create_order'),
  validateBody(CustomerBodySchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const cleanEmail = b.email === '' ? null : (b.email ?? null);
      const cleanGstin = b.gstin ? b.gstin.toUpperCase() : null;

      const customer = await withReqTenant(req, async (client) => {
        const dup = await client.query(
          `SELECT id FROM customers WHERE tenant_id = $1 AND LOWER(TRIM(phone)) = LOWER($2) AND archived_at IS NULL`,
          [req.auth!.tenantId, b.phone]
        );
        if (dup.rows[0]) {
          throw new ConflictError('A customer with this phone number already exists');
        }

        const r = await client.query(
          `INSERT INTO customers (tenant_id, name, phone, email, gstin, address, tags, notes, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING *`,
          [
            req.auth!.tenantId,
            b.name,
            b.phone,
            cleanEmail,
            cleanGstin,
            b.address ?? null,
            b.tags ?? null,
            b.notes ?? null,
            b.isActive
          ]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'CUSTOMER_CREATED',
          entityType: 'customer',
          entityId: r.rows[0].id,
          summary: `Added customer "${b.name}" (${b.phone})`,
          ipAddress: req.ip
        });

        return r.rows[0];
      });

      res.status(201).json({ success: true, data: customer });
    } catch (err) {
      next(err);
    }
  }
);

customersRouter.patch(
  '/:id',
  requireActiveSubscription,
  requirePermission('customers:manage'),
  validateBody(CustomerBodySchema.partial()),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withReqTenant(req, async (client) => {
        const existing = await client.query<{ id: string }>(
          `SELECT id FROM customers WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!existing.rows[0]) throw new NotFoundError('Customer not found');

        if (b.phone) {
          const dup = await client.query(
            `SELECT id FROM customers WHERE tenant_id = $1 AND LOWER(TRIM(phone)) = LOWER($2) AND id <> $3 AND archived_at IS NULL`,
            [req.auth!.tenantId, b.phone, req.params.id]
          );
          if (dup.rows[0]) {
            throw new ConflictError('Another customer already uses this phone number');
          }
        }

        const r = await client.query(
          `UPDATE customers
           SET name = COALESCE($1, name),
               phone = COALESCE($2, phone),
               email = CASE WHEN $3::boolean THEN $4 ELSE email END,
               gstin = CASE WHEN $5::boolean THEN $6 ELSE gstin END,
               address = CASE WHEN $7::boolean THEN $8 ELSE address END,
               tags = CASE WHEN $9::boolean THEN $10 ELSE tags END,
               notes = CASE WHEN $11::boolean THEN $12 ELSE notes END,
               is_active = COALESCE($13, is_active)
           WHERE id = $14 AND tenant_id = $15
           RETURNING *`,
          [
            b.name ?? null,
            b.phone ?? null,
            b.email !== undefined,
            b.email ? b.email : null,
            b.gstin !== undefined,
            b.gstin ? b.gstin.toUpperCase() : null,
            b.address !== undefined,
            b.address ? b.address : null,
            b.tags !== undefined,
            b.tags ? b.tags : null,
            b.notes !== undefined,
            b.notes ? b.notes : null,
            b.isActive ?? null,
            req.params.id,
            req.auth!.tenantId
          ]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'CUSTOMER_UPDATED',
          entityType: 'customer',
          entityId: String(req.params.id),
          summary: `Updated customer "${r.rows[0].name}"`,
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

customersRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('customers:manage'),
  async (req, res, next) => {
    try {
      await withReqTenant(req, async (client) => {
        const r = await client.query<{ name: string }>(
          `UPDATE customers
           SET archived_at = NOW(), is_active = FALSE
           WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL
           RETURNING name`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!r.rows[0]) throw new NotFoundError('Customer not found');

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'CUSTOMER_ARCHIVED',
          entityType: 'customer',
          entityId: String(req.params.id),
          summary: `Archived customer "${r.rows[0].name}"`,
          ipAddress: req.ip
        });
      });

      res.json({ success: true, data: { archived: true } });
    } catch (err) {
      next(err);
    }
  }
);
