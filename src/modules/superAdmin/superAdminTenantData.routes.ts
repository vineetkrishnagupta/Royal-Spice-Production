import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { PoolClient } from 'pg';
import type { Request, Router as _Router } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { loadAppConfig } from '../../config/config.js';
import { withSuperAdminContext } from '../../db/pool.js';
import { validateBody } from '../../middleware/validate.js';
import { fetchHydratedOrder } from '../orders/orders.routes.js';
import { writeAuditLog } from '../../utils/audit.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import { parsePagination } from '../../utils/pagination.js';

export const superAdminTenantDataRouter = Router({ mergeParams: true });
const cfg = loadAppConfig();

const UUID_SCHEMA = z.string().uuid();

function requireUuid(value: unknown, label: string): string {
  const parsed = UUID_SCHEMA.safeParse(value);
  if (!parsed.success) {
    throw new BadRequestError(`Invalid ${label}`);
  }
  return parsed.data;
}

function getTenantId(req: Request): string {
  return requireUuid((req.params as Record<string, unknown>).id, 'tenant ID');
}

async function assertTenantExists(client: PoolClient, tenantId: string) {
  const res = await client.query<{
    id: string;
    name: string;
    display_name: string;
    owner_user_id: string | null;
    archived_at: string | null;
  }>(
    `SELECT id, name, display_name, owner_user_id, archived_at
     FROM tenants
     WHERE id = $1`,
    [tenantId]
  );
  const tenant = res.rows[0];
  if (!tenant) throw new NotFoundError('Tenant not found');
  return tenant;
}

superAdminTenantDataRouter.get('/orders', async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 25);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const orderType = typeof req.query.orderType === 'string' ? req.query.orderType.trim() : '';

    const data = await withSuperAdminContext(async (client) => {
      await assertTenantExists(client, tenantId);

      const params: unknown[] = [tenantId];
      let where = `o.tenant_id = $1`;

      if (status === 'open') {
        where += ` AND o.status NOT IN ('paid', 'cancelled')`;
      } else if (status === 'held' || status === 'hold') {
        where += ` AND o.is_payment_held = TRUE AND o.status IN ('billed', 'partially_paid') AND o.due_amount > 0`;
      } else if (status === 'refunded') {
        where += ` AND EXISTS (SELECT 1 FROM refunds rf JOIN invoices inv_r ON inv_r.id = rf.invoice_id WHERE inv_r.order_id = o.id AND inv_r.tenant_id = o.tenant_id)`;
      } else if (status) {
        params.push(status);
        where += ` AND o.status = $${params.length}`;
      }

      if (orderType) {
        params.push(orderType);
        where += ` AND o.order_type = $${params.length}`;
      }

      if (search) {
        params.push(`%${search}%`);
        where += ` AND (o.order_number ILIKE $${params.length} OR COALESCE(o.customer_name, '') ILIKE $${params.length} OR COALESCE(o.customer_phone, '') ILIKE $${params.length} OR COALESCE(dt.table_number, '') ILIKE $${params.length})`;
      }

      const cntRes = await client.query<{
        cnt: string;
        open_cnt: string;
        paid_cnt: string;
        cancelled_cnt: string;
        held_cnt: string;
        total_sales: string;
        total_paid: string;
        total_due: string;
      }>(
        `SELECT
           COUNT(*)::text AS cnt,
           COUNT(*) FILTER (WHERE o.status NOT IN ('paid', 'cancelled'))::text AS open_cnt,
           COUNT(*) FILTER (WHERE o.status = 'paid')::text AS paid_cnt,
           COUNT(*) FILTER (WHERE o.status = 'cancelled')::text AS cancelled_cnt,
           COUNT(*) FILTER (WHERE o.is_payment_held = TRUE AND o.due_amount > 0 AND o.status IN ('billed', 'partially_paid'))::text AS held_cnt,
           COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.grand_total ELSE 0 END), 0)::text AS total_sales,
           COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.paid_amount ELSE 0 END), 0)::text AS total_paid,
           COALESCE(SUM(CASE WHEN o.status NOT IN ('paid', 'cancelled') THEN o.due_amount ELSE 0 END), 0)::text AS total_due
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE ${where}`,
        params
      );

      params.push(limit, offset);
      const rowsRes = await client.query(
        `SELECT o.id, o.order_number, o.order_type, o.status, o.table_id,
                dt.table_number, dt.floor_section, b.name AS branch_name,
                o.customer_id, o.customer_name, o.customer_phone, o.customer_gstin,
                o.subtotal, o.discount_amount, o.tax_amount, o.grand_total,
                o.paid_amount, o.due_amount, o.is_payment_held, o.payment_hold_note,
                o.created_at, o.billed_at, o.closed_at,
                u.full_name AS created_by_name,
                (SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.prep_status <> 'cancelled') AS item_count,
                (SELECT inv.invoice_number FROM invoices inv WHERE inv.order_id = o.id AND inv.status <> 'void' ORDER BY inv.created_at DESC LIMIT 1) AS invoice_number,
                (SELECT COALESCE(SUM(rf.amount), 0)::numeric(12,2)::text
                   FROM refunds rf
                   JOIN invoices inv_r ON inv_r.id = rf.invoice_id
                  WHERE inv_r.order_id = o.id AND inv_r.tenant_id = o.tenant_id) AS refunded_total
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         JOIN branches b ON b.id = o.branch_id
         LEFT JOIN app_users u ON u.id = o.created_by_user_id
         WHERE ${where}
         ORDER BY o.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      const s = cntRes.rows[0];
      return {
        items: rowsRes.rows,
        total: Number(s?.cnt || 0),
        page,
        limit,
        summary: {
          totalOrders: Number(s?.cnt || 0),
          openOrders: Number(s?.open_cnt || 0),
          paidOrders: Number(s?.paid_cnt || 0),
          cancelledOrders: Number(s?.cancelled_cnt || 0),
          heldOrders: Number(s?.held_cnt || 0),
          totalSales: Number(s?.total_sales || 0),
          totalPaid: Number(s?.total_paid || 0),
          totalDue: Number(s?.total_due || 0)
        }
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

superAdminTenantDataRouter.get('/orders/:orderId', async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const orderId = requireUuid((req.params as Record<string, unknown>).orderId, 'order ID');

    const order = await withSuperAdminContext(async (client) => {
      await assertTenantExists(client, tenantId);
      return fetchHydratedOrder(client, tenantId, orderId);
    });

    res.json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
});

superAdminTenantDataRouter.get('/staff', async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const data = await withSuperAdminContext(async (client) => {
      const tenant = await assertTenantExists(client, tenantId);

      const params: unknown[] = [tenantId, tenant.owner_user_id];
      let where = `u.tenant_id = $1 AND u.user_scope = 'tenant_user' AND u.archived_at IS NULL`;
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (u.username ILIKE $${params.length} OR u.full_name ILIKE $${params.length} OR COALESCE(u.mobile, '') ILIKE $${params.length} OR COALESCE(u.email, '') ILIKE $${params.length})`;
      }

      const usersRes = await client.query(
        `SELECT u.id, u.username, u.full_name, u.mobile, u.email, u.branch_id,
                u.is_active, u.must_change_password, u.failed_login_attempts,
                u.locked_until, u.last_login_at, u.created_at,
                (u.id = $2) AS is_owner,
                b.name AS branch_name,
                COALESCE(
                  json_agg(json_build_object('id', r.id, 'slug', r.slug, 'name', r.name))
                  FILTER (WHERE r.id IS NOT NULL), '[]'
                ) AS roles
         FROM app_users u
         LEFT JOIN branches b ON b.id = u.branch_id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         WHERE ${where}
         GROUP BY u.id, b.name
         ORDER BY (u.id = $2) DESC, u.created_at ASC`,
        params
      );

      const rolesRes = await client.query(
        `SELECT r.id, r.name, r.slug, r.description, r.is_system,
                r.max_discount_percent, r.max_discount_amount,
                COALESCE(array_agg(p.code ORDER BY p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
         FROM roles r
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
         WHERE r.tenant_id = $1
         GROUP BY r.id
         ORDER BY r.created_at ASC`,
        [tenantId]
      );

      const users = usersRes.rows;
      const now = Date.now();
      return {
        items: users,
        roles: rolesRes.rows,
        summary: {
          total: users.length,
          active: users.filter((u: any) => u.is_active).length,
          inactive: users.filter((u: any) => !u.is_active).length,
          locked: users.filter((u: any) => u.locked_until && new Date(u.locked_until).getTime() > now).length
        }
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

superAdminTenantDataRouter.patch(
  '/staff/:userId',
  validateBody(
    z.object({
      isActive: z.boolean().optional(),
      unlock: z.boolean().optional(),
      mustChangePassword: z.boolean().optional()
    })
  ),
  async (req, res, next) => {
    try {
      const tenantId = getTenantId(req);
      const userId = requireUuid((req.params as Record<string, unknown>).userId, 'user ID');
      const b = req.body;

      const updated = await withSuperAdminContext(async (client) => {
        const tenant = await assertTenantExists(client, tenantId);
        const uRes = await client.query<{ id: string; username: string }>(
          `SELECT id, username FROM app_users
           WHERE id = $1 AND tenant_id = $2 AND user_scope = 'tenant_user' AND archived_at IS NULL`,
          [userId, tenantId]
        );
        const user = uRes.rows[0];
        if (!user) throw new NotFoundError('Staff user not found');

        if (b.isActive === false && tenant.owner_user_id === userId) {
          throw new ConflictError('Cannot deactivate the primary restaurant owner account directly');
        }

        const updRes = await client.query(
          `UPDATE app_users
           SET is_active = COALESCE($1, is_active),
               must_change_password = COALESCE($2, must_change_password),
               failed_login_attempts = CASE WHEN $3 THEN 0 ELSE failed_login_attempts END,
               locked_until = CASE WHEN $3 THEN NULL ELSE locked_until END
           WHERE id = $4 AND tenant_id = $5
           RETURNING id, username, full_name, is_active, must_change_password, failed_login_attempts, locked_until`,
          [b.isActive ?? null, b.mustChangePassword ?? null, Boolean(b.unlock), userId, tenantId]
        );

        if (b.isActive === false) {
          await client.query(
            `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
            [userId]
          );
        }

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'super_admin',
          action: 'SUPER_ADMIN_STAFF_UPDATED',
          entityType: 'app_user',
          entityId: userId,
          summary: `Super Admin updated staff user "${user.username}" of "${tenant.display_name}"`,
          metadata: b,
          ipAddress: req.ip
        });

        return updRes.rows[0];
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

superAdminTenantDataRouter.post(
  '/staff/:userId/reset-password',
  validateBody(
    z.object({
      temporaryPassword: z.string().min(cfg.auth.minPasswordLength).max(128).optional()
    })
  ),
  async (req, res, next) => {
    try {
      const tenantId = getTenantId(req);
      const userId = requireUuid((req.params as Record<string, unknown>).userId, 'user ID');
      const tempPw = req.body.temporaryPassword || `Staff@${crypto.randomInt(100000, 999999)}`;
      const hash = await bcrypt.hash(tempPw, 12);

      const data = await withSuperAdminContext(async (client) => {
        const tenant = await assertTenantExists(client, tenantId);
        const uRes = await client.query<{ id: string; username: string; full_name: string }>(
          `SELECT id, username, full_name FROM app_users
           WHERE id = $1 AND tenant_id = $2 AND user_scope = 'tenant_user' AND archived_at IS NULL`,
          [userId, tenantId]
        );
        const user = uRes.rows[0];
        if (!user) throw new NotFoundError('Staff user not found');

        await client.query(
          `UPDATE app_users
           SET password_hash = $1, must_change_password = TRUE, failed_login_attempts = 0, locked_until = NULL
           WHERE id = $2 AND tenant_id = $3`,
          [hash, userId, tenantId]
        );
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
          [userId]
        );

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'super_admin',
          action: 'SUPER_ADMIN_STAFF_PASSWORD_RESET',
          entityType: 'app_user',
          entityId: userId,
          summary: `Super Admin reset password for staff "${user.username}" of "${tenant.display_name}"`,
          ipAddress: req.ip
        });

        return {
          username: user.username,
          fullName: user.full_name,
          temporaryPassword: tempPw
        };
      });

      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

superAdminTenantDataRouter.get('/customers', async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 50);
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';

    const data = await withSuperAdminContext(async (client) => {
      await assertTenantExists(client, tenantId);

      const params: unknown[] = [tenantId];
      let where = `c.tenant_id = $1 AND c.archived_at IS NULL`;
      if (status === 'active') where += ` AND c.is_active = TRUE`;
      if (status === 'inactive') where += ` AND c.is_active = FALSE`;
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (c.name ILIKE $${params.length} OR c.phone ILIKE $${params.length} OR COALESCE(c.email, '') ILIKE $${params.length} OR COALESCE(c.gstin, '') ILIKE $${params.length} OR COALESCE(c.tags, '') ILIKE $${params.length})`;
      }

      const cntRes = await client.query<{ cnt: string }>(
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
         ORDER BY COALESCE(stats.last_order_at, c.created_at) DESC, c.name ASC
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
        [tenantId]
      );

      const s = summaryRes.rows[0];
      return {
        items: listRes.rows,
        total: Number(cntRes.rows[0].cnt),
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
});

superAdminTenantDataRouter.get('/customers/:customerId', async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const customerId = requireUuid((req.params as Record<string, unknown>).customerId, 'customer ID');

    const data = await withSuperAdminContext(async (client) => {
      await assertTenantExists(client, tenantId);

      const cRes = await client.query(
        `SELECT * FROM customers WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
        [customerId, tenantId]
      );
      const customer = cRes.rows[0];
      if (!customer) throw new NotFoundError('Customer not found');

      const ordRes = await client.query(
        `SELECT o.id, o.order_number, o.order_type, o.status,
                o.grand_total, o.paid_amount, o.due_amount, o.created_at,
                dt.table_number
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE o.tenant_id = $1
           AND (o.customer_id = $2 OR (o.customer_id IS NULL AND $3 <> '' AND o.customer_phone = $3))
         ORDER BY o.created_at DESC
         LIMIT 50`,
        [tenantId, customer.id, customer.phone || '']
      );

      return { customer, orders: ordRes.rows };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

superAdminTenantDataRouter.get('/menu', async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const data = await withSuperAdminContext(async (client) => {
      await assertTenantExists(client, tenantId);

      const itemParams: unknown[] = [tenantId];
      let itemWhere = `mi.tenant_id = $1 AND mi.archived_at IS NULL`;
      if (search) {
        itemParams.push(`%${search}%`);
        itemWhere += ` AND (mi.name ILIKE $${itemParams.length} OR COALESCE(mi.sku, '') ILIKE $${itemParams.length} OR COALESCE(c.name, '') ILIKE $${itemParams.length} OR mi.kitchen_station ILIKE $${itemParams.length})`;
      }

      const catsRes = await client.query(
        `SELECT c.id, c.name, c.description, c.sort_order, c.is_active,
                COUNT(mi.id) FILTER (WHERE mi.archived_at IS NULL)::int AS item_count
         FROM categories c
         LEFT JOIN menu_items mi ON mi.category_id = c.id AND mi.tenant_id = c.tenant_id
         WHERE c.tenant_id = $1 AND c.archived_at IS NULL
         GROUP BY c.id
         ORDER BY c.sort_order ASC, c.name ASC`,
        [tenantId]
      );
      const itemsRes = await client.query(
        `SELECT mi.id, mi.category_id, c.name AS category_name, mi.name, mi.description, mi.sku,
                mi.base_price, mi.tax_inclusive, mi.food_type, mi.kitchen_station,
                mi.is_available, mi.is_active, mi.image_url, mi.sort_order,
                tr.name AS tax_rate_name, tr.rate_percent AS tax_rate_percent,
                COALESCE(
                  (
                    SELECT json_agg(
                      json_build_object(
                        'id', iv.id,
                        'name', iv.name,
                        'price', iv.price,
                        'is_available', iv.is_available
                      ) ORDER BY iv.sort_order ASC, iv.name ASC
                    )
                    FROM item_variants iv
                    WHERE iv.menu_item_id = mi.id AND iv.archived_at IS NULL
                  ),
                  '[]'
                ) AS variants
         FROM menu_items mi
         LEFT JOIN categories c ON c.id = mi.category_id
         LEFT JOIN tax_rates tr ON tr.id = mi.tax_rate_id
         WHERE ${itemWhere}
         ORDER BY c.sort_order ASC, mi.sort_order ASC, mi.name ASC`,
        itemParams
      );
      const modsRes = await client.query(
        `SELECT m.id, m.name, m.selection_type, m.is_required, m.is_active,
                COUNT(mo.id)::int AS option_count
         FROM modifiers m
         LEFT JOIN modifier_options mo ON mo.modifier_id = m.id
         WHERE m.tenant_id = $1 AND m.archived_at IS NULL
         GROUP BY m.id
         ORDER BY m.name ASC`,
        [tenantId]
      );

      const items = itemsRes.rows;
      return {
        categories: catsRes.rows,
        items,
        modifiers: modsRes.rows,
        summary: {
          categories: catsRes.rows.length,
          items: items.length,
          availableItems: items.filter((i: any) => i.is_available && i.is_active).length,
          modifiers: modsRes.rows.length
        }
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

superAdminTenantDataRouter.get('/operations', async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);

    const data = await withSuperAdminContext(async (client) => {
      await assertTenantExists(client, tenantId);

      const tablesRes = await client.query(
        `SELECT dt.*, b.name AS branch_name,
                ao.order_number AS active_order_number,
                ao.grand_total AS active_order_total,
                ao.status AS active_order_status
         FROM dining_tables dt
         JOIN branches b ON b.id = dt.branch_id
         LEFT JOIN orders ao ON ao.id = dt.active_order_id
         WHERE dt.tenant_id = $1 AND dt.archived_at IS NULL
         ORDER BY dt.floor_section ASC, dt.sort_order ASC, dt.table_number ASC`,
        [tenantId]
      );
      const printersRes = await client.query(
        `SELECT p.*, b.name AS branch_name
         FROM printers p
         JOIN branches b ON b.id = p.branch_id
         WHERE p.tenant_id = $1
         ORDER BY p.printer_type ASC, p.name ASC`,
        [tenantId]
      );
      const taxesRes = await client.query(
        `SELECT * FROM tax_rates WHERE tenant_id = $1 ORDER BY rate_percent ASC`,
        [tenantId]
      );
      const settingsRes = await client.query(
        `SELECT * FROM restaurant_settings WHERE tenant_id = $1`,
        [tenantId]
      );

      return {
        tables: tablesRes.rows,
        printers: printersRes.rows,
        taxRates: taxesRes.rows,
        settings: settingsRes.rows[0] || null
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
