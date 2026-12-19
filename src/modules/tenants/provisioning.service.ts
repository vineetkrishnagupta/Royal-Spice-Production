import type { PoolClient } from 'pg';
import { loadAppConfig } from '../../config/config.js';

export interface ProvisionTenantInput {
  tenantId: string;
  ownerUserId: string;
  city?: string | null;
  state?: string | null;
  phone?: string | null;
  email?: string | null;
  planCode?: string | null;
}

export interface ProvisionTenantResult {
  defaultBranchId: string;
  rolesBySlug: Map<string, string>;
  defaultTaxRates: Map<number, string>;
}

export async function provisionTenantDefaults(
  client: PoolClient,
  input: ProvisionTenantInput
): Promise<ProvisionTenantResult> {
  const cfg = loadAppConfig();

  // 1. Default Branch
  const branchRes = await client.query<{ id: string }>(
    `INSERT INTO branches (
      tenant_id, name, code, city, state, phone, email, is_default, is_active
    ) VALUES ($1, 'Main Branch', 'MAIN', $2, $3, $4, $5, TRUE, TRUE)
    RETURNING id`,
    [input.tenantId, input.city ?? null, input.state ?? null, input.phone ?? null, input.email ?? null]
  );
  const defaultBranchId = branchRes.rows[0].id;

  // 2. Restaurant Settings
  await client.query(
    `INSERT INTO restaurant_settings (
      tenant_id, city, state, phone, email, currency, timezone, gst_mode,
      print_paper_width, show_logo_on_receipt, show_reprint_watermark
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      input.tenantId,
      input.city ?? null,
      input.state ?? null,
      input.phone ?? null,
      input.email ?? null,
      cfg.app.defaultCurrency,
      cfg.app.defaultTimeZone,
      cfg.gst.defaultTaxMode,
      cfg.printing.defaultPaperWidth,
      cfg.printing.showLogo,
      cfg.printing.showReprintWatermark
    ]
  );

  // 3. Clone System Role Templates for this tenant
  const templateRoles = await client.query<{
    id: string;
    name: string;
    slug: string;
    description: string | null;
    max_discount_percent: string;
    max_discount_amount: string | null;
  }>(
    `SELECT id, name, slug, description, max_discount_percent, max_discount_amount
     FROM roles WHERE tenant_id IS NULL`
  );

  const rolesBySlug = new Map<string, string>();
  for (const tpl of templateRoles.rows) {
    const newRoleRes = await client.query<{ id: string }>(
      `INSERT INTO roles (
        tenant_id, name, slug, description, is_system, max_discount_percent, max_discount_amount
      ) VALUES ($1, $2, $3, $4, TRUE, $5, $6) RETURNING id`,
      [
        input.tenantId,
        tpl.name,
        tpl.slug,
        tpl.description,
        tpl.max_discount_percent,
        tpl.max_discount_amount
      ]
    );
    const newRoleId = newRoleRes.rows[0].id;
    rolesBySlug.set(tpl.slug, newRoleId);

    await client.query(
      `INSERT INTO role_permissions (role_id, permission_id)
       SELECT $1, permission_id FROM role_permissions WHERE role_id = $2`,
      [newRoleId, tpl.id]
    );
  }

  // 4. Assign Owner role to owner user
  const ownerRoleId = rolesBySlug.get('owner');
  if (ownerRoleId) {
    await client.query(
      `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
      [input.tenantId, input.ownerUserId, ownerRoleId, defaultBranchId]
    );
  }

  // 5. Default GST Slabs
  const defaultTaxRates = new Map<number, string>();
  for (const rate of cfg.gst.defaultRates) {
    const half = Number((rate / 2).toFixed(2));
    const isDefault = rate === cfg.gst.defaultTaxRate;
    const taxRes = await client.query<{ id: string }>(
      `INSERT INTO tax_rates (
        tenant_id, name, rate_percent, cgst_percent, sgst_percent, igst_percent, is_default, is_active
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE) RETURNING id`,
      [input.tenantId, rate === 0 ? 'GST 0% (Exempt)' : `GST ${rate}%`, rate, half, half, rate, isDefault]
    );
    defaultTaxRates.set(rate, taxRes.rows[0].id);
  }

  // 6. Assign Trial / Requested Subscription Plan
  const planCode = input.planCode || cfg.subscriptions.defaultTrialPlanCode;
  const planRes = await client.query<{
    id: string;
    duration_days: number;
    trial_days: number;
    is_default_trial: boolean;
  }>(
    `SELECT id, duration_days, trial_days, is_default_trial
     FROM subscription_plans
     WHERE code = $1 AND is_active = TRUE
     LIMIT 1`,
    [planCode]
  );

  let plan = planRes.rows[0];
  if (!plan) {
    const fallbackRes = await client.query<{
      id: string;
      duration_days: number;
      trial_days: number;
      is_default_trial: boolean;
    }>(
      `SELECT id, duration_days, trial_days, is_default_trial
       FROM subscription_plans
       WHERE is_active = TRUE
       ORDER BY is_default_trial DESC, sort_order ASC
       LIMIT 1`
    );
    plan = fallbackRes.rows[0];
  }

  if (plan) {
    const graceSetting = await client.query<{ value: { days?: number } }>(
      `SELECT value FROM platform_settings WHERE key = 'grace_period_days'`
    );
    const graceDays = graceSetting.rows[0]?.value?.days ?? cfg.subscriptions.defaultGracePeriodDays;
    const activeDays = plan.trial_days > 0 ? plan.trial_days : plan.duration_days;
    const status = plan.trial_days > 0 || plan.is_default_trial ? 'trial' : 'active';

    await client.query(
      `INSERT INTO tenant_subscriptions (
        tenant_id, plan_id, status, started_at, expires_at, grace_ends_at, notes
      ) VALUES (
        $1, $2, $3, NOW(),
        NOW() + ($4 || ' days')::INTERVAL,
        NOW() + ($5 || ' days')::INTERVAL,
        'Initial provisioned subscription'
      )`,
      [input.tenantId, plan.id, status, activeDays, activeDays + graceDays]
    );
  }

  return { defaultBranchId, rolesBySlug, defaultTaxRates };
}
