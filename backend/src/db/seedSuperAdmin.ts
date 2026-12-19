import path from 'node:path';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { withAuthBypassContext } from './pool.js';

export async function seedSuperAdmin(): Promise<{ created: boolean; username: string }> {
  const username = env.SUPER_ADMIN_USERNAME.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(env.SUPER_ADMIN_PASSWORD, 12);

  return withAuthBypassContext(async (client) => {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM app_users WHERE tenant_id IS NULL AND LOWER(username) = $1 AND archived_at IS NULL`,
      [username]
    );

    if (existing.rowCount && existing.rowCount > 0) {
      return { created: false, username };
    }

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO app_users (
        tenant_id, branch_id, user_scope, username, full_name, email, password_hash, is_active
      ) VALUES (NULL, NULL, 'super_admin', $1, $2, $3, $4, TRUE)
      RETURNING id`,
      [username, env.SUPER_ADMIN_FULL_NAME, env.SUPER_ADMIN_EMAIL || null, passwordHash]
    );

    await client.query(
      `INSERT INTO audit_logs (
        tenant_id, actor_user_id, actor_username, actor_scope, action, entity_type, entity_id, summary
      ) VALUES (NULL, $1, $2, 'super_admin', 'SUPER_ADMIN_SEEDED', 'app_user', $1, $3)`,
      [inserted.rows[0].id, username, `Initial Super Admin "${username}" seeded via CLI`]
    );

    return { created: true, username };
  });
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  seedSuperAdmin()
    .then((res) => {
      console.log(res.created ? `Seeded Super Admin: ${res.username}` : `Super Admin "${res.username}" already exists.`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed Super Admin error:', err);
      process.exit(1);
    });
}
