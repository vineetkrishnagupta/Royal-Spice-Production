import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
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
});
