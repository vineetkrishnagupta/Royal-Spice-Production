import crypto from 'node:crypto';
import type { Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { loadAppConfig } from '../../config/config.js';

export interface AccessTokenPayload {
  sub: string;
  scope: 'super_admin' | 'tenant_user';
  tenantId: string | null;
  username: string;
  jti: string;
}

export const REFRESH_COOKIE_NAME = 'vp_refresh_token';
export const SA_REFRESH_COOKIE_NAME = 'vp_sa_refresh_token';

export function getCookieNameForScope(scope: 'tenant_user' | 'super_admin' = 'tenant_user'): string {
  return scope === 'super_admin' ? SA_REFRESH_COOKIE_NAME : REFRESH_COOKIE_NAME;
}

export function signAccessToken(payload: Omit<AccessTokenPayload, 'jti'>): string {
  const cfg = loadAppConfig();
  const fullPayload: AccessTokenPayload = {
    ...payload,
    jti: crypto.randomUUID()
  };
  return jwt.sign(fullPayload, env.JWT_ACCESS_SECRET, {
    expiresIn: `${cfg.auth.accessTokenTtlMinutes}m`
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
}

export function generateOpaqueRefreshToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function setRefreshCookie(
  res: Response,
  rawToken: string,
  scope: 'tenant_user' | 'super_admin' = 'tenant_user'
): void {
  const cfg = loadAppConfig();
  const maxAgeMs = (env.REFRESH_TOKEN_EXPIRES_DAYS || cfg.auth.refreshTokenTtlDays) * 24 * 60 * 60 * 1000;
  res.cookie(getCookieNameForScope(scope), rawToken, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
    maxAge: maxAgeMs
  });
}

export function clearRefreshCookie(res: Response, scope?: 'tenant_user' | 'super_admin'): void {
  const baseOpts = {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth'
  };
  if (scope) {
    res.clearCookie(getCookieNameForScope(scope), baseOpts);
  } else {
    res.clearCookie(REFRESH_COOKIE_NAME, baseOpts);
    res.clearCookie(SA_REFRESH_COOKIE_NAME, baseOpts);
  }
}
