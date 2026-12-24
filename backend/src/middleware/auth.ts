import type { NextFunction, Request, Response } from 'express';
import { withAuthBypassContext, withTenantContext } from '../db/pool.js';
import { verifyAccessToken } from '../modules/auth/auth.tokens.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { normalizePosSettings, type PosSettingsConfig } from '../modules/restaurant/posSettings.js';
import { normalizeBillingSettings, type BillingSettingsConfig } from '../modules/restaurant/billingSettings.js';
import type { PoolClient } from 'pg';

export interface AuthContext {
  userId: string;
  username: string;
  fullName: string;
  mobile?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  designation?: string | null;
  scope: 'super_admin' | 'tenant_user';
  tenantId: string | null;
  branchId: string | null;
  branchName?: string | null;
  mustChangePassword: boolean;
  tenant: {
    id: string;
    name: string;
    displayName: string;
    slug: string;
    status: string;
    onboardingCompleted: boolean;
    onboardingStep: number;
    address?: string | null;
    theme?: {
      mode: 'light' | 'dark' | 'system';
      accent: string;
      sidebar: 'dark' | 'light' | 'brand';
    };
    posSettings?: PosSettingsConfig;
    billingSettings?: BillingSettingsConfig;
  } | null;
  subscription: {
    status: string;
    planName: string;
    planCode: string;
    expiresAt: string;
    graceEndsAt: string | null;
    isOperationalAllowed: boolean;
    limits: {
      users: number;
      branches: number;
      tables: number;
      monthlyOrders: number;
    };
  } | null;
  roles: Array<{ id: string; slug: string; name: string }>;
  permissions: string[];
  maxDiscountPercent: number;
  maxDiscountAmount: number | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      requestId?: string;
    }
  }
}

export async function loadUserAuthContext(userId: string): Promise<AuthContext | null> {
  return withAuthBypassContext(async (client) => {
    const userRes = await client.query<{
      id: string;
      tenant_id: string | null;
      branch_id: string | null;
      user_scope: 'super_admin' | 'tenant_user';
      username: string;
      full_name: string;
      mobile: string | null;
      email: string | null;
      photo_url: string | null;
      designation: string | null;
      is_active: boolean;
      must_change_password: boolean;
      archived_at: string | null;
    }>(
      `SELECT id, tenant_id, branch_id, user_scope, username, full_name,
              mobile, email, photo_url, designation,
              is_active, must_change_password, archived_at
       FROM app_users WHERE id = $1`,
      [userId]
    );

    const user = userRes.rows[0];
    if (!user || !user.is_active || user.archived_at) {
      return null;
    }

    if (user.user_scope === 'super_admin') {
      return {
        userId: user.id,
        username: user.username,
        fullName: user.full_name,
        mobile: user.mobile,
        email: user.email,
        photoUrl: user.photo_url,
        designation: user.designation,
        scope: 'super_admin',
        tenantId: null,
        branchId: null,
        mustChangePassword: user.must_change_password,
        tenant: null,
        subscription: null,
        roles: [{ id: 'super_admin', slug: 'super_admin', name: 'Super Admin' }],
        permissions: ['super_admin:*'],
        maxDiscountPercent: 0,
        maxDiscountAmount: null
      };
    }

    const tenantRes = await client.query<{
      id: string;
      name: string;
      display_name: string;
      slug: string;
      status: string;
      onboarding_completed: boolean;
      onboarding_step: number;
      archived_at: string | null;
    }>(
      `SELECT id, name, display_name, slug, status, onboarding_completed, onboarding_step, archived_at
       FROM tenants WHERE id = $1`,
      [user.tenant_id]
    );

    const tenant = tenantRes.rows[0];
    if (!tenant || tenant.archived_at) return null;

    // Load active roles & permissions for this tenant user
    const rolesRes = await client.query<{
      id: string;
      slug: string;
      name: string;
      max_discount_percent: string;
      max_discount_amount: string | null;
    }>(
      `SELECT r.id, r.slug, r.name, r.max_discount_percent, r.max_discount_amount
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1 AND ur.tenant_id = $2`,
      [user.id, tenant.id]
    );

    const permsRes = await client.query<{ code: string }>(
      `SELECT DISTINCT p.code
       FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = $1 AND ur.tenant_id = $2`,
      [user.id, tenant.id]
    );

    let maxDiscountPercent = 0;
    let maxDiscountAmount: number | null = 0;
    for (const r of rolesRes.rows) {
      const pct = Number(r.max_discount_percent);
      if (pct > maxDiscountPercent) maxDiscountPercent = pct;
      if (r.max_discount_amount === null) {
        maxDiscountAmount = null;
      } else if (maxDiscountAmount !== null) {
        maxDiscountAmount = Math.max(maxDiscountAmount, Number(r.max_discount_amount));
      }
    }

    // Load latest subscription
    const subRes = await client.query<{
      status: string;
      expires_at: string;
      grace_ends_at: string | null;
      plan_name: string;
      plan_code: string;
      user_limit: number;
      branch_limit: number;
      table_limit: number;
      monthly_order_limit: number;
    }>(
      `SELECT ts.status, ts.expires_at, ts.grace_ends_at,
              sp.name AS plan_name, sp.code AS plan_code,
              sp.user_limit, sp.branch_limit, sp.table_limit, sp.monthly_order_limit
       FROM tenant_subscriptions ts
       JOIN subscription_plans sp ON sp.id = ts.plan_id
       WHERE ts.tenant_id = $1
       ORDER BY ts.created_at DESC
       LIMIT 1`,
      [tenant.id]
    );

    const subRow = subRes.rows[0];

    const themeRes = await client.query<Record<string, unknown>>(
      `SELECT rs.*,
              (to_jsonb(rs)->'pos_settings') AS pos_settings
       FROM restaurant_settings rs WHERE rs.tenant_id = $1`,
      [tenant.id]
    );
    const themeRow = themeRes.rows[0] as (Record<string, unknown> & {
      address?: string | null;
      city?: string | null;
      state?: string | null;
      pin_code?: string | null;
      ui_theme_mode?: string | null;
      ui_theme_accent?: string | null;
      ui_theme_sidebar?: string | null;
      pos_settings?: unknown;
    }) | undefined;
    const branchRes = await client.query<{ name: string }>(
      `SELECT name
       FROM branches
       WHERE tenant_id = $1 AND archived_at IS NULL
       ORDER BY CASE WHEN id = $2 THEN 0 ELSE 1 END, is_default DESC, created_at ASC
       LIMIT 1`,
      [tenant.id, user.branch_id]
    );
    const branchName = branchRes.rows[0]?.name || null;
    const formattedAddress =
      [themeRow?.address, themeRow?.city, themeRow?.state, themeRow?.pin_code]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join(', ') || null;
    let subscription: AuthContext['subscription'] = null;
    if (subRow) {
      const now = Date.now();
      const graceEndMs = subRow.grace_ends_at ? new Date(subRow.grace_ends_at).getTime() : new Date(subRow.expires_at).getTime();
      const isOperationalAllowed =
        ['trial', 'active', 'grace_period'].includes(subRow.status) && now <= graceEndMs;

      subscription = {
        status: subRow.status,
        planName: subRow.plan_name,
        planCode: subRow.plan_code,
        expiresAt: subRow.expires_at,
        graceEndsAt: subRow.grace_ends_at,
        isOperationalAllowed,
        limits: {
          users: subRow.user_limit,
          branches: subRow.branch_limit,
          tables: subRow.table_limit,
          monthlyOrders: subRow.monthly_order_limit
        }
      };
    }

    return {
      userId: user.id,
      username: user.username,
      fullName: user.full_name,
      mobile: user.mobile,
      email: user.email,
      photoUrl: user.photo_url,
      designation: user.designation,
      scope: 'tenant_user',
      tenantId: tenant.id,
      branchId: user.branch_id,
      branchName,
      mustChangePassword: user.must_change_password,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        displayName: tenant.display_name,
        slug: tenant.slug,
        status: tenant.status,
        onboardingCompleted: tenant.onboarding_completed,
        onboardingStep: tenant.onboarding_step,
        address: formattedAddress,
        theme: {
          mode:
            themeRow?.ui_theme_mode === 'dark' || themeRow?.ui_theme_mode === 'system'
              ? themeRow.ui_theme_mode
              : 'light',
          accent: themeRow?.ui_theme_accent || 'orange',
          sidebar:
            themeRow?.ui_theme_sidebar === 'light' || themeRow?.ui_theme_sidebar === 'brand'
              ? themeRow.ui_theme_sidebar
              : 'dark'
        },
        posSettings: normalizePosSettings(themeRow?.pos_settings),
        billingSettings: normalizeBillingSettings(themeRow)
      },
      subscription,
      roles: rolesRes.rows.map((r) => ({ id: r.id, slug: r.slug, name: r.name })),
      permissions: permsRes.rows.map((p) => p.code),
      maxDiscountPercent,
      maxDiscountAmount
    };
  });
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid authorization token');
    }

    const token = authHeader.slice(7).trim();
    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch {
      throw new UnauthorizedError('Access token expired or invalid');
    }

    const ctx = await loadUserAuthContext(decoded.sub);
    if (!ctx) {
      throw new UnauthorizedError('Session is no longer active');
    }

    if (ctx.scope === 'tenant_user' && ctx.tenant?.status !== 'active') {
      throw new ForbiddenError(
        'Your restaurant account is suspended or inactive. Contact platform support.',
        'TENANT_SUSPENDED'
      );
    }

    req.auth = ctx;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth || req.auth.scope !== 'super_admin') {
    return next(new ForbiddenError('Super Admin access required'));
  }
  next();
}

export function requireTenantUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth || req.auth.scope !== 'tenant_user' || !req.auth.tenantId) {
    return next(new ForbiddenError('Restaurant user access required'));
  }
  next();
}

export function requireActiveSubscription(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth || req.auth.scope !== 'tenant_user') {
    return next(new ForbiddenError('Restaurant user access required'));
  }
  if (req.auth.subscription && !req.auth.subscription.isOperationalAllowed) {
    return next(
      new ForbiddenError(
        'Your subscription has expired past the grace period. Please renew your plan to continue POS operations.',
        'SUBSCRIPTION_EXPIRED'
      )
    );
  }
  next();
}

export function requirePermission(...requiredCodes: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (req.auth.scope !== 'tenant_user') {
      return next(new ForbiddenError('Tenant permission required'));
    }
    const isOwner = req.auth.roles.some((r) => r.slug === 'owner');
    if (isOwner) return next();

    const hasAny = requiredCodes.some((code) => req.auth!.permissions.includes(code));
    if (!hasAny) {
      return next(new ForbiddenError(`Missing required permission: ${requiredCodes.join(' or ')}`));
    }
    next();
  };
}

export async function withReqTenant<T>(
  req: Request,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  if (!req.auth || req.auth.scope !== 'tenant_user' || !req.auth.tenantId) {
    throw new ForbiddenError('Valid tenant context required');
  }
  return withTenantContext(req.auth.tenantId, fn);
}
