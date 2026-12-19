import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, isCorsOriginAllowed, parseAllowedCorsOrigins } from '../app.js';
import { pool } from '../db/pool.js';

const app = createApp();

describe('Reliability, Observability & Security Header Quality Tests', () => {
  afterAll(async () => {
    await pool.end();
  });

  it('exposes liveness health endpoint with correlation ID and security headers', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(typeof res.body.data.uptimeSeconds).toBe('number');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('verifies PostgreSQL connectivity on readiness endpoint /api/v1/health/ready', async () => {
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ready');
    expect(res.body.data.db).toBe('connected');
  });

  it('echoes valid X-Request-Id, sanitizes invalid IDs, and includes requestId on errors', async () => {
    const validRes = await request(app)
      .get('/api/v1/nonexistent-endpoint')
      .set('X-Request-Id', 'pos-trace-12345');
    expect(validRes.status).toBe(404);
    expect(validRes.headers['x-request-id']).toBe('pos-trace-12345');
    expect(validRes.body.error.requestId).toBe('pos-trace-12345');

    const unsafeRes = await request(app)
      .get('/api/v1/nonexistent-endpoint')
      .set('X-Request-Id', '<script>alert(1)</script>');
    expect(unsafeRes.status).toBe(404);
    expect(unsafeRes.headers['x-request-id']).not.toContain('<script>');
    expect(unsafeRes.body.error.requestId).toBe(unsafeRes.headers['x-request-id']);
  });

  it('sets cacheable policy on public config and strict no-store policy on auth endpoints', async () => {
    const pubRes = await request(app).get('/api/v1/public/config');
    expect(pubRes.status).toBe(200);
    expect(pubRes.headers['cache-control']).toContain('public');

    const authRes = await request(app).post('/api/v1/auth/login').send({});
    expect(authRes.status).toBe(400);
    expect(authRes.headers['cache-control']).toContain('no-store');
    expect(authRes.headers['pragma']).toBe('no-cache');
  });

  it('allows configured CORS origins and rejects disallowed origins with 403', async () => {
    const allowedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const blockedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://untrusted.example');
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.error.code).toBe('CORS_ORIGIN_NOT_ALLOWED');
    expect(blockedRes.body.error.message).toContain('https://untrusted.example');

    // In development mode, any loopback host/port (e.g. Vite fallback 5175 or 127.0.0.1) is allowed;
    // in production mode, only normalized explicit CORS_ORIGIN entries are allowed.
    const parsed = parseAllowedCorsOrigins('http://localhost:5173/, http://localhost:5174');
    expect(parsed).toEqual(['http://localhost:5173', 'http://localhost:5174']);
    expect(isCorsOriginAllowed('http://localhost:5175', parsed, 'development')).toBe(true);
    expect(isCorsOriginAllowed('http://127.0.0.1:4173', parsed, 'development')).toBe(true);
    expect(isCorsOriginAllowed('http://localhost:5175', parsed, 'production')).toBe(false);
    expect(isCorsOriginAllowed('https://untrusted.example', parsed, 'development')).toBe(false);
  });
});
