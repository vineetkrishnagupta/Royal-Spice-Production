import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { pool, withAuthBypassContext } from '../db/pool.js';
import { runMigrations } from '../db/migrate.js';
import { seedSuperAdmin } from '../db/seedSuperAdmin.js';

const app = createApp();

describe('Security, Lockout, Plan Limits & Secret Hygiene Tests', () => {
  beforeAll(async () => {
    await runMigrations(pool);
    await seedSuperAdmin();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('locks account after configured failed login attempts and rejects further guesses', async () => {
    const slug = `locktest-${Date.now().toString().slice(-6)}`;
    await request(app).post('/api/v1/auth/register').send({
      restaurantName: 'Lock Test Cafe',
      restaurantCode: slug,
      ownerName: 'Test Owner',
      username: 'owner',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      mobile: '9800001111',
      city: 'Pune',
      state: 'Maharashtra',
      acceptTerms: true
    });

    for (let i = 0; i < 5; i++) {
      const fail = await request(app).post('/api/v1/auth/login').send({
        loginType: 'restaurant',
        restaurantCode: slug,
        username: 'owner',
        password: 'WrongPassword'
      });
      expect(fail.status).toBe(401);
    }

    // 6th attempt even with CORRECT password must be locked
    const locked = await request(app).post('/api/v1/auth/login').send({
      loginType: 'restaurant',
      restaurantCode: slug,
      username: 'owner',
      password: 'Password@123'
    });
    expect(locked.status).toBe(401);
    expect(locked.body.error.message.toLowerCase()).toContain('locked');
  });

  it('enforces subscription plan limits and blocks expired subscriptions past grace period', async () => {
    const slug = `subtest-${Date.now().toString().slice(-6)}`;
    const reg = await request(app).post('/api/v1/auth/register').send({
      restaurantName: 'Sub Limit Bistro',
      restaurantCode: slug,
      ownerName: 'Sub Owner',
      username: 'owner',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      mobile: '9800002222',
      city: 'Delhi',
      state: 'Delhi',
      acceptTerms: true
    });
    const token = reg.body.data.accessToken;
    const tenantId = reg.body.data.session.tenantId;

    // Force subscription expired past grace period in DB
    await withAuthBypassContext(async (client) => {
      await client.query(
        `UPDATE tenant_subscriptions
         SET status = 'expired', expires_at = NOW() - INTERVAL '10 days', grace_ends_at = NOW() - INTERVAL '3 days'
         WHERE tenant_id = $1`,
        [tenantId]
      );
    });

    // POS table creation is blocked by backend
    const blockedTable = await request(app)
      .post('/api/v1/tables')
      .set('Authorization', `Bearer ${token}`)
      .send({ tableNumber: 'T1', capacity: 4 });
    expect(blockedTable.status).toBe(403);
    expect(blockedTable.body.error.code).toBe('SUBSCRIPTION_EXPIRED');

    // Subscription view page remains accessible so owner can see expiry
    const subView = await request(app)
      .get('/api/v1/subscriptions/current')
      .set('Authorization', `Bearer ${token}`);
    expect(subView.status).toBe(200);
  });

  it('does not expose secrets in config.json or React client source/bundle and never uses Supabase Auth', () => {
    const backendRoot = path.resolve(import.meta.dirname, '../..');
    const workspaceRoot = path.resolve(backendRoot, '..');
    const configContent = fs.readFileSync(path.join(backendRoot, 'config.json'), 'utf-8');
    expect(configContent).not.toMatch(/service_role|jwtSecret|jwt_secret|db_password|DATABASE_URL|SUPABASE_SERVICE_ROLE_KEY/i);

    // Scan both standalone frontend source directories for forbidden references
    const frontendDirs = [
      path.join(workspaceRoot, 'fooder/src'),
      path.join(workspaceRoot, 'superadmin/src')
    ].filter((d) => fs.existsSync(d));

    const files: string[] = [];
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) files.push(full);
      }
    }
    frontendDirs.forEach(walk);

    for (const f of files) {
      const content = fs.readFileSync(f, 'utf-8');
      expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(content).not.toContain('JWT_ACCESS_SECRET');
      expect(content).not.toContain('@supabase/supabase-js');
      expect(content).not.toMatch(/\blocalStorage\s*[.[]/);
      expect(content).not.toMatch(/\bsessionStorage\s*[.[]/);
    }
  });
});
