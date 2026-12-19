import { Router } from 'express';
import { getPublicConfig } from '../../config/config.js';
import { withAuthBypassContext } from '../../db/pool.js';

export const publicRouter = Router();

publicRouter.get('/config', async (_req, res, next) => {
  try {
    const publicCfg = getPublicConfig();

    const dbData = await withAuthBypassContext(async (client) => {
      const plansRes = await client.query<{
        id: string;
        name: string;
        code: string;
        description: string | null;
        price_inr: string;
        billing_cycle: string;
        duration_days: number;
        trial_days: number;
        user_limit: number;
        branch_limit: number;
        table_limit: number;
        monthly_order_limit: number;
        is_default_trial: boolean;
      }>(
        `SELECT id, name, code, description, price_inr, billing_cycle, duration_days, trial_days,
                user_limit, branch_limit, table_limit, monthly_order_limit, is_default_trial
         FROM subscription_plans
         WHERE is_active = TRUE
         ORDER BY sort_order ASC, price_inr ASC`
      );

      const settingsRes = await client.query<{ key: string; value: Record<string, unknown> }>(
        `SELECT key, value FROM platform_settings WHERE key IN ('registration', 'platform_branding')`
      );
      const settingsMap = new Map(settingsRes.rows.map((r) => [r.key, r.value]));

      return {
        plans: plansRes.rows.map((p) => ({
          id: p.id,
          name: p.name,
          code: p.code,
          description: p.description,
          priceInr: Number(p.price_inr),
          billingCycle: p.billing_cycle,
          durationDays: p.duration_days,
          trialDays: p.trial_days,
          limits: {
            users: p.user_limit,
            branches: p.branch_limit,
            tables: p.table_limit,
            monthlyOrders: p.monthly_order_limit
          },
          isDefaultTrial: p.is_default_trial
        })),
        registration: settingsMap.get('registration') ?? {
          requireEmail: publicCfg.features.requireEmailOnRegistration,
          allowSelfRegistration: true
        },
        branding: settingsMap.get('platform_branding') ?? {
          name: publicCfg.app.name,
          supportEmail: publicCfg.app.supportEmail
        }
      };
    });

    res.json({
      success: true,
      data: {
        ...publicCfg,
        ...dbData
      }
    });
  } catch (err) {
    next(err);
  }
});
