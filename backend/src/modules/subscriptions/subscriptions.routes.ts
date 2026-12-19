import { Router } from 'express';
import { authenticate, requirePermission, requireTenantUser, withReqTenant } from '../../middleware/auth.js';

export const subscriptionsRouter = Router();
subscriptionsRouter.use(authenticate, requireTenantUser);

subscriptionsRouter.get('/current', requirePermission('subscription:view', 'settings:view', 'dashboard:view'), async (req, res, next) => {
  try {
    const data = await withReqTenant(req, async (client) => {
      const currentRes = await client.query(
        `SELECT ts.*, sp.name AS plan_name, sp.code AS plan_code, sp.price_inr, sp.billing_cycle,
                sp.user_limit, sp.branch_limit, sp.table_limit, sp.monthly_order_limit
         FROM tenant_subscriptions ts
         JOIN subscription_plans sp ON sp.id = ts.plan_id
         WHERE ts.tenant_id = $1
         ORDER BY ts.created_at DESC
         LIMIT 1`,
        [req.auth!.tenantId]
      );

      const historyRes = await client.query(
        `SELECT ts.*, sp.name AS plan_name, sp.code AS plan_code
         FROM tenant_subscriptions ts
         JOIN subscription_plans sp ON sp.id = ts.plan_id
         WHERE ts.tenant_id = $1
         ORDER BY ts.created_at DESC`,
        [req.auth!.tenantId]
      );

      const paymentsRes = await client.query(
        `SELECT sp.*, p.name AS plan_name
         FROM subscription_payments sp
         JOIN subscription_plans p ON p.id = sp.plan_id
         WHERE sp.tenant_id = $1
         ORDER BY sp.paid_at DESC`,
        [req.auth!.tenantId]
      );

      const usageRes = await client.query<{
        users: number;
        branches: number;
        tables: number;
        monthly_orders: number;
      }>(
        `SELECT
          (SELECT COUNT(*)::int FROM app_users WHERE tenant_id = $1 AND is_active = TRUE AND archived_at IS NULL) AS users,
          (SELECT COUNT(*)::int FROM branches WHERE tenant_id = $1 AND archived_at IS NULL) AS branches,
          (SELECT COUNT(*)::int FROM dining_tables WHERE tenant_id = $1 AND archived_at IS NULL) AS tables,
          (SELECT COUNT(*)::int FROM orders WHERE tenant_id = $1 AND created_at >= date_trunc('month', NOW())) AS monthly_orders`,
        [req.auth!.tenantId]
      );

      const plansRes = await client.query(
        `SELECT * FROM subscription_plans WHERE is_active = TRUE ORDER BY sort_order ASC, price_inr ASC`
      );

      const current = currentRes.rows[0] || null;
      let daysRemaining: number | null = null;
      if (current) {
        daysRemaining = Math.ceil((new Date(current.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      }

      return {
        current,
        daysRemaining,
        usage: usageRes.rows[0],
        history: historyRes.rows,
        payments: paymentsRes.rows,
        availablePlans: plansRes.rows
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
