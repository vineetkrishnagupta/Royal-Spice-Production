import { Router } from 'express';
import { Decimal } from 'decimal.js';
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
import { applyInvoicePayment, generateOrGetOrderInvoice } from '../billing/billing.service.js';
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
                  COALESCE(stats.total_due, 0)::numeric(12,2) AS total_due,
                  COALESCE(stats.hold_orders, 0)::int AS hold_orders,
                  stats.last_order_at
           FROM customers c
           LEFT JOIN LATERAL (
             SELECT COUNT(*) AS total_orders,
                    SUM(o.grand_total) AS total_spent,
                    SUM(CASE WHEN o.status NOT IN ('paid', 'cancelled') THEN GREATEST(o.due_amount, 0) ELSE 0 END) AS total_due,
                    COUNT(*) FILTER (WHERE o.is_payment_held = TRUE AND o.status NOT IN ('paid', 'cancelled') AND o.due_amount > 0) AS hold_orders,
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
          total_due: string;
        }>(
          `WITH cust_stats AS (
             SELECT c.id,
                    c.is_active,
                    COUNT(o.id) AS ord_cnt,
                    COALESCE(SUM(o.grand_total), 0) AS spent,
                    COALESCE(SUM(CASE WHEN o.status NOT IN ('paid', 'cancelled') THEN GREATEST(o.due_amount, 0) ELSE 0 END), 0) AS due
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
                  COALESCE(SUM(spent), 0)::numeric(12,2)::text AS total_revenue,
                  COALESCE(SUM(due), 0)::numeric(12,2)::text AS total_due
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
            totalRevenue: Number(s?.total_revenue || 0),
            totalDue: Number(s?.total_due || 0)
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
            await runInSavepoint(client, 'csv_row', async () => {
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
                  return;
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
            });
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
        const tenantId = req.auth!.tenantId!;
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
          [req.params.id, tenantId]
        );
        const customer = custRes.rows[0];
        if (!customer) throw new NotFoundError('Customer not found');

        const summaryRes = await client.query<{
          total_orders: string;
          non_cancelled_orders: string;
          paid_orders: string;
          open_orders: string;
          cancelled_orders: string;
          dine_in_orders: string;
          takeaway_orders: string;
          delivery_orders: string;
          total_spent: string;
          total_paid: string;
          total_due: string;
          hold_orders_count: string;
          hold_due_amount: string;
        }>(
          `SELECT
             COUNT(*)::text AS total_orders,
             COUNT(*) FILTER (WHERE o.status <> 'cancelled')::text AS non_cancelled_orders,
             COUNT(*) FILTER (WHERE o.status = 'paid')::text AS paid_orders,
             COUNT(*) FILTER (WHERE o.status NOT IN ('paid', 'cancelled'))::text AS open_orders,
             COUNT(*) FILTER (WHERE o.status = 'cancelled')::text AS cancelled_orders,
             COUNT(*) FILTER (WHERE o.order_type = 'dine_in' AND o.status <> 'cancelled')::text AS dine_in_orders,
             COUNT(*) FILTER (WHERE o.order_type = 'takeaway' AND o.status <> 'cancelled')::text AS takeaway_orders,
             COUNT(*) FILTER (WHERE o.order_type = 'delivery' AND o.status <> 'cancelled')::text AS delivery_orders,
             COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.grand_total ELSE 0 END), 0)::numeric(12,2)::text AS total_spent,
             COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.paid_amount ELSE 0 END), 0)::numeric(12,2)::text AS total_paid,
             COALESCE(SUM(CASE WHEN o.status NOT IN ('paid', 'cancelled') THEN GREATEST(o.due_amount, 0) ELSE 0 END), 0)::numeric(12,2)::text AS total_due,
             COUNT(*) FILTER (WHERE o.is_payment_held = TRUE AND o.status NOT IN ('paid', 'cancelled') AND o.due_amount > 0)::text AS hold_orders_count,
             COALESCE(SUM(CASE WHEN o.is_payment_held = TRUE AND o.status NOT IN ('paid', 'cancelled') AND o.due_amount > 0 THEN GREATEST(o.due_amount, 0) ELSE 0 END), 0)::numeric(12,2)::text AS hold_due_amount
           FROM orders o
           WHERE o.tenant_id = $1
             AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))`,
          [tenantId, customer.id, customer.phone]
        );

        const ordersRes = await client.query(
          `SELECT o.id, o.order_number, o.order_type, o.status, o.grand_total, o.paid_amount, o.due_amount,
                  o.is_payment_held, o.payment_hold_note, o.payment_held_at, o.order_notes,
                  o.delivery_address, o.created_at, o.billed_at, o.closed_at,
                  dt.table_number, b.name AS branch_name,
                  (SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.prep_status <> 'cancelled') AS item_count,
                  inv.id AS active_invoice_id,
                  inv.invoice_number,
                  inv.status AS invoice_status,
                  (SELECT COALESCE(SUM(rf.amount), 0)::numeric(12,2)::text
                     FROM refunds rf
                     JOIN invoices inv_r ON inv_r.id = rf.invoice_id
                    WHERE inv_r.order_id = o.id AND inv_r.tenant_id = o.tenant_id) AS refunded_total
           FROM orders o
           LEFT JOIN dining_tables dt ON dt.id = o.table_id
           LEFT JOIN branches b ON b.id = o.branch_id
           LEFT JOIN LATERAL (
             SELECT id, invoice_number, status
             FROM invoices i
             WHERE i.order_id = o.id AND i.tenant_id = o.tenant_id AND i.status <> 'void'
             ORDER BY i.created_at DESC
             LIMIT 1
           ) inv ON TRUE
           WHERE o.tenant_id = $1
             AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))
           ORDER BY o.created_at DESC
           LIMIT 250`,
          [tenantId, customer.id, customer.phone]
        );

        const holdOrdersRes = await client.query(
          `SELECT o.id, o.order_number, o.order_type, o.status, o.grand_total, o.paid_amount, o.due_amount,
                  o.is_payment_held, o.payment_hold_note, o.payment_held_at, o.created_at,
                  dt.table_number,
                  inv.id AS active_invoice_id,
                  inv.invoice_number,
                  inv.status AS invoice_status,
                  (SELECT COALESCE(SUM(rf.amount), 0)::numeric(12,2)::text
                     FROM refunds rf
                     JOIN invoices inv_r ON inv_r.id = rf.invoice_id
                    WHERE inv_r.order_id = o.id AND inv_r.tenant_id = o.tenant_id) AS refunded_total
           FROM orders o
           LEFT JOIN dining_tables dt ON dt.id = o.table_id
           LEFT JOIN LATERAL (
             SELECT id, invoice_number, status
             FROM invoices i
             WHERE i.order_id = o.id AND i.tenant_id = o.tenant_id AND i.status <> 'void'
             ORDER BY i.created_at DESC
             LIMIT 1
           ) inv ON TRUE
           WHERE o.tenant_id = $1
             AND o.is_payment_held = TRUE
             AND o.status NOT IN ('paid', 'cancelled')
             AND o.due_amount > 0
             AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))
           ORDER BY COALESCE(o.payment_held_at, o.created_at) ASC`,
          [tenantId, customer.id, customer.phone]
        );

        const paymentsRes = await client.query(
          `SELECT p.id, p.invoice_id, p.order_id, p.payment_method, p.amount, p.reference_number,
                  p.status, p.notes, p.paid_at,
                  o.order_number, inv.invoice_number,
                  COALESCE(u.full_name, 'Staff') AS received_by_name
           FROM payments p
           JOIN orders o ON o.id = p.order_id
           JOIN invoices inv ON inv.id = p.invoice_id
           LEFT JOIN app_users u ON u.id = p.received_by_user_id
           WHERE p.tenant_id = $1
             AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))
           ORDER BY p.paid_at DESC
           LIMIT 200`,
          [tenantId, customer.id, customer.phone]
        );

        const refundsRes = await client.query(
          `SELECT r.id, r.invoice_id, r.amount, r.refund_method, r.reason, r.reference_number, r.refunded_at,
                  inv.invoice_number, o.id AS order_id, o.order_number,
                  COALESCE(u.full_name, 'Staff') AS processed_by_name
           FROM refunds r
           JOIN invoices inv ON inv.id = r.invoice_id
           JOIN orders o ON o.id = inv.order_id
           LEFT JOIN app_users u ON u.id = r.processed_by_user_id
           WHERE r.tenant_id = $1
             AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))
           ORDER BY r.refunded_at DESC
           LIMIT 100`,
          [tenantId, customer.id, customer.phone]
        );

        const topItemsRes = await client.query(
          `SELECT oi.item_name_snapshot AS item_name,
                  oi.variant_name_snapshot AS variant_name,
                  COALESCE(MAX(c.name), 'Uncategorized') AS category_name,
                  SUM(oi.quantity)::int AS total_qty,
                  COUNT(DISTINCT oi.order_id)::int AS orders_count,
                  COALESCE(SUM(oi.line_total), 0)::numeric(12,2) AS total_spend,
                  MAX(o.created_at) AS last_ordered_at
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id
           LEFT JOIN menu_items m ON m.id = oi.menu_item_id AND m.tenant_id = o.tenant_id
           LEFT JOIN categories c ON c.id = m.category_id AND c.tenant_id = o.tenant_id
           WHERE o.tenant_id = $1
             AND o.status <> 'cancelled'
             AND oi.prep_status <> 'cancelled'
             AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))
           GROUP BY oi.item_name_snapshot, oi.variant_name_snapshot
           ORDER BY total_qty DESC, total_spend DESC
           LIMIT 50`,
          [tenantId, customer.id, customer.phone]
        );

        const orderItemsRes = await client.query(
          `SELECT oi.order_id,
                  oi.item_name_snapshot AS item_name,
                  oi.variant_name_snapshot AS variant_name,
                  COALESCE(c.name, 'Uncategorized') AS category_name,
                  oi.quantity::int AS quantity,
                  COALESCE(oi.line_total, 0)::numeric(12,2) AS line_total,
                  o.created_at AS ordered_at
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id
           LEFT JOIN menu_items m ON m.id = oi.menu_item_id AND m.tenant_id = o.tenant_id
           LEFT JOIN categories c ON c.id = m.category_id AND c.tenant_id = o.tenant_id
           WHERE o.tenant_id = $1
             AND o.status <> 'cancelled'
             AND oi.prep_status <> 'cancelled'
             AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))
           ORDER BY o.created_at DESC
           LIMIT 2000`,
          [tenantId, customer.id, customer.phone]
        );

        const activityRes = await client.query(
          `WITH cust_orders AS (
             SELECT o.id
             FROM orders o
             WHERE o.tenant_id = $1
               AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))
           )
           SELECT al.id, al.action, al.entity_type, al.entity_id, al.summary, al.metadata,
                  al.actor_username,
                  COALESCE(au.full_name, al.actor_username, 'System') AS actor_name,
                  al.created_at
           FROM audit_logs al
           LEFT JOIN app_users au ON au.id = al.actor_user_id
           WHERE al.tenant_id = $1
             AND (
               (al.entity_type = 'customer' AND al.entity_id = $2)
               OR (al.entity_type = 'order' AND al.entity_id IN (SELECT id FROM cust_orders))
               OR (al.metadata->>'orderId' IN (SELECT id::text FROM cust_orders))
               OR (al.entity_type = 'invoice' AND al.entity_id IN (SELECT id FROM invoices WHERE order_id IN (SELECT id FROM cust_orders) AND tenant_id = $1))
               OR (al.entity_type = 'kot_ticket' AND al.entity_id IN (SELECT id FROM kot_tickets WHERE order_id IN (SELECT id FROM cust_orders) AND tenant_id = $1))
             )
           ORDER BY al.created_at DESC
           LIMIT 500`,
          [tenantId, customer.id, customer.phone]
        );

        const sm = summaryRes.rows[0];
        const nonCancelledCount = Number(sm?.non_cancelled_orders || 0);
        const totalSpentNum = Number(sm?.total_spent || 0);

        return {
          ...customer,
          summary: {
            totalOrders: Number(sm?.total_orders || 0),
            nonCancelledOrders: nonCancelledCount,
            paidOrders: Number(sm?.paid_orders || 0),
            openOrders: Number(sm?.open_orders || 0),
            cancelledOrders: Number(sm?.cancelled_orders || 0),
            dineInOrders: Number(sm?.dine_in_orders || 0),
            takeawayOrders: Number(sm?.takeaway_orders || 0),
            deliveryOrders: Number(sm?.delivery_orders || 0),
            totalSpent: totalSpentNum,
            totalPaid: Number(sm?.total_paid || 0),
            totalDue: Number(sm?.total_due || 0),
            holdOrdersCount: Number(sm?.hold_orders_count || 0),
            holdDueAmount: Number(sm?.hold_due_amount || 0),
            avgOrderValue: nonCancelledCount > 0 ? Number((totalSpentNum / nonCancelledCount).toFixed(2)) : 0
          },
          orders: ordersRes.rows,
          holdOrders: holdOrdersRes.rows,
          payments: paymentsRes.rows,
          refunds: refundsRes.rows,
          topItems: topItemsRes.rows,
          orderItems: orderItemsRes.rows,
          activityLogs: activityRes.rows
        };
      });

      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

const SettleCustomerHoldsSchema = z.object({
  orderIds: z.array(z.string().uuid()).min(1).max(200).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'other']),
  amount: z.coerce.number().positive().optional(),
  referenceNumber: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(120).optional()
});

customersRouter.post(
  '/:id/settle-holds',
  requireActiveSubscription,
  requirePermission('billing:record_payment'),
  validateBody(SettleCustomerHoldsSchema),
  async (req, res, next) => {
    try {
      const baseIdempKey =
        (req.get('Idempotency-Key') || req.body.idempotencyKey || '').trim() || null;

      const result = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const custRes = await client.query<{ id: string; name: string; phone: string }>(
          `SELECT id, name, phone FROM customers WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, tenantId]
        );
        const customer = custRes.rows[0];
        if (!customer) throw new NotFoundError('Customer not found');

        if (baseIdempKey) {
          const prevAudit = await client.query<{ metadata: any }>(
            `SELECT metadata FROM audit_logs
             WHERE tenant_id = $1 AND entity_type = 'customer' AND entity_id = $2
               AND action = 'CUSTOMER_HOLDS_SETTLED' AND metadata->>'idempotencyKey' = $3
             LIMIT 1`,
            [tenantId, customer.id, baseIdempKey]
          );
          if (prevAudit.rows[0]?.metadata?.summaryResult) {
            return prevAudit.rows[0].metadata.summaryResult;
          }
        }

        const params: unknown[] = [tenantId, customer.id, customer.phone];
        let where = `o.tenant_id = $1
          AND o.is_payment_held = TRUE
          AND o.status NOT IN ('paid', 'cancelled')
          AND o.due_amount > 0
          AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))`;

        if (req.body.orderIds && req.body.orderIds.length > 0) {
          params.push(req.body.orderIds);
          where += ` AND o.id = ANY($${params.length}::uuid[])`;
        } else {
          if (req.body.from) {
            params.push(req.body.from);
            where += ` AND (COALESCE(o.payment_held_at, o.created_at) AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`;
          }
          if (req.body.to) {
            params.push(req.body.to);
            where += ` AND (COALESCE(o.payment_held_at, o.created_at) AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`;
          }
        }

        const pendingRes = await client.query<{
          id: string;
          order_number: string;
          due_amount: string;
        }>(
          `SELECT o.id, o.order_number, o.due_amount
           FROM orders o
           WHERE ${where}
           ORDER BY COALESCE(o.payment_held_at, o.created_at) ASC
           FOR UPDATE`,
          params
        );

        const targetOrders = pendingRes.rows;
        if (targetOrders.length === 0) {
          throw new BadRequestError('No held orders found for the selected filter');
        }

        let totalTargetDue = new Decimal(0);
        for (const o of targetOrders) {
          totalTargetDue = totalTargetDue.plus(new Decimal(o.due_amount));
        }

        const requestedBudget =
          req.body.amount !== undefined
            ? new Decimal(req.body.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            : totalTargetDue;

        if (requestedBudget.gt(totalTargetDue.plus(new Decimal('0.01')))) {
          throw new BadRequestError(
            `Settlement amount (₹${requestedBudget.toFixed(2)}) exceeds held order balance (₹${totalTargetDue.toFixed(2)})`
          );
        }

        let remainingBudget = Decimal.min(requestedBudget, totalTargetDue);
        let settledTotal = new Decimal(0);
        const settledOrders: Array<{
          orderId: string;
          orderNumber: string;
          invoiceNumber: string;
          amountPaid: string;
          status: string;
        }> = [];

        for (let i = 0; i < targetOrders.length; i++) {
          if (remainingBudget.lte(new Decimal('0.009'))) break;
          const ord = targetOrders[i];

          const inv = await generateOrGetOrderInvoice(client, {
            tenantId,
            orderId: ord.id,
            userId: req.auth!.userId,
            username: req.auth!.username,
            fullName: req.auth!.fullName,
            idempKey: baseIdempKey ? `${baseIdempKey}:inv:${ord.id}` : null,
            ipAddress: req.ip
          });

          const invDue = new Decimal(inv.due_amount);
          if (invDue.lte(new Decimal('0.009'))) continue;

          const alloc = Decimal.min(remainingBudget, invDue).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          if (alloc.lte(new Decimal('0.009'))) continue;

          const isPartialOnOrder = invDue.minus(alloc).gt(new Decimal('0.01'));
          const paymentResult = await applyInvoicePayment(client, {
            tenantId,
            invoiceId: inv.id,
            userId: req.auth!.userId,
            username: req.auth!.username,
            payments: [
              {
                paymentMethod: req.body.paymentMethod,
                amount: alloc.toFixed(2),
                referenceNumber: req.body.referenceNumber ?? null,
                notes: req.body.notes?.trim() || 'Hold order payment settlement'
              }
            ],
            baseIdempKey: baseIdempKey ? `${baseIdempKey}:ord:${i}` : null,
            holdRemaining: isPartialOnOrder,
            holdNote: isPartialOnOrder ? 'Remaining balance on hold' : null,
            ipAddress: req.ip,
            auditSummarySuffix: `Customer Hold Order Settlement (${customer.name})`
          });

          remainingBudget = remainingBudget.minus(alloc);
          settledTotal = settledTotal.plus(alloc);
          settledOrders.push({
            orderId: ord.id,
            orderNumber: ord.order_number,
            invoiceNumber: inv.invoice_number,
            amountPaid: alloc.toFixed(2),
            status: paymentResult.nextStatus
          });
        }

        const remainingDueAfter = Decimal.max(new Decimal(0), totalTargetDue.minus(settledTotal));
        const summaryResult = {
          customerId: customer.id,
          customerName: customer.name,
          settledTotal: settledTotal.toFixed(2),
          settledCount: settledOrders.length,
          fullySettledCount: settledOrders.filter((s) => s.status === 'paid').length,
          remainingTargetDue: remainingDueAfter.toFixed(2),
          settledOrders
        };

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'CUSTOMER_HOLDS_SETTLED',
          entityType: 'customer',
          entityId: customer.id,
          summary: `Settled ₹${settledTotal.toFixed(2)} (${req.body.paymentMethod.toUpperCase()}) across ${settledOrders.length} hold order(s) for ${customer.name}`,
          metadata: {
            idempotencyKey: baseIdempKey,
            from: req.body.from ?? null,
            to: req.body.to ?? null,
            paymentMethod: req.body.paymentMethod,
            referenceNumber: req.body.referenceNumber ?? null,
            summaryResult
          },
          ipAddress: req.ip
        });

        return summaryResult;
      });

      res.status(200).json({ success: true, data: result });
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
