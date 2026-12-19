import type { PoolClient } from 'pg';

export interface AuditLogInput {
  tenantId: string | null;
  actorUserId: string | null;
  actorUsername: string | null;
  actorScope: 'super_admin' | 'tenant_user' | 'system';
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function writeAuditLog(client: PoolClient, input: AuditLogInput): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (
      tenant_id, actor_user_id, actor_username, actor_scope,
      action, entity_type, entity_id, summary, metadata, ip_address, user_agent
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)`,
    [
      input.tenantId,
      input.actorUserId,
      input.actorUsername,
      input.actorScope,
      input.action,
      input.entityType,
      input.entityId ?? null,
      input.summary,
      JSON.stringify(input.metadata ?? {}),
      input.ipAddress ?? null,
      input.userAgent ?? null
    ]
  );
}
