import pg, { type PoolClient } from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ssl: env.DATABASE_SSL ? { rejectUnauthorized: false } : undefined,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  query_timeout: 30000
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL idle client error:', err);
});

async function runInTransaction<T>(
  setupFn: (client: PoolClient) => Promise<void>,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setupFn(client);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors after connection failure
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Executes queries inside a transaction pinned to a single authenticated tenant.
 * Enforces PostgreSQL RLS via app.current_tenant_id.
 */
export async function withTenantContext<T>(
  tenantId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return runInTransaction(async (client) => {
    await client.query(
      `SELECT
        set_config('app.current_tenant_id', $1, true),
        set_config('app.user_scope', 'tenant_user', true),
        set_config('app.rls_bypass', 'false', true)`,
      [tenantId]
    );
  }, fn);
}

/**
 * Executes queries as Super Admin. Note: RLS permits Super Admin inspection
 * on platform tables and SELECT inspection on tenant operational tables while
 * tenant routes remain strictly blocked from Super Admin tokens.
 */
export async function withSuperAdminContext<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return runInTransaction(async (client) => {
    await client.query(
      `SELECT
        set_config('app.current_tenant_id', '', true),
        set_config('app.user_scope', 'super_admin', true),
        set_config('app.rls_bypass', 'false', true)`
    );
  }, fn);
}

export async function runInSavepoint<T>(
  client: PoolClient,
  name: string,
  fn: () => Promise<T>
): Promise<T> {
  const safeName = name.replace(/[^a-zA-Z0-9_]/g, '_') || 'sp';
  await client.query(`SAVEPOINT ${safeName}`);
  try {
    const result = await fn();
    await client.query(`RELEASE SAVEPOINT ${safeName}`);
    return result;
  } catch (error) {
    try {
      await client.query(`ROLLBACK TO SAVEPOINT ${safeName}`);
      await client.query(`RELEASE SAVEPOINT ${safeName}`);
    } catch {
      // ignore if outer connection/tx already aborted
    }
    throw error;
  }
}

/**
 * Restricted bypass context used ONLY by authentication lookups, registration,
 * refresh token rotation, and database CLI seeding. Never use for POS business logic.
 */
export async function withAuthBypassContext<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return runInTransaction(async (client) => {
    await client.query(
      `SELECT
        set_config('app.current_tenant_id', '', true),
        set_config('app.user_scope', '', true),
        set_config('app.rls_bypass', 'true', true)`
    );
  }, fn);
}
