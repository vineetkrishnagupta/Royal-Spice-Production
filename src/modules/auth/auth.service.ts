import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { loadAppConfig } from '../../config/config.js';
import { env } from '../../config/env.js';
import { withAuthBypassContext } from '../../db/pool.js';
import { loadUserAuthContext } from '../../middleware/auth.js';
import { provisionTenantDefaults } from '../tenants/provisioning.service.js';
import { writeAuditLog } from '../../utils/audit.js';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError
} from '../../utils/errors.js';
import {
  generateOpaqueRefreshToken,
  hashToken,
  signAccessToken
} from './auth.tokens.js';

export interface RegisterInput {
  restaurantName: string;
  restaurantCode?: string;
  ownerName: string;
  username: string;
  password: string;
  mobile: string;
  email?: string;
  city: string;
  state: string;
  businessType?: string;
  planCode?: string;
}

export interface LoginInput {
  loginType: 'restaurant' | 'super_admin';
  restaurantCode?: string;
  username: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}

function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || 'restaurant';
}

export async function registerRestaurant(
  input: RegisterInput,
  meta: { ipAddress?: string; userAgent?: string }
) {
  const cfg = loadAppConfig();
  const passwordHash = await bcrypt.hash(input.password, 12);
  const cleanUsername = input.username.trim().toLowerCase();

  return withAuthBypassContext(async (client) => {
    // Check platform registration rules
    const regSetting = await client.query<{
      value: { requireEmail?: boolean; allowSelfRegistration?: boolean };
    }>(`SELECT value FROM platform_settings WHERE key = 'registration'`);
    const regCfg = regSetting.rows[0]?.value;

    if (regCfg?.allowSelfRegistration === false) {
      throw new ForbiddenError('Self-registration is currently disabled by platform administrator');
    }

    const requireEmail = regCfg?.requireEmail ?? cfg.features.requireEmailOnRegistration;
    if (requireEmail && (!input.email || !input.email.trim())) {
      throw new BadRequestError('Email address is required for registration');
    }

    let desiredSlug = input.restaurantCode ? slugify(input.restaurantCode) : slugify(input.restaurantName);
    if (input.restaurantCode) {
      const exists = await client.query(`SELECT id FROM tenants WHERE slug = $1`, [desiredSlug]);
      if (exists.rowCount && exists.rowCount > 0) {
        throw new ConflictError(`Restaurant code "${desiredSlug}" is already taken`);
      }
    } else {
      const exists = await client.query(`SELECT id FROM tenants WHERE slug = $1`, [desiredSlug]);
      if (exists.rowCount && exists.rowCount > 0) {
        desiredSlug = `${desiredSlug}-${crypto.randomInt(100, 9999)}`;
      }
    }

    const tenantRes = await client.query<{ id: string }>(
      `INSERT INTO tenants (
        name, display_name, slug, business_type, status, onboarding_completed, onboarding_step
      ) VALUES ($1, $1, $2, $3, 'active', FALSE, 1)
      RETURNING id`,
      [input.restaurantName.trim(), desiredSlug, input.businessType || 'restaurant']
    );
    const tenantId = tenantRes.rows[0].id;

    const ownerRes = await client.query<{ id: string }>(
      `INSERT INTO app_users (
        tenant_id, user_scope, username, full_name, mobile, email, password_hash, is_active
      ) VALUES ($1, 'tenant_user', $2, $3, $4, $5, $6, TRUE)
      RETURNING id`,
      [
        tenantId,
        cleanUsername,
        input.ownerName.trim(),
        input.mobile.trim(),
        input.email?.trim() || null,
        passwordHash
      ]
    );
    const ownerUserId = ownerRes.rows[0].id;

    await client.query(`UPDATE tenants SET owner_user_id = $1 WHERE id = $2`, [ownerUserId, tenantId]);

    const { defaultBranchId } = await provisionTenantDefaults(client, {
      tenantId,
      ownerUserId,
      city: input.city.trim(),
      state: input.state.trim(),
      phone: input.mobile.trim(),
      email: input.email?.trim() || null,
      planCode: input.planCode
    });

    await client.query(`UPDATE app_users SET branch_id = $1 WHERE id = $2`, [defaultBranchId, ownerUserId]);

    // Issue refresh token
    const { rawToken, tokenHash } = generateOpaqueRefreshToken();
    const ttlDays = env.REFRESH_TOKEN_EXPIRES_DAYS || cfg.auth.refreshTokenTtlDays;
    await client.query(
      `INSERT INTO refresh_tokens (user_id, tenant_id, token_hash, expires_at, ip_address, user_agent)
       VALUES ($1, $2, $3, NOW() + ($4 || ' days')::INTERVAL, $5, $6)`,
      [ownerUserId, tenantId, tokenHash, ttlDays, meta.ipAddress ?? null, meta.userAgent ?? null]
    );

    await writeAuditLog(client, {
      tenantId,
      actorUserId: ownerUserId,
      actorUsername: cleanUsername,
      actorScope: 'tenant_user',
      action: 'TENANT_REGISTERED',
      entityType: 'tenant',
      entityId: tenantId,
      summary: `Restaurant "${input.restaurantName.trim()}" (${desiredSlug}) registered`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    const accessToken = signAccessToken({
      sub: ownerUserId,
      scope: 'tenant_user',
      tenantId,
      username: cleanUsername
    });

    return {
      userId: ownerUserId,
      tenantId,
      restaurantCode: desiredSlug,
      accessToken,
      refreshToken: rawToken
    };
  });
}

export async function loginUser(input: LoginInput) {
  const cfg = loadAppConfig();
  const cleanUsername = input.username.trim().toLowerCase();

  const authOutcome = await withAuthBypassContext(async (client) => {
    type UserLoginRow = {
      id: string;
      tenant_id: string | null;
      user_scope: 'super_admin' | 'tenant_user';
      username: string;
      password_hash: string;
      is_active: boolean;
      failed_login_attempts: number;
      locked_until: string | null;
      tenant_status?: string;
      tenant_slug?: string;
      tenant_name?: string;
    };
    let userRow: UserLoginRow | undefined;
    let passwordAlreadyVerified = false;

    if (input.loginType === 'super_admin') {
      const res = await client.query<UserLoginRow>(
        `SELECT id, tenant_id, user_scope, username, password_hash, is_active, failed_login_attempts, locked_until
         FROM app_users
         WHERE tenant_id IS NULL AND user_scope = 'super_admin' AND LOWER(username) = $1 AND archived_at IS NULL
         LIMIT 1`,
        [cleanUsername]
      );
      userRow = res.rows[0];
    } else {
      const cleanSlug = input.restaurantCode?.trim().toLowerCase();
      if (cleanSlug) {
        const res = await client.query<UserLoginRow>(
          `SELECT u.id, u.tenant_id, u.user_scope, u.username, u.password_hash, u.is_active,
                  u.failed_login_attempts, u.locked_until, t.status AS tenant_status,
                  t.slug AS tenant_slug, COALESCE(t.display_name, t.name) AS tenant_name
           FROM app_users u
           JOIN tenants t ON t.id = u.tenant_id
           WHERE LOWER(t.slug) = $1
             AND t.archived_at IS NULL
             AND u.user_scope = 'tenant_user'
             AND LOWER(u.username) = $2
             AND u.archived_at IS NULL
           LIMIT 1`,
          [cleanSlug, cleanUsername]
        );
        userRow = res.rows[0];
      } else {
        const res = await client.query<UserLoginRow>(
          `SELECT u.id, u.tenant_id, u.user_scope, u.username, u.password_hash, u.is_active,
                  u.failed_login_attempts, u.locked_until, t.status AS tenant_status,
                  t.slug AS tenant_slug, COALESCE(t.display_name, t.name) AS tenant_name
           FROM app_users u
           JOIN tenants t ON t.id = u.tenant_id
           WHERE t.archived_at IS NULL
             AND u.user_scope = 'tenant_user'
             AND LOWER(u.username) = $1
             AND u.archived_at IS NULL
           ORDER BY (u.last_login_at IS NOT NULL) DESC,
                    u.last_login_at DESC NULLS LAST,
                    (t.status = 'active') DESC,
                    t.created_at DESC
           LIMIT 15`,
          [cleanUsername]
        );

        if (res.rows.length === 1) {
          userRow = res.rows[0];
        } else if (res.rows.length > 1) {
          const unlocked = res.rows.filter(
            (r) => !(r.locked_until && new Date(r.locked_until).getTime() > Date.now())
          );
          const matched: UserLoginRow[] = [];
          for (const candidate of unlocked) {
            if (await bcrypt.compare(input.password, candidate.password_hash)) {
              matched.push(candidate);
            }
          }

          if (matched.length === 0) {
            if (unlocked.length === 0) {
              return {
                errorType: 'unauthorized' as const,
                message:
                  'Account temporarily locked due to multiple failed login attempts. Try again later.'
              };
            }
            return { errorType: 'unauthorized' as const, message: 'Invalid credentials' };
          }

          if (matched.length === 1) {
            userRow = matched[0];
            passwordAlreadyVerified = true;
          } else {
            const activeEligible = matched.filter(
              (r) => r.is_active && r.tenant_status === 'active'
            );
            if (activeEligible.length === 1) {
              userRow = activeEligible[0];
              passwordAlreadyVerified = true;
            } else if (activeEligible.length > 1) {
              return {
                errorType: 'ambiguous' as const,
                message:
                  'Multiple restaurants match these credentials. Select your restaurant to continue.',
                restaurants: activeEligible.map((r) => ({
                  code: r.tenant_slug || '',
                  name: r.tenant_name || r.tenant_slug || '',
                  status: r.tenant_status || 'active'
                }))
              };
            } else {
              userRow = matched[0];
              passwordAlreadyVerified = true;
            }
          }
        }
      }
    }

    if (!userRow) {
      return { errorType: 'unauthorized' as const, message: 'Invalid credentials' };
    }

    if (userRow.locked_until && new Date(userRow.locked_until).getTime() > Date.now()) {
      return {
        errorType: 'unauthorized' as const,
        message: 'Account temporarily locked due to multiple failed login attempts. Try again later.'
      };
    }

    const passwordValid = passwordAlreadyVerified
      ? true
      : await bcrypt.compare(input.password, userRow.password_hash);
    if (!passwordValid) {
      const nextAttempts = userRow.failed_login_attempts + 1;
      const shouldLock = nextAttempts >= cfg.auth.maxFailedLoginAttempts;
      await client.query(
        `UPDATE app_users
         SET failed_login_attempts = $1,
             locked_until = CASE WHEN $2 THEN NOW() + ($3 || ' minutes')::INTERVAL ELSE NULL END
         WHERE id = $4`,
        [nextAttempts, shouldLock, cfg.auth.lockoutMinutes, userRow.id]
      );

      await writeAuditLog(client, {
        tenantId: userRow.tenant_id,
        actorUserId: userRow.id,
        actorUsername: userRow.username,
        actorScope: userRow.user_scope,
        action: shouldLock ? 'LOGIN_LOCKED' : 'LOGIN_FAILED',
        entityType: 'app_user',
        entityId: userRow.id,
        summary: `Failed login attempt for "${userRow.username}"`,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent
      });

      return { errorType: 'unauthorized' as const, message: 'Invalid credentials' };
    }

    if (!userRow.is_active) {
      return {
        errorType: 'forbidden' as const,
        code: 'FORBIDDEN',
        message: 'Your user account is deactivated. Contact your administrator.'
      };
    }

    if (userRow.user_scope === 'tenant_user' && userRow.tenant_status !== 'active') {
      return {
        errorType: 'forbidden' as const,
        code: 'TENANT_SUSPENDED',
        message: 'Your restaurant account is currently suspended or inactive. Please contact platform support.'
      };
    }

    // Reset lockout counters & record last_login_at
    await client.query(
      `UPDATE app_users
       SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW()
       WHERE id = $1`,
      [userRow.id]
    );

    const { rawToken, tokenHash } = generateOpaqueRefreshToken();
    const ttlDays = env.REFRESH_TOKEN_EXPIRES_DAYS || cfg.auth.refreshTokenTtlDays;
    await client.query(
      `INSERT INTO refresh_tokens (user_id, tenant_id, token_hash, expires_at, ip_address, user_agent)
       VALUES ($1, $2, $3, NOW() + ($4 || ' days')::INTERVAL, $5, $6)`,
      [
        userRow.id,
        userRow.tenant_id,
        tokenHash,
        ttlDays,
        input.ipAddress ?? null,
        input.userAgent ?? null
      ]
    );

    await writeAuditLog(client, {
      tenantId: userRow.tenant_id,
      actorUserId: userRow.id,
      actorUsername: userRow.username,
      actorScope: userRow.user_scope,
      action: 'LOGIN_SUCCESS',
      entityType: 'app_user',
      entityId: userRow.id,
      summary: `User "${userRow.username}" logged in`,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent
    });

    const accessToken = signAccessToken({
      sub: userRow.id,
      scope: userRow.user_scope,
      tenantId: userRow.tenant_id,
      username: userRow.username
    });

    return {
      errorType: null,
      userId: userRow.id,
      accessToken,
      refreshToken: rawToken
    };
  });

  if (authOutcome.errorType === 'unauthorized') {
    throw new UnauthorizedError(authOutcome.message);
  }
  if (authOutcome.errorType === 'forbidden') {
    throw new ForbiddenError(authOutcome.message, authOutcome.code);
  }
  if (authOutcome.errorType === 'ambiguous') {
    throw new AppError(409, 'AMBIGUOUS_RESTAURANT', authOutcome.message, {
      restaurants: authOutcome.restaurants
    });
  }

  const session = await loadUserAuthContext(authOutcome.userId);
  if (!session) {
    throw new UnauthorizedError('Unable to load user session');
  }

  return {
    accessToken: authOutcome.accessToken,
    refreshToken: authOutcome.refreshToken,
    session
  };
}

export async function refreshSession(
  rawRefreshToken: string | undefined,
  meta: { ipAddress?: string; userAgent?: string }
) {
  if (!rawRefreshToken) {
    throw new UnauthorizedError('No refresh token provided');
  }

  const cfg = loadAppConfig();
  const tokenHash = hashToken(rawRefreshToken);

  const rotated = await withAuthBypassContext(async (client) => {
    const tokenRes = await client.query<{
      id: string;
      user_id: string;
      tenant_id: string | null;
      expires_at: string;
      revoked_at: string | null;
      replaced_by_token_id: string | null;
    }>(
      `SELECT id, user_id, tenant_id, expires_at, revoked_at, replaced_by_token_id
       FROM refresh_tokens
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    const existing = tokenRes.rows[0];
    if (!existing) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    if (new Date(existing.expires_at).getTime() <= Date.now()) {
      await client.query(`UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW()) WHERE id = $1`, [existing.id]);
      throw new UnauthorizedError('Session expired. Please log in again.');
    }

    if (existing.revoked_at) {
      const revokedAgeMs = Date.now() - new Date(existing.revoked_at).getTime();
      // Allow a brief 5-second grace window when multi-tab / concurrent refreshes race with a freshly rotated token
      if (!existing.replaced_by_token_id || revokedAgeMs > 5000) {
        // Real token reuse detected: revoke all active sessions for this user
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
          [existing.user_id]
        );
        throw new UnauthorizedError('Session invalidated for security. Please log in again.');
      }
    }

    const { rawToken: newRaw, tokenHash: newHash } = generateOpaqueRefreshToken();
    const ttlDays = env.REFRESH_TOKEN_EXPIRES_DAYS || cfg.auth.refreshTokenTtlDays;

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO refresh_tokens (user_id, tenant_id, token_hash, expires_at, ip_address, user_agent)
       VALUES ($1, $2, $3, NOW() + ($4 || ' days')::INTERVAL, $5, $6)
       RETURNING id`,
      [existing.user_id, existing.tenant_id, newHash, ttlDays, meta.ipAddress ?? null, meta.userAgent ?? null]
    );

    if (!existing.revoked_at) {
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by_token_id = $1 WHERE id = $2`,
        [inserted.rows[0].id, existing.id]
      );
    }

    return {
      userId: existing.user_id,
      newRefreshToken: newRaw
    };
  });

  const session = await loadUserAuthContext(rotated.userId);
  if (!session) {
    throw new UnauthorizedError('User account is no longer active');
  }
  if (session.scope === 'tenant_user' && session.tenant?.status !== 'active') {
    throw new ForbiddenError('Restaurant account is suspended', 'TENANT_SUSPENDED');
  }

  const accessToken = signAccessToken({
    sub: session.userId,
    scope: session.scope,
    tenantId: session.tenantId,
    username: session.username
  });

  return {
    accessToken,
    refreshToken: rotated.newRefreshToken,
    session
  };
}

export async function logoutSession(rawRefreshToken: string | undefined): Promise<void> {
  if (!rawRefreshToken) return;
  const tokenHash = hashToken(rawRefreshToken);
  await withAuthBypassContext(async (client) => {
    await client.query(
      `UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
      [tokenHash]
    );
  });
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  meta: { ipAddress?: string; userAgent?: string }
) {
  const newHash = await bcrypt.hash(newPassword, 12);

  await withAuthBypassContext(async (client) => {
    const userRes = await client.query<{
      id: string;
      tenant_id: string | null;
      username: string;
      user_scope: 'super_admin' | 'tenant_user';
      password_hash: string;
    }>(
      `SELECT id, tenant_id, username, user_scope, password_hash FROM app_users WHERE id = $1`,
      [userId]
    );

    const user = userRes.rows[0];
    if (!user) throw new UnauthorizedError('User not found');

    const ok = await bcrypt.compare(currentPassword, user.password_hash);
    if (!ok) throw new BadRequestError('Current password is incorrect');

    await client.query(
      `UPDATE app_users SET password_hash = $1, must_change_password = FALSE WHERE id = $2`,
      [newHash, user.id]
    );

    await client.query(
      `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
      [user.id]
    );

    await writeAuditLog(client, {
      tenantId: user.tenant_id,
      actorUserId: user.id,
      actorUsername: user.username,
      actorScope: user.user_scope,
      action: 'PASSWORD_CHANGED',
      entityType: 'app_user',
      entityId: user.id,
      summary: `User "${user.username}" changed their password`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
  });
}

export async function requestPasswordReset(input: {
  loginType: 'restaurant' | 'super_admin';
  restaurantCode?: string;
  username: string;
  ipAddress?: string;
}) {
  const cleanUsername = input.username.trim().toLowerCase();
  await withAuthBypassContext(async (client) => {
    type ResetLookupRow = {
      id: string;
      tenant_id: string | null;
      username: string;
      user_scope: 'super_admin' | 'tenant_user';
    };
    let user: ResetLookupRow | undefined;
    if (input.loginType === 'super_admin') {
      const res = await client.query<ResetLookupRow>(
        `SELECT id, tenant_id, username, user_scope FROM app_users
         WHERE tenant_id IS NULL AND user_scope = 'super_admin' AND LOWER(username) = $1 AND archived_at IS NULL`,
        [cleanUsername]
      );
      user = res.rows[0];
    } else if (input.restaurantCode?.trim()) {
      const res = await client.query<ResetLookupRow>(
        `SELECT u.id, u.tenant_id, u.username, u.user_scope
         FROM app_users u JOIN tenants t ON t.id = u.tenant_id
         WHERE LOWER(t.slug) = $1 AND LOWER(u.username) = $2 AND u.archived_at IS NULL AND t.archived_at IS NULL`,
        [input.restaurantCode.trim().toLowerCase(), cleanUsername]
      );
      user = res.rows[0];
    } else {
      const res = await client.query<ResetLookupRow>(
        `SELECT u.id, u.tenant_id, u.username, u.user_scope
         FROM app_users u JOIN tenants t ON t.id = u.tenant_id
         WHERE u.user_scope = 'tenant_user' AND LOWER(u.username) = $1 AND u.archived_at IS NULL AND t.archived_at IS NULL
         LIMIT 2`,
        [cleanUsername]
      );
      if (res.rows.length === 1) {
        user = res.rows[0];
      }
    }

    if (user) {
      await writeAuditLog(client, {
        tenantId: user.tenant_id,
        actorUserId: user.id,
        actorUsername: user.username,
        actorScope: user.user_scope,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'app_user',
        entityId: user.id,
        summary: `Password reset requested for "${user.username}"`,
        ipAddress: input.ipAddress
      });
    }
  });
}

export async function resetPasswordWithToken(token: string, newPassword: string, meta: { ipAddress?: string }) {
  const tokenHash = hashToken(token.trim());
  const newHash = await bcrypt.hash(newPassword, 12);

  await withAuthBypassContext(async (client) => {
    const res = await client.query<{
      id: string;
      user_id: string;
      tenant_id: string | null;
      expires_at: string;
      used_at: string | null;
    }>(
      `SELECT id, user_id, tenant_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = $1 FOR UPDATE`,
      [tokenHash]
    );

    const row = res.rows[0];
    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
      throw new BadRequestError('Reset token is invalid or expired');
    }

    await client.query(
      `UPDATE app_users SET password_hash = $1, must_change_password = FALSE, failed_login_attempts = 0, locked_until = NULL WHERE id = $2`,
      [newHash, row.user_id]
    );
    await client.query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1`, [row.id]);
    await client.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [row.user_id]);

    await writeAuditLog(client, {
      tenantId: row.tenant_id,
      actorUserId: row.user_id,
      actorUsername: null,
      actorScope: row.tenant_id ? 'tenant_user' : 'super_admin',
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'app_user',
      entityId: row.user_id,
      summary: 'Password reset completed via reset token',
      ipAddress: meta.ipAddress
    });
  });
}
