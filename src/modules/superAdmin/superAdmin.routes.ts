import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { loadAppConfig } from '../../config/config.js';
import { withAuthBypassContext, withSuperAdminContext } from '../../db/pool.js';
import { authenticate, requireSuperAdmin } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { hashToken } from '../auth/auth.tokens.js';
import { provisionTenantDefaults } from '../tenants/provisioning.service.js';
import { writeAuditLog } from '../../utils/audit.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import {
  indianMobileSchema,
  optionalEmailSchema,
  optionalIndianMobileSchema,
  optionalIndianPhoneSchema,
  optionalPinCodeSchema
} from '../../utils/validators.js';
import { parsePagination } from '../../utils/pagination.js';
import { triggerWebsiteRevalidation } from '../website/website.storage.js';
import { superAdminTenantDataRouter } from './superAdminTenantData.routes.js';

export const superAdminRouter = Router();
superAdminRouter.use(authenticate, requireSuperAdmin);
superAdminRouter.use('/tenants/:id', superAdminTenantDataRouter);

const cfg = loadAppConfig();

superAdminRouter.get('/dashboard', async (_req, res, next) => {
  try {
    const data = await withSuperAdminContext(async (client) => {
      const overviewRes = await client.query<{
        t_total: string;
        t_active: string;
        t_suspended: string;
        t_inactive: string;
        t_archived: string;
        t_onboarded: string;
        t_pending_onboarding: string;
        t_new_7d: string;
        t_new_30d: string;
        s_trial: string;
        s_active: string;
        s_grace: string;
        s_expired: string;
        s_suspended: string;
        s_cancelled: string;
        s_expiring_7d: string;
        active_branches: number;
        active_users: number;
        locked_users: number;
        active_logins_24h: number;
        pending_reset_tokens: number;
        rev_total: string;
        rev_count: string;
        rev_month: string;
        rev_month_count: string;
        rev_pending: string;
        rev_pending_count: string;
        rev_refunded: string;
        rev_failed_count: string;
      }>(
        `WITH tenant_agg AS (
          SELECT
            COUNT(*) FILTER (WHERE archived_at IS NULL)::text AS t_total,
            COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'active')::text AS t_active,
            COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'suspended')::text AS t_suspended,
            COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'inactive')::text AS t_inactive,
            COUNT(*) FILTER (WHERE archived_at IS NOT NULL)::text AS t_archived,
            COUNT(*) FILTER (WHERE archived_at IS NULL AND onboarding_completed = TRUE)::text AS t_onboarded,
            COUNT(*) FILTER (WHERE archived_at IS NULL AND onboarding_completed = FALSE)::text AS t_pending_onboarding,
            COUNT(*) FILTER (WHERE archived_at IS NULL AND created_at >= NOW() - INTERVAL '7 days')::text AS t_new_7d,
            COUNT(*) FILTER (WHERE archived_at IS NULL AND created_at >= NOW() - INTERVAL '30 days')::text AS t_new_30d
          FROM tenants
        ),
        latest_sub AS (
          SELECT DISTINCT ON (ts.tenant_id) ts.tenant_id, ts.status, ts.expires_at
          FROM tenant_subscriptions ts
          JOIN tenants t ON t.id = ts.tenant_id
          WHERE t.archived_at IS NULL
          ORDER BY ts.tenant_id, ts.created_at DESC
        ),
        sub_agg AS (
          SELECT
            COUNT(*) FILTER (WHERE status = 'trial')::text AS s_trial,
            COUNT(*) FILTER (WHERE status = 'active')::text AS s_active,
            COUNT(*) FILTER (WHERE status = 'grace_period')::text AS s_grace,
            COUNT(*) FILTER (WHERE status = 'expired')::text AS s_expired,
            COUNT(*) FILTER (WHERE status = 'suspended')::text AS s_suspended,
            COUNT(*) FILTER (WHERE status = 'cancelled')::text AS s_cancelled,
            COUNT(*) FILTER (
              WHERE status IN ('trial', 'active')
                AND expires_at > NOW()
                AND expires_at <= NOW() + INTERVAL '7 days'
            )::text AS s_expiring_7d
          FROM latest_sub
        ),
        rev_agg AS (
          SELECT
            COALESCE(SUM(CASE WHEN status = 'paid' THEN amount_inr ELSE 0 END), 0)::text AS rev_total,
            COUNT(*) FILTER (WHERE status = 'paid')::text AS rev_count,
            COALESCE(SUM(CASE WHEN status = 'paid' AND (paid_at AT TIME ZONE 'Asia/Kolkata') >= date_trunc('month', NOW() AT TIME ZONE 'Asia/Kolkata') THEN amount_inr ELSE 0 END), 0)::text AS rev_month,
            COUNT(*) FILTER (WHERE status = 'paid' AND (paid_at AT TIME ZONE 'Asia/Kolkata') >= date_trunc('month', NOW() AT TIME ZONE 'Asia/Kolkata'))::text AS rev_month_count,
            COALESCE(SUM(CASE WHEN status = 'pending' THEN amount_inr ELSE 0 END), 0)::text AS rev_pending,
            COUNT(*) FILTER (WHERE status = 'pending')::text AS rev_pending_count,
            COALESCE(SUM(CASE WHEN status = 'refunded' THEN amount_inr ELSE 0 END), 0)::text AS rev_refunded,
            COUNT(*) FILTER (WHERE status = 'failed')::text AS rev_failed_count
          FROM subscription_payments
        )
        SELECT
          ta.*,
          sa.*,
          ra.*,
          (SELECT COUNT(*)::int FROM branches b JOIN tenants t ON t.id = b.tenant_id WHERE t.archived_at IS NULL AND b.archived_at IS NULL) AS active_branches,
          (SELECT COUNT(*)::int FROM app_users u JOIN tenants t ON t.id = u.tenant_id WHERE t.archived_at IS NULL AND u.user_scope = 'tenant_user' AND u.is_active = TRUE AND u.archived_at IS NULL) AS active_users,
          (SELECT COUNT(*)::int FROM app_users u JOIN tenants t ON t.id = u.tenant_id WHERE t.archived_at IS NULL AND u.user_scope = 'tenant_user' AND u.archived_at IS NULL AND u.locked_until IS NOT NULL AND u.locked_until > NOW()) AS locked_users,
          (SELECT COUNT(*)::int FROM app_users u JOIN tenants t ON t.id = u.tenant_id WHERE t.archived_at IS NULL AND u.user_scope = 'tenant_user' AND u.last_login_at >= NOW() - INTERVAL '24 hours') AS active_logins_24h,
          (SELECT COUNT(*)::int FROM password_reset_tokens prt JOIN tenants t ON t.id = prt.tenant_id WHERE t.archived_at IS NULL AND prt.used_at IS NULL AND prt.expires_at > NOW()) AS pending_reset_tokens
        FROM tenant_agg ta
        CROSS JOIN sub_agg sa
        CROSS JOIN rev_agg ra`
      );
      const ov = overviewRes.rows[0];

      const revByMethodRes = await client.query<{ payment_method: string; total_inr: string; count: number }>(
        `SELECT payment_method,
                COALESCE(SUM(amount_inr), 0)::text AS total_inr,
                COUNT(*)::int AS count
         FROM subscription_payments
         WHERE status = 'paid'
         GROUP BY payment_method
         ORDER BY SUM(amount_inr) DESC`
      );

      const monthlyRevRes = await client.query<{ month_key: string; label: string; revenue_inr: string; payment_count: number }>(
        `SELECT to_char(date_trunc('month', paid_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM') AS month_key,
                to_char(date_trunc('month', paid_at AT TIME ZONE 'Asia/Kolkata'), 'Mon YYYY') AS label,
                COALESCE(SUM(amount_inr), 0)::text AS revenue_inr,
                COUNT(*)::int AS payment_count
         FROM subscription_payments
         WHERE status = 'paid'
           AND (paid_at AT TIME ZONE 'Asia/Kolkata') >= date_trunc('month', (NOW() AT TIME ZONE 'Asia/Kolkata') - INTERVAL '5 months')
         GROUP BY 1, 2
         ORDER BY 1 ASC`
      );

      const planDistRes = await client.query(
        `WITH latest_sub AS (
          SELECT DISTINCT ON (ts.tenant_id) ts.tenant_id, ts.plan_id, ts.status
          FROM tenant_subscriptions ts
          JOIN tenants t ON t.id = ts.tenant_id
          WHERE t.archived_at IS NULL
          ORDER BY ts.tenant_id, ts.created_at DESC
        ),
        plan_rev AS (
          SELECT plan_id, COALESCE(SUM(amount_inr), 0) AS revenue_inr
          FROM subscription_payments
          WHERE status = 'paid'
          GROUP BY plan_id
        )
        SELECT sp.id, sp.name, sp.code, sp.price_inr, sp.billing_cycle,
               COUNT(ls.tenant_id)::int AS tenant_count,
               COUNT(*) FILTER (WHERE ls.status = 'active')::int AS active_count,
               COUNT(*) FILTER (WHERE ls.status = 'trial')::int AS trial_count,
               COUNT(*) FILTER (WHERE ls.status IN ('grace_period', 'expired'))::int AS at_risk_count,
               COALESCE(pr.revenue_inr, 0)::text AS revenue_inr
        FROM subscription_plans sp
        LEFT JOIN latest_sub ls ON ls.plan_id = sp.id
        LEFT JOIN plan_rev pr ON pr.plan_id = sp.id
        GROUP BY sp.id, pr.revenue_inr
        ORDER BY sp.sort_order ASC`
      );

      const businessTypeRes = await client.query<{ business_type: string; count: number; active_count: number }>(
        `SELECT business_type,
                COUNT(*)::int AS count,
                COUNT(*) FILTER (WHERE status = 'active')::int AS active_count
         FROM tenants
         WHERE archived_at IS NULL
         GROUP BY business_type
         ORDER BY count DESC`
      );

      const topCitiesRes = await client.query<{ city: string; state: string | null; count: number }>(
        `SELECT COALESCE(NULLIF(TRIM(rs.city), ''), 'Unspecified') AS city,
                NULLIF(TRIM(rs.state), '') AS state,
                COUNT(*)::int AS count
         FROM tenants t
         LEFT JOIN restaurant_settings rs ON rs.tenant_id = t.id
         WHERE t.archived_at IS NULL
         GROUP BY 1, 2
         ORDER BY count DESC
         LIMIT 8`
      );

      const dailySignupsRes = await client.query<{ day_key: string; signups: number }>(
        `SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS day_key,
                COUNT(*)::int AS signups
         FROM tenants
         WHERE archived_at IS NULL
           AND (created_at AT TIME ZONE 'Asia/Kolkata') >= date_trunc('day', (NOW() AT TIME ZONE 'Asia/Kolkata') - INTERVAL '13 days')
         GROUP BY 1
         ORDER BY 1 ASC`
      );

      const expiringTenantsRes = await client.query(
        `WITH latest_sub AS (
          SELECT DISTINCT ON (tenant_id) tenant_id, plan_id, status, expires_at, grace_ends_at
          FROM tenant_subscriptions
          ORDER BY tenant_id, created_at DESC
        )
        SELECT t.id, t.display_name, t.slug, t.status AS tenant_status,
               sp.name AS plan_name, ls.status AS subscription_status, ls.expires_at, ls.grace_ends_at,
               u.full_name AS owner_name, u.mobile AS owner_mobile,
               rs.city, rs.state
        FROM tenants t
        JOIN latest_sub ls ON ls.tenant_id = t.id
        JOIN subscription_plans sp ON sp.id = ls.plan_id
        LEFT JOIN app_users u ON u.id = t.owner_user_id
        LEFT JOIN restaurant_settings rs ON rs.tenant_id = t.id
        WHERE t.archived_at IS NULL
          AND (ls.status IN ('grace_period', 'expired') OR ls.expires_at <= NOW() + INTERVAL '14 days')
        ORDER BY ls.expires_at ASC
        LIMIT 8`
      );

      const recentTenantsRes = await client.query(
        `WITH latest_sub AS (
          SELECT DISTINCT ON (tenant_id) tenant_id, plan_id, status
          FROM tenant_subscriptions
          ORDER BY tenant_id, created_at DESC
        )
        SELECT t.id, t.display_name, t.slug, t.business_type, t.status, t.onboarding_completed, t.created_at,
               rs.city, rs.state,
               sp.name AS plan_name, ls.status AS subscription_status,
               (SELECT COUNT(*)::int FROM app_users u WHERE u.tenant_id = t.id AND u.archived_at IS NULL) AS user_count,
               (SELECT COUNT(*)::int FROM branches b WHERE b.tenant_id = t.id AND b.archived_at IS NULL) AS branch_count
        FROM tenants t
        LEFT JOIN restaurant_settings rs ON rs.tenant_id = t.id
        LEFT JOIN latest_sub ls ON ls.tenant_id = t.id
        LEFT JOIN subscription_plans sp ON sp.id = ls.plan_id
        WHERE t.archived_at IS NULL
        ORDER BY t.created_at DESC
        LIMIT 8`
      );

      const recentPaymentsRes = await client.query(
        `SELECT p.id, p.tenant_id, p.amount_inr, p.payment_method, p.reference_number, p.status, p.paid_at,
                t.display_name AS tenant_name, t.slug AS tenant_slug,
                sp.name AS plan_name
         FROM subscription_payments p
         JOIN tenants t ON t.id = p.tenant_id
         JOIN subscription_plans sp ON sp.id = p.plan_id
         ORDER BY p.paid_at DESC
         LIMIT 8`
      );

      const recentAuditRes = await client.query(
        `SELECT al.id, al.tenant_id, al.actor_username, al.actor_scope, al.action, al.summary, al.created_at,
                t.display_name AS tenant_name
         FROM audit_logs al
         LEFT JOIN tenants t ON t.id = al.tenant_id
         ORDER BY al.created_at DESC
         LIMIT 10`
      );

      return {
        tenants: {
          total: Number(ov.t_total),
          active: Number(ov.t_active),
          suspended: Number(ov.t_suspended),
          inactive: Number(ov.t_inactive),
          archived: Number(ov.t_archived),
          onboardingCompleted: Number(ov.t_onboarded),
          onboardingPending: Number(ov.t_pending_onboarding),
          newLast7d: Number(ov.t_new_7d),
          newLast30d: Number(ov.t_new_30d)
        },
        subscriptions: {
          trial: Number(ov.s_trial),
          active: Number(ov.s_active),
          gracePeriod: Number(ov.s_grace),
          expired: Number(ov.s_expired),
          suspended: Number(ov.s_suspended),
          cancelled: Number(ov.s_cancelled),
          expiringSoon7d: Number(ov.s_expiring_7d)
        },
        infrastructure: {
          activeBranches: Number(ov.active_branches || 0),
          activeUsers: Number(ov.active_users || 0),
          lockedUsers: Number(ov.locked_users || 0),
          activeLogins24h: Number(ov.active_logins_24h || 0),
          pendingResetTokens: Number(ov.pending_reset_tokens || 0)
        },
        revenue: {
          totalSubscriptionRevenueInr: Number(ov.rev_total),
          subscriptionPaymentsCount: Number(ov.rev_count),
          paidThisMonthInr: Number(ov.rev_month),
          paidThisMonthCount: Number(ov.rev_month_count),
          pendingInr: Number(ov.rev_pending),
          pendingCount: Number(ov.rev_pending_count),
          refundedInr: Number(ov.rev_refunded),
          failedCount: Number(ov.rev_failed_count),
          byMethod: revByMethodRes.rows.map((r) => ({
            payment_method: r.payment_method,
            total_inr: Number(r.total_inr),
            count: r.count
          })),
          monthlyRevenueTrend: monthlyRevRes.rows.map((r) => ({
            monthKey: r.month_key,
            label: r.label,
            revenueInr: Number(r.revenue_inr),
            paymentCount: r.payment_count
          }))
        },
        planDistribution: planDistRes.rows.map((p: any) => ({
          ...p,
          price_inr: Number(p.price_inr),
          revenue_inr: Number(p.revenue_inr)
        })),
        businessTypes: businessTypeRes.rows,
        topCities: topCitiesRes.rows,
        dailySignups: dailySignupsRes.rows,
        expiringTenants: expiringTenantsRes.rows,
        recentTenants: recentTenantsRes.rows,
        recentPayments: recentPaymentsRes.rows.map((p: any) => ({
          ...p,
          amount_inr: Number(p.amount_inr)
        })),
        recentAuditLogs: recentAuditRes.rows
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.get('/tenants', async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>);
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;

    const data = await withSuperAdminContext(async (client) => {
      const params: unknown[] = [];
      let where = status === 'archived' ? `t.archived_at IS NOT NULL` : `t.archived_at IS NULL`;
      if (status && status !== 'archived') {
        params.push(status);
        where += ` AND t.status = $${params.length}`;
      }
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (t.name ILIKE $${params.length} OR t.display_name ILIKE $${params.length} OR t.slug ILIKE $${params.length} OR u.full_name ILIKE $${params.length} OR u.mobile ILIKE $${params.length})`;
      }

      const cntRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM tenants t
         LEFT JOIN app_users u ON u.id = t.owner_user_id
         WHERE ${where}`,
        params
      );

      params.push(limit, offset);
      const rowsRes = await client.query(
        `SELECT t.id, t.name, t.display_name, t.slug, t.business_type, t.status,
                t.suspension_reason, t.onboarding_completed, t.archived_at, t.created_at,
                rs.city, rs.state, rs.address, rs.pin_code,
                rs.phone AS restaurant_phone, rs.email AS restaurant_email,
                u.username AS owner_username, u.full_name AS owner_name, u.mobile AS owner_mobile,
                u.email AS owner_email, u.locked_until AS owner_locked_until,
                ls.status AS subscription_status, ls.expires_at AS subscription_expires_at,
                sp.name AS plan_name, sp.code AS plan_code, sp.id AS plan_id,
                (SELECT COUNT(*)::int FROM app_users au WHERE au.tenant_id = t.id AND au.archived_at IS NULL) AS user_count,
                (SELECT COUNT(*)::int FROM branches br WHERE br.tenant_id = t.id AND br.archived_at IS NULL) AS branch_count
         FROM tenants t
         LEFT JOIN restaurant_settings rs ON rs.tenant_id = t.id
         LEFT JOIN app_users u ON u.id = t.owner_user_id
         LEFT JOIN LATERAL (
           SELECT * FROM tenant_subscriptions ts
           WHERE ts.tenant_id = t.id
           ORDER BY ts.created_at DESC
           LIMIT 1
         ) ls ON TRUE
         LEFT JOIN subscription_plans sp ON sp.id = ls.plan_id
         WHERE ${where}
         ORDER BY t.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return {
        items: rowsRes.rows,
        total: Number(cntRes.rows[0].cnt),
        page,
        limit
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.get('/tenants/:id', async (req, res, next) => {
  try {
    const detail = await withSuperAdminContext(async (client) => {
      const tenantRes = await client.query(
        `SELECT t.*,
                rs.address, rs.city, rs.state, rs.pin_code, rs.phone AS restaurant_phone,
                rs.email AS restaurant_email, rs.gstin, rs.fssai_number, rs.currency, rs.timezone,
                u.id AS owner_id, u.username AS owner_username, u.full_name AS owner_name,
                u.mobile AS owner_mobile, u.email AS owner_email, u.is_active AS owner_is_active,
                u.last_login_at AS owner_last_login_at, u.failed_login_attempts AS owner_failed_attempts,
                u.locked_until AS owner_locked_until
         FROM tenants t
         LEFT JOIN restaurant_settings rs ON rs.tenant_id = t.id
         LEFT JOIN app_users u ON u.id = t.owner_user_id
         WHERE t.id = $1`,
        [req.params.id]
      );
      const tenant = tenantRes.rows[0];
      if (!tenant) throw new NotFoundError('Tenant not found');

      const [branchesRes, usageRes, subsRes, paymentsRes, logsRes] = await Promise.all([
        client.query(
          `SELECT id, name, code, address, city, state, pin_code, phone, email, is_default, is_active, created_at
           FROM branches
           WHERE tenant_id = $1 AND archived_at IS NULL
           ORDER BY is_default DESC, name ASC`,
          [req.params.id]
        ),
        client.query<{
          users: number;
          branches: number;
          tables: number;
          monthly_orders: number;
          total_orders: number;
          customers: number;
          menu_items: number;
          categories: number;
          printers: number;
          paid_sales_inr: string;
          due_balance_inr: string;
        }>(
          `SELECT
            (SELECT COUNT(*)::int FROM app_users WHERE tenant_id = $1 AND is_active = TRUE AND archived_at IS NULL) AS users,
            (SELECT COUNT(*)::int FROM branches WHERE tenant_id = $1 AND archived_at IS NULL) AS branches,
            (SELECT COUNT(*)::int FROM dining_tables WHERE tenant_id = $1 AND archived_at IS NULL) AS tables,
            (SELECT COUNT(*)::int FROM orders WHERE tenant_id = $1 AND created_at >= date_trunc('month', NOW())) AS monthly_orders,
            (SELECT COUNT(*)::int FROM orders WHERE tenant_id = $1) AS total_orders,
            (SELECT COUNT(*)::int FROM customers WHERE tenant_id = $1 AND archived_at IS NULL) AS customers,
            (SELECT COUNT(*)::int FROM menu_items WHERE tenant_id = $1 AND archived_at IS NULL) AS menu_items,
            (SELECT COUNT(*)::int FROM categories WHERE tenant_id = $1 AND archived_at IS NULL) AS categories,
            (SELECT COUNT(*)::int FROM printers WHERE tenant_id = $1 AND is_active = TRUE) AS printers,
            (SELECT COALESCE(SUM(paid_amount), 0)::text FROM orders WHERE tenant_id = $1 AND status <> 'cancelled') AS paid_sales_inr,
            (SELECT COALESCE(SUM(due_amount), 0)::text FROM orders WHERE tenant_id = $1 AND status NOT IN ('paid', 'cancelled')) AS due_balance_inr`,
          [req.params.id]
        ),
        client.query(
          `SELECT ts.*, sp.name AS plan_name, sp.code AS plan_code, sp.price_inr, sp.billing_cycle,
                  sp.user_limit, sp.branch_limit, sp.table_limit, sp.monthly_order_limit
           FROM tenant_subscriptions ts
           JOIN subscription_plans sp ON sp.id = ts.plan_id
           WHERE ts.tenant_id = $1
           ORDER BY ts.created_at DESC`,
          [req.params.id]
        ),
        client.query(
          `SELECT sp.*, p.name AS plan_name, p.code AS plan_code
           FROM subscription_payments sp
           JOIN subscription_plans p ON p.id = sp.plan_id
           WHERE sp.tenant_id = $1
           ORDER BY sp.paid_at DESC`,
          [req.params.id]
        ),
        client.query(
          `SELECT id, actor_username, actor_scope, action, entity_type, summary, created_at
           FROM audit_logs
           WHERE tenant_id = $1
           ORDER BY created_at DESC
           LIMIT 25`,
          [req.params.id]
        )
      ]);

      return {
        tenant,
        branches: branchesRes.rows,
        usage: {
          ...usageRes.rows[0],
          paid_sales_inr: Number(usageRes.rows[0]?.paid_sales_inr || 0),
          due_balance_inr: Number(usageRes.rows[0]?.due_balance_inr || 0)
        },
        currentSubscription: subsRes.rows[0] || null,
        subscriptions: subsRes.rows,
        payments: paymentsRes.rows,
        recentAuditLogs: logsRes.rows
      };
    });

    res.json({ success: true, data: detail });
  } catch (err) {
    next(err);
  }
});

const CreateTenantSchema = z.object({
  restaurantName: z.string().trim().min(2).max(150),
  restaurantCode: z.string().trim().regex(/^[a-z0-9-]+$/i).min(3).max(40),
  businessType: z.string().trim().max(50).optional().default('restaurant'),
  ownerName: z.string().trim().min(2).max(150),
  ownerUsername: z.string().trim().regex(/^[a-zA-Z0-9._-]+$/).min(3).max(60),
  ownerPassword: z.string().min(cfg.auth.minPasswordLength).max(128),
  mobile: indianMobileSchema,
  email: optionalEmailSchema,
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  planCode: z.string().trim().optional()
});

superAdminRouter.post('/tenants', validateBody(CreateTenantSchema), async (req, res, next) => {
  try {
    const b = req.body;
    const slug = b.restaurantCode.toLowerCase();
    const ownerUsername = b.ownerUsername.toLowerCase();
    const passwordHash = await bcrypt.hash(b.ownerPassword, 12);

    const created = await withAuthBypassContext(async (client) => {
      const exists = await client.query(`SELECT id FROM tenants WHERE slug = $1`, [slug]);
      if (exists.rowCount && exists.rowCount > 0) {
        throw new ConflictError(`Restaurant code "${slug}" already exists`);
      }

      const tRes = await client.query<{ id: string }>(
        `INSERT INTO tenants (name, display_name, slug, business_type, status, onboarding_completed, onboarding_step)
         VALUES ($1, $1, $2, $3, 'active', FALSE, 1) RETURNING id`,
        [b.restaurantName, slug, b.businessType]
      );
      const tenantId = tRes.rows[0].id;

      const uRes = await client.query<{ id: string }>(
        `INSERT INTO app_users (tenant_id, user_scope, username, full_name, mobile, email, password_hash, is_active)
         VALUES ($1, 'tenant_user', $2, $3, $4, $5, $6, TRUE) RETURNING id`,
        [tenantId, ownerUsername, b.ownerName, b.mobile, b.email || null, passwordHash]
      );
      const ownerId = uRes.rows[0].id;

      await client.query(`UPDATE tenants SET owner_user_id = $1 WHERE id = $2`, [ownerId, tenantId]);

      const { defaultBranchId } = await provisionTenantDefaults(client, {
        tenantId,
        ownerUserId: ownerId,
        city: b.city,
        state: b.state,
        phone: b.mobile,
        email: b.email || null,
        planCode: b.planCode
      });

      await client.query(`UPDATE app_users SET branch_id = $1 WHERE id = $2`, [defaultBranchId, ownerId]);

      await writeAuditLog(client, {
        tenantId,
        actorUserId: req.auth!.userId,
        actorUsername: req.auth!.username,
        actorScope: 'super_admin',
        action: 'SUPER_ADMIN_TENANT_CREATED',
        entityType: 'tenant',
        entityId: tenantId,
        summary: `Super Admin created tenant "${b.restaurantName}" (${slug})`,
        ipAddress: req.ip
      });

      return { id: tenantId, slug, name: b.restaurantName };
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.patch(
  '/tenants/:id',
  validateBody(
    z.object({
      name: z.string().trim().min(2).max(150).optional(),
      displayName: z.string().trim().min(2).max(150).optional(),
      businessType: z.string().trim().min(2).max(50).optional(),
      status: z.enum(['active', 'suspended', 'inactive']).optional(),
      suspensionReason: z.string().trim().max(300).optional().nullable(),
      city: z.string().trim().max(100).optional().nullable(),
      state: z.string().trim().max(100).optional().nullable(),
      address: z.string().trim().max(300).optional().nullable(),
      pinCode: optionalPinCodeSchema,
      phone: optionalIndianPhoneSchema,
      email: optionalEmailSchema,
      ownerName: z.string().trim().min(2).max(150).optional(),
      ownerMobile: optionalIndianMobileSchema,
      ownerEmail: optionalEmailSchema,
      unlockOwner: z.boolean().optional()
    })
  ),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withSuperAdminContext(async (client) => {
        const cur = await client.query<{
          id: string;
          name: string;
          status: string;
          owner_user_id: string | null;
        }>(
          `SELECT id, name, status, owner_user_id FROM tenants WHERE id = $1 AND archived_at IS NULL`,
          [req.params.id]
        );
        if (!cur.rows[0]) throw new NotFoundError('Tenant not found');

        const r = await client.query(
          `UPDATE tenants
           SET name = COALESCE($1, name),
               display_name = COALESCE($2, display_name),
               business_type = COALESCE($3, business_type),
               status = COALESCE($4, status),
               suspension_reason = CASE WHEN $4 = 'active' THEN NULL ELSE COALESCE($5, suspension_reason) END
           WHERE id = $6 RETURNING *`,
          [
            b.name ?? null,
            b.displayName ?? null,
            b.businessType ?? null,
            b.status ?? null,
            b.suspensionReason ?? null,
            req.params.id
          ]
        );

        const hasSettingsPatch =
          b.city !== undefined ||
          b.state !== undefined ||
          b.address !== undefined ||
          b.pinCode !== undefined ||
          b.phone !== undefined ||
          b.email !== undefined;

        if (hasSettingsPatch) {
          const cleanEmail = b.email === '' ? null : b.email ?? null;
          const cleanPin = b.pinCode === '' ? null : b.pinCode ?? null;
          const cleanPhone = b.phone === '' ? null : b.phone ?? null;
          const cleanAddress = b.address === '' ? null : b.address ?? null;
          const cleanCity = b.city === '' ? null : b.city ?? null;
          const cleanState = b.state === '' ? null : b.state ?? null;
          await client.query(
            `UPDATE restaurant_settings
             SET city = CASE WHEN $1::boolean THEN $2 ELSE city END,
                 state = CASE WHEN $3::boolean THEN $4 ELSE state END,
                 address = CASE WHEN $5::boolean THEN $6 ELSE address END,
                 pin_code = CASE WHEN $7::boolean THEN $8 ELSE pin_code END,
                 phone = CASE WHEN $9::boolean THEN $10 ELSE phone END,
                 email = CASE WHEN $11::boolean THEN $12 ELSE email END
             WHERE tenant_id = $13`,
            [
              b.city !== undefined,
              cleanCity,
              b.state !== undefined,
              cleanState,
              b.address !== undefined,
              cleanAddress,
              b.pinCode !== undefined,
              cleanPin,
              b.phone !== undefined,
              cleanPhone,
              b.email !== undefined,
              cleanEmail,
              req.params.id
            ]
          );

          await client.query(
            `UPDATE branches
             SET city = CASE WHEN $1::boolean THEN $2 ELSE city END,
                 state = CASE WHEN $3::boolean THEN $4 ELSE state END,
                 address = CASE WHEN $5::boolean THEN $6 ELSE address END,
                 pin_code = CASE WHEN $7::boolean THEN $8 ELSE pin_code END,
                 phone = CASE WHEN $9::boolean THEN $10 ELSE phone END,
                 email = CASE WHEN $11::boolean THEN $12 ELSE email END
             WHERE tenant_id = $13 AND is_default = TRUE AND archived_at IS NULL`,
            [
              b.city !== undefined,
              cleanCity,
              b.state !== undefined,
              cleanState,
              b.address !== undefined,
              cleanAddress,
              b.pinCode !== undefined,
              cleanPin,
              b.phone !== undefined,
              cleanPhone,
              b.email !== undefined,
              cleanEmail,
              req.params.id
            ]
          );
        }

        const ownerId = cur.rows[0].owner_user_id;
        if (
          ownerId &&
          (b.ownerName !== undefined ||
            b.ownerMobile !== undefined ||
            b.ownerEmail !== undefined ||
            b.unlockOwner)
        ) {
          const cleanOwnerEmail = b.ownerEmail === '' ? null : b.ownerEmail ?? null;
          await client.query(
            `UPDATE app_users
             SET full_name = COALESCE($1, full_name),
                 mobile = COALESCE($2, mobile),
                 email = CASE WHEN $3::boolean THEN $4 ELSE email END,
                 failed_login_attempts = CASE WHEN $5 THEN 0 ELSE failed_login_attempts END,
                 locked_until = CASE WHEN $5 THEN NULL ELSE locked_until END
             WHERE id = $6`,
            [
              b.ownerName ?? null,
              b.ownerMobile ?? null,
              b.ownerEmail !== undefined,
              cleanOwnerEmail,
              Boolean(b.unlockOwner),
              ownerId
            ]
          );
        }

        if (b.status && b.status !== 'active') {
          await client.query(
            `UPDATE refresh_tokens SET revoked_at = NOW() WHERE tenant_id = $1 AND revoked_at IS NULL`,
            [req.params.id]
          );
        }

        await writeAuditLog(client, {
          tenantId: String(req.params.id),
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'super_admin',
          action: b.status ? `TENANT_STATUS_${b.status.toUpperCase()}` : 'TENANT_UPDATED',
          entityType: 'tenant',
          entityId: String(req.params.id),
          summary: `Updated tenant "${cur.rows[0].name}"${b.status ? ` (status -> ${b.status})` : ''}`,
          metadata: b,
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

superAdminRouter.delete('/tenants/:id', async (req, res, next) => {
  try {
    const parsedReason = z
      .object({ reason: z.string().trim().max(300).optional() })
      .safeParse(req.body || {});
    const reason = parsedReason.success ? parsedReason.data.reason : undefined;

    const archived = await withSuperAdminContext(async (client) => {
      const cur = await client.query<{ id: string; name: string }>(
        `SELECT id, name FROM tenants WHERE id = $1 AND archived_at IS NULL`,
        [req.params.id]
      );
      if (!cur.rows[0]) throw new NotFoundError('Tenant not found or already archived');

      const r = await client.query(
        `UPDATE tenants
         SET archived_at = NOW(),
             status = 'inactive',
             suspension_reason = COALESCE($1, suspension_reason, 'Archived by Platform Admin')
         WHERE id = $2
         RETURNING id, name, archived_at, status`,
        [reason ?? null, req.params.id]
      );

      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE tenant_id = $1 AND revoked_at IS NULL`,
        [req.params.id]
      );

      await writeAuditLog(client, {
        tenantId: String(req.params.id),
        actorUserId: req.auth!.userId,
        actorUsername: req.auth!.username,
        actorScope: 'super_admin',
        action: 'SUPER_ADMIN_TENANT_ARCHIVED',
        entityType: 'tenant',
        entityId: String(req.params.id),
        summary: `Archived tenant "${cur.rows[0].name}"${reason ? ` (${reason})` : ''}`,
        ipAddress: req.ip
      });

      return r.rows[0];
    });

    res.json({ success: true, data: archived });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.post('/tenants/:id/restore', async (req, res, next) => {
  try {
    const restored = await withSuperAdminContext(async (client) => {
      const cur = await client.query<{ id: string; name: string }>(
        `SELECT id, name FROM tenants WHERE id = $1 AND archived_at IS NOT NULL`,
        [req.params.id]
      );
      if (!cur.rows[0]) throw new NotFoundError('Archived tenant not found');

      const r = await client.query(
        `UPDATE tenants
         SET archived_at = NULL,
             status = 'active',
             suspension_reason = NULL
         WHERE id = $1
         RETURNING id, name, status, archived_at`,
        [req.params.id]
      );

      await writeAuditLog(client, {
        tenantId: String(req.params.id),
        actorUserId: req.auth!.userId,
        actorUsername: req.auth!.username,
        actorScope: 'super_admin',
        action: 'SUPER_ADMIN_TENANT_RESTORED',
        entityType: 'tenant',
        entityId: String(req.params.id),
        summary: `Restored archived tenant "${cur.rows[0].name}"`,
        ipAddress: req.ip
      });

      return r.rows[0];
    });

    res.json({ success: true, data: restored });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.post(
  '/tenants/:id/reset-owner-login',
  validateBody(
    z.object({
      mode: z.enum(['temporary_password', 'reset_token']).default('temporary_password'),
      temporaryPassword: z.string().min(cfg.auth.minPasswordLength).max(128).optional()
    })
  ),
  async (req, res, next) => {
    try {
      const result = await withSuperAdminContext(async (client) => {
        const tRes = await client.query<{ id: string; name: string; owner_user_id: string | null }>(
          `SELECT id, name, owner_user_id FROM tenants WHERE id = $1 AND archived_at IS NULL`,
          [req.params.id]
        );
        const tenant = tRes.rows[0];
        if (!tenant || !tenant.owner_user_id) {
          throw new NotFoundError('Tenant owner account not found');
        }

        if (req.body.mode === 'reset_token') {
          const rawToken = crypto.randomBytes(24).toString('hex');
          const tokenHash = hashToken(rawToken);
          await client.query(
            `INSERT INTO password_reset_tokens (user_id, tenant_id, token_hash, created_by_user_id, expires_at)
             VALUES ($1, $2, $3, $4, NOW() + INTERVAL '24 hours')`,
            [tenant.owner_user_id, tenant.id, tokenHash, req.auth!.userId]
          );
          await writeAuditLog(client, {
            tenantId: tenant.id,
            actorUserId: req.auth!.userId,
            actorUsername: req.auth!.username,
            actorScope: 'super_admin',
            action: 'SUPER_ADMIN_OWNER_RESET_TOKEN_ISSUED',
            entityType: 'app_user',
            entityId: tenant.owner_user_id,
            summary: `Super Admin issued password reset token for owner of "${tenant.name}"`,
            ipAddress: req.ip
          });
          return { mode: 'reset_token', resetToken: rawToken, expiresInHours: 24 };
        }

        const tempPw = req.body.temporaryPassword || `Reset@${crypto.randomInt(100000, 999999)}`;
        const hash = await bcrypt.hash(tempPw, 12);
        await client.query(
          `UPDATE app_users
           SET password_hash = $1, must_change_password = TRUE, failed_login_attempts = 0, locked_until = NULL
           WHERE id = $2`,
          [hash, tenant.owner_user_id]
        );
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
          [tenant.owner_user_id]
        );

        await writeAuditLog(client, {
          tenantId: tenant.id,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'super_admin',
          action: 'SUPER_ADMIN_OWNER_PASSWORD_RESET',
          entityType: 'app_user',
          entityId: tenant.owner_user_id,
          summary: `Super Admin reset owner login password for "${tenant.name}"`,
          ipAddress: req.ip
        });

        return { mode: 'temporary_password', temporaryPassword: tempPw };
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Subscription Plans CRUD
const PlanSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().regex(/^[a-z0-9_-]+$/i).min(2).max(60),
  description: z.string().trim().max(400).optional().nullable(),
  tagline: z.string().trim().max(160).optional().nullable(),
  ctaLabel: z.string().trim().max(60).optional().default('Get Started'),
  isPopular: z.boolean().optional().default(false),
  marketingFeatures: z.array(z.string().trim().max(200)).optional().default([]),
  priceInr: z.coerce.number().min(0),
  billingCycle: z.enum(['monthly', 'quarterly', 'yearly', 'custom']),
  durationDays: z.coerce.number().int().min(1),
  trialDays: z.coerce.number().int().min(0).default(0),
  userLimit: z.coerce.number().int().min(1),
  branchLimit: z.coerce.number().int().min(1),
  tableLimit: z.coerce.number().int().min(1),
  monthlyOrderLimit: z.coerce.number().int().min(1),
  isActive: z.boolean().optional().default(true),
  isDefaultTrial: z.boolean().optional().default(false),
  sortOrder: z.coerce.number().int().min(0).optional().default(0)
});

superAdminRouter.get('/plans', async (_req, res, next) => {
  try {
    const rows = await withSuperAdminContext(async (client) => {
      const r = await client.query(`SELECT * FROM subscription_plans ORDER BY sort_order ASC, price_inr ASC`);
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.post('/plans', validateBody(PlanSchema), async (req, res, next) => {
  try {
    const b = req.body;
    const plan = await withSuperAdminContext(async (client) => {
      if (b.isDefaultTrial) {
        await client.query(`UPDATE subscription_plans SET is_default_trial = FALSE`);
      }
      const r = await client.query(
        `INSERT INTO subscription_plans (
          name, code, description, tagline, cta_label, is_popular, marketing_features,
          price_inr, billing_cycle, duration_days, trial_days,
          user_limit, branch_limit, table_limit, monthly_order_limit, is_active, is_default_trial, sort_order
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING *`,
        [
          b.name,
          b.code.toLowerCase(),
          b.description ?? null,
          b.tagline ?? null,
          b.ctaLabel || 'Get Started',
          Boolean(b.isPopular),
          JSON.stringify(b.marketingFeatures || []),
          b.priceInr,
          b.billingCycle,
          b.durationDays,
          b.trialDays,
          b.userLimit,
          b.branchLimit,
          b.tableLimit,
          b.monthlyOrderLimit,
          b.isActive,
          b.isDefaultTrial,
          b.sortOrder
        ]
      );
      await writeAuditLog(client, {
        tenantId: null,
        actorUserId: req.auth!.userId,
        actorUsername: req.auth!.username,
        actorScope: 'super_admin',
        action: 'SUBSCRIPTION_PLAN_CREATED',
        entityType: 'subscription_plan',
        entityId: r.rows[0].id,
        summary: `Created subscription plan "${b.name}" (₹${b.priceInr}/${b.billingCycle})`,
        ipAddress: req.ip
      });
      return r.rows[0];
    });
    triggerWebsiteRevalidation(['website-cms', 'website-home']);
    res.status(201).json({ success: true, data: plan });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.patch('/plans/:id', validateBody(PlanSchema.partial()), async (req, res, next) => {
  try {
    const b = req.body;
    const plan = await withSuperAdminContext(async (client) => {
      if (b.isDefaultTrial) {
        await client.query(`UPDATE subscription_plans SET is_default_trial = FALSE`);
      }
      const r = await client.query(
        `UPDATE subscription_plans
         SET name = COALESCE($1, name),
             description = COALESCE($2, description),
             tagline = COALESCE($3, tagline),
             cta_label = COALESCE($4, cta_label),
             is_popular = COALESCE($5, is_popular),
             marketing_features = COALESCE($6::jsonb, marketing_features),
             price_inr = COALESCE($7, price_inr),
             billing_cycle = COALESCE($8, billing_cycle),
             duration_days = COALESCE($9, duration_days),
             trial_days = COALESCE($10, trial_days),
             user_limit = COALESCE($11, user_limit),
             branch_limit = COALESCE($12, branch_limit),
             table_limit = COALESCE($13, table_limit),
             monthly_order_limit = COALESCE($14, monthly_order_limit),
             is_active = COALESCE($15, is_active),
             is_default_trial = COALESCE($16, is_default_trial),
             sort_order = COALESCE($17, sort_order)
         WHERE id = $18 RETURNING *`,
        [
          b.name ?? null,
          b.description ?? null,
          b.tagline ?? null,
          b.ctaLabel ?? null,
          b.isPopular ?? null,
          b.marketingFeatures !== undefined ? JSON.stringify(b.marketingFeatures) : null,
          b.priceInr ?? null,
          b.billingCycle ?? null,
          b.durationDays ?? null,
          b.trialDays ?? null,
          b.userLimit ?? null,
          b.branchLimit ?? null,
          b.tableLimit ?? null,
          b.monthlyOrderLimit ?? null,
          b.isActive ?? null,
          b.isDefaultTrial ?? null,
          b.sortOrder ?? null,
          req.params.id
        ]
      );
      if (!r.rows[0]) throw new NotFoundError('Plan not found');
      return r.rows[0];
    });
    triggerWebsiteRevalidation(['website-cms', 'website-home']);
    res.json({ success: true, data: plan });
  } catch (err) {
    next(err);
  }
});

// Assign / Renew Tenant Subscription + Manual Payment
superAdminRouter.post(
  '/tenants/:id/subscriptions',
  validateBody(
    z.object({
      planId: z.string().uuid(),
      status: z.enum(['trial', 'active', 'grace_period', 'expired', 'suspended']).default('active'),
      durationDays: z.coerce.number().int().min(1).optional(),
      amountInr: z.coerce.number().min(0).optional(),
      paymentMethod: z.string().trim().max(40).default('manual'),
      referenceNumber: z.string().trim().max(120).optional().nullable(),
      notes: z.string().trim().max(300).optional().nullable()
    })
  ),
  async (req, res, next) => {
    try {
      const b = req.body;
      const result = await withSuperAdminContext(async (client) => {
        const planRes = await client.query<{
          id: string;
          name: string;
          price_inr: string;
          duration_days: number;
        }>(`SELECT id, name, price_inr, duration_days FROM subscription_plans WHERE id = $1`, [b.planId]);
        const plan = planRes.rows[0];
        if (!plan) throw new BadRequestError('Invalid plan selected');

        const graceSetting = await client.query<{ value: { days?: number } }>(
          `SELECT value FROM platform_settings WHERE key = 'grace_period_days'`
        );
        const graceDays = graceSetting.rows[0]?.value?.days ?? cfg.subscriptions.defaultGracePeriodDays;
        const activeDays = b.durationDays || plan.duration_days;

        const subRes = await client.query<{ id: string }>(
          `INSERT INTO tenant_subscriptions (
            tenant_id, plan_id, status, started_at, expires_at, grace_ends_at, notes, created_by_user_id
          ) VALUES (
            $1, $2, $3, NOW(),
            NOW() + ($4 || ' days')::INTERVAL,
            NOW() + ($5 || ' days')::INTERVAL,
            $6, $7
          ) RETURNING *`,
          [
            req.params.id,
            plan.id,
            b.status,
            activeDays,
            activeDays + graceDays,
            b.notes ?? null,
            req.auth!.userId
          ]
        );
        const sub = subRes.rows[0];

        const paidAmt = b.amountInr ?? Number(plan.price_inr);
        if (paidAmt > 0) {
          await client.query(
            `INSERT INTO subscription_payments (
              tenant_id, subscription_id, plan_id, amount_inr, payment_method, reference_number, status, recorded_by_user_id, notes
            ) VALUES ($1, $2, $3, $4, $5, $6, 'paid', $7, $8)`,
            [
              req.params.id,
              sub.id,
              plan.id,
              paidAmt,
              b.paymentMethod,
              b.referenceNumber ?? null,
              req.auth!.userId,
              b.notes ?? null
            ]
          );
        }

        await writeAuditLog(client, {
          tenantId: String(req.params.id),
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'super_admin',
          action: 'TENANT_SUBSCRIPTION_UPDATED',
          entityType: 'tenant_subscription',
          entityId: sub.id,
          summary: `Assigned plan "${plan.name}" (${b.status}, ${activeDays} days, ₹${paidAmt})`,
          ipAddress: req.ip
        });

        return sub;
      });
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

superAdminRouter.patch(
  '/tenants/:id/payments/:paymentId',
  validateBody(
    z.object({
      status: z.enum(['paid', 'pending', 'failed', 'refunded']).optional(),
      referenceNumber: z.string().trim().max(120).optional().nullable(),
      notes: z.string().trim().max(300).optional().nullable()
    })
  ),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withSuperAdminContext(async (client) => {
        const r = await client.query(
          `UPDATE subscription_payments
           SET status = COALESCE($1, status),
               reference_number = CASE WHEN $2::boolean THEN $3 ELSE reference_number END,
               notes = CASE WHEN $4::boolean THEN $5 ELSE notes END
           WHERE id = $6 AND tenant_id = $7
           RETURNING *`,
          [
            b.status ?? null,
            b.referenceNumber !== undefined,
            b.referenceNumber ?? null,
            b.notes !== undefined,
            b.notes ?? null,
            req.params.paymentId,
            req.params.id
          ]
        );
        if (!r.rows[0]) throw new NotFoundError('Subscription payment record not found');

        await writeAuditLog(client, {
          tenantId: String(req.params.id),
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'super_admin',
          action: 'SUBSCRIPTION_PAYMENT_UPDATED',
          entityType: 'subscription_payment',
          entityId: String(req.params.paymentId),
          summary: `Updated subscription payment status${b.status ? ` -> ${b.status}` : ''}`,
          metadata: b,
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

superAdminRouter.get('/settings', async (_req, res, next) => {
  try {
    const rows = await withSuperAdminContext(async (client) => {
      const r = await client.query(`SELECT key, value, updated_at FROM platform_settings ORDER BY key ASC`);
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.patch(
  '/settings',
  validateBody(
    z.object({
      gracePeriodDays: z.coerce.number().int().min(0).max(60).optional(),
      requireEmailOnRegistration: z.boolean().optional(),
      allowSelfRegistration: z.boolean().optional(),
      platformName: z.string().trim().min(2).max(120).optional(),
      supportEmail: z.string().trim().email().optional()
    })
  ),
  async (req, res, next) => {
    try {
      const b = req.body;
      await withSuperAdminContext(async (client) => {
        if (b.gracePeriodDays !== undefined) {
          await client.query(
            `INSERT INTO platform_settings (key, value, updated_by_user_id)
             VALUES ('grace_period_days', $1::jsonb, $2)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by_user_id = EXCLUDED.updated_by_user_id`,
            [JSON.stringify({ days: b.gracePeriodDays }), req.auth!.userId]
          );
        }
        if (b.requireEmailOnRegistration !== undefined || b.allowSelfRegistration !== undefined) {
          const cur = await client.query<{ value: Record<string, unknown> }>(
            `SELECT value FROM platform_settings WHERE key = 'registration'`
          );
          const merged = {
            ...(cur.rows[0]?.value || {}),
            ...(b.requireEmailOnRegistration !== undefined ? { requireEmail: b.requireEmailOnRegistration } : {}),
            ...(b.allowSelfRegistration !== undefined ? { allowSelfRegistration: b.allowSelfRegistration } : {})
          };
          await client.query(
            `INSERT INTO platform_settings (key, value, updated_by_user_id)
             VALUES ('registration', $1::jsonb, $2)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by_user_id = EXCLUDED.updated_by_user_id`,
            [JSON.stringify(merged), req.auth!.userId]
          );
        }
        if (b.platformName !== undefined || b.supportEmail !== undefined) {
          const cur = await client.query<{ value: Record<string, unknown> }>(
            `SELECT value FROM platform_settings WHERE key = 'platform_branding'`
          );
          const merged = {
            ...(cur.rows[0]?.value || {}),
            ...(b.platformName !== undefined ? { name: b.platformName } : {}),
            ...(b.supportEmail !== undefined ? { supportEmail: b.supportEmail } : {})
          };
          await client.query(
            `INSERT INTO platform_settings (key, value, updated_by_user_id)
             VALUES ('platform_branding', $1::jsonb, $2)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by_user_id = EXCLUDED.updated_by_user_id`,
            [JSON.stringify(merged), req.auth!.userId]
          );
        }
        await writeAuditLog(client, {
          tenantId: null,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'super_admin',
          action: 'PLATFORM_SETTINGS_UPDATED',
          entityType: 'platform_settings',
          summary: 'Updated platform-wide settings',
          metadata: b,
          ipAddress: req.ip
        });
      });
      res.json({ success: true, data: { updated: true } });
    } catch (err) {
      next(err);
    }
  }
);

superAdminRouter.get('/audit-logs', async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>, 30);
    const data = await withSuperAdminContext(async (client) => {
      const params: unknown[] = [];
      let where = '1=1';
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (al.action ILIKE $${params.length} OR al.summary ILIKE $${params.length} OR al.actor_username ILIKE $${params.length})`;
      }
      const cntRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM audit_logs al WHERE ${where}`,
        params
      );
      params.push(limit, offset);
      const rows = await client.query(
        `SELECT al.*, t.display_name AS tenant_name
         FROM audit_logs al
         LEFT JOIN tenants t ON t.id = al.tenant_id
         WHERE ${where}
         ORDER BY al.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );
      return {
        items: rows.rows,
        total: Number(cntRes.rows[0].cnt),
        page,
        limit
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
