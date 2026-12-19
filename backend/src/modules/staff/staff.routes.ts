import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { loadAppConfig } from '../../config/config.js';
import {
  authenticate,
  requireActiveSubscription,
  requirePermission,
  requireTenantUser,
  withReqTenant
} from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { writeAuditLog } from '../../utils/audit.js';
import {
  buildCsv,
  extractCsvTextFromUpload,
  parseBoolCsv,
  parseCsv,
  pickCsvField,
  uploadCsv
} from '../../utils/csv.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { parsePagination } from '../../utils/pagination.js';

export const staffRouter = Router();
const cfg = loadAppConfig();

staffRouter.use(authenticate, requireTenantUser);

staffRouter.get('/users', requirePermission('staff:view', 'staff:manage'), async (req, res, next) => {
  try {
    const { page, limit, offset, search } = parsePagination(req.query as Record<string, unknown>);
    const data = await withReqTenant(req, async (client) => {
      const params: unknown[] = [req.auth!.tenantId];
      let where = `u.tenant_id = $1 AND u.user_scope = 'tenant_user' AND u.archived_at IS NULL`;
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (u.username ILIKE $${params.length} OR u.full_name ILIKE $${params.length} OR u.mobile ILIKE $${params.length})`;
      }

      const countRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM app_users u WHERE ${where}`,
        params
      );

      params.push(limit, offset);
      const usersRes = await client.query(
        `SELECT u.id, u.username, u.full_name, u.mobile, u.email, u.branch_id,
                u.is_active, u.must_change_password, u.last_login_at, u.created_at,
                b.name AS branch_name,
                COALESCE(
                  json_agg(json_build_object('id', r.id, 'slug', r.slug, 'name', r.name))
                  FILTER (WHERE r.id IS NOT NULL), '[]'
                ) AS roles
         FROM app_users u
         LEFT JOIN branches b ON b.id = u.branch_id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         WHERE ${where}
         GROUP BY u.id, b.name
         ORDER BY u.created_at ASC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      return {
        items: usersRes.rows,
        total: Number(countRes.rows[0].cnt),
        page,
        limit
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

const STAFF_CSV_HEADERS = [
  'username',
  'full_name',
  'mobile',
  'email',
  'role',
  'password',
  'is_active',
  'branch_code'
];

staffRouter.get(
  '/users/import-template',
  requirePermission('staff:view', 'staff:manage'),
  (_req, res) => {
    const csv = buildCsv(STAFF_CSV_HEADERS, [
      ['cashier_rahul', 'Rahul Sharma', '9876543210', 'rahul@example.com', 'cashier', 'Staff@123', 'true', ''],
      ['captain_amit', 'Amit Verma', '9876543211', '', 'captain', 'Staff@123', 'true', ''],
      ['chef_priya', 'Priya Nair', '9876543212', '', 'kitchen', 'Staff@123', 'true', '']
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="staff-import-template.csv"');
    res.send(csv);
  }
);

staffRouter.get(
  '/users/export',
  requirePermission('staff:view', 'staff:manage'),
  async (req, res, next) => {
    try {
      const rows = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `SELECT u.username, u.full_name, u.mobile, u.email, u.is_active,
                  b.code AS branch_code,
                  (
                    SELECT r2.slug
                    FROM user_roles ur2
                    JOIN roles r2 ON r2.id = ur2.role_id
                    WHERE ur2.user_id = u.id AND ur2.tenant_id = u.tenant_id
                    ORDER BY r2.created_at ASC
                    LIMIT 1
                  ) AS role_slug
           FROM app_users u
           LEFT JOIN branches b ON b.id = u.branch_id
           WHERE u.tenant_id = $1 AND u.user_scope = 'tenant_user' AND u.archived_at IS NULL
           ORDER BY u.created_at ASC`,
          [req.auth!.tenantId]
        );
        return r.rows;
      });

      // Never export passwords/hashes in CSV exports
      const csv = buildCsv(
        STAFF_CSV_HEADERS,
        rows.map((r) => [
          r.username,
          r.full_name,
          r.mobile ?? '',
          r.email ?? '',
          r.role_slug ?? 'cashier',
          '',
          r.is_active,
          r.branch_code ?? ''
        ])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="staff-users.csv"');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.post(
  '/users/import-csv',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  uploadCsv.single('file'),
  async (req, res, next) => {
    try {
      const csvText = extractCsvTextFromUpload(req.file, req.body?.csvText);
      const parsed = parseCsv(csvText);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        throw new BadRequestError('CSV must include a header row and at least one staff row');
      }
      if (parsed.rows.length > 100) {
        throw new BadRequestError('Maximum 100 staff accounts can be imported per CSV upload');
      }

      const updateExisting =
        String(req.query.updateExisting ?? req.body?.updateExisting ?? 'true').toLowerCase() !== 'false';

      const summary = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        const limit = req.auth!.subscription?.limits.users ?? 5;

        const ownerRes = await client.query<{ owner_user_id: string | null }>(
          `SELECT owner_user_id FROM tenants WHERE id = $1`,
          [tenantId]
        );
        const ownerUserId = ownerRes.rows[0]?.owner_user_id || null;

        const rolesRes = await client.query<{ id: string; slug: string; name: string }>(
          `SELECT id, slug, name FROM roles WHERE tenant_id = $1`,
          [tenantId]
        );
        const roleLookup = new Map<string, { id: string; slug: string }>();
        for (const r of rolesRes.rows) {
          roleLookup.set(r.slug.trim().toLowerCase(), { id: r.id, slug: r.slug });
          roleLookup.set(r.name.trim().toLowerCase(), { id: r.id, slug: r.slug });
        }

        const branchesRes = await client.query<{ id: string; code: string; name: string; is_default: boolean }>(
          `SELECT id, code, name, is_default FROM branches WHERE tenant_id = $1 AND archived_at IS NULL`,
          [tenantId]
        );
        const branchLookup = new Map<string, string>();
        let fallbackBranchId = req.auth!.branchId || null;
        for (const b of branchesRes.rows) {
          branchLookup.set(b.code.trim().toLowerCase(), b.id);
          branchLookup.set(b.name.trim().toLowerCase(), b.id);
          if (b.is_default || !fallbackBranchId) fallbackBranchId = b.id;
        }

        const usersRes = await client.query<{ id: string; username: string; is_active: boolean }>(
          `SELECT id, username, is_active FROM app_users WHERE tenant_id = $1 AND archived_at IS NULL`,
          [tenantId]
        );
        const existingByUsername = new Map<string, { id: string; isActive: boolean }>();
        let activeCount = 0;
        for (const u of usersRes.rows) {
          existingByUsername.set(u.username.trim().toLowerCase(), { id: u.id, isActive: u.is_active });
          if (u.is_active) activeCount++;
        }

        let created = 0;
        let updated = 0;
        let skipped = 0;
        const errors: Array<{ row: number; name: string; error: string }> = [];

        for (let idx = 0; idx < parsed.rows.length; idx++) {
          const rowNum = idx + 2;
          const raw = parsed.rows[idx];
          const usernameRaw = pickCsvField(raw, ['username', 'user_name', 'login']);
          const cleanUsername = usernameRaw.toLowerCase();
          const fullName = pickCsvField(raw, ['full_name', 'fullname', 'name', 'staff_name']);

          try {
            if (!cleanUsername || !/^[a-z0-9._-]+$/.test(cleanUsername) || cleanUsername.length < 3 || cleanUsername.length > 60) {
              throw new Error('Username must be 3-60 chars using letters, numbers, ., _, or -');
            }
            if (!fullName || fullName.length < 2 || fullName.length > 150) {
              throw new Error('Full name is required (2-150 chars)');
            }

            const mobile = pickCsvField(raw, ['mobile', 'phone', 'mobile_number']) || null;
            if (mobile && (mobile.length < 8 || mobile.length > 20)) {
              throw new Error(`Invalid mobile "${mobile}" (8-20 chars)`);
            }
            const email = pickCsvField(raw, ['email', 'email_address']) || null;
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
              throw new Error(`Invalid email "${email}"`);
            }

            const roleStr = pickCsvField(raw, ['role', 'role_slug', 'role_name']);
            if (!roleStr) {
              throw new Error('Role is required (e.g. manager, cashier, captain, kitchen)');
            }
            const matchedRole = roleLookup.get(roleStr.toLowerCase());
            if (!matchedRole) {
              throw new Error(`Unknown role "${roleStr}"`);
            }

            const branchStr = pickCsvField(raw, ['branch_code', 'branch', 'branch_name']);
            let targetBranchId = fallbackBranchId;
            if (branchStr) {
              const foundBr = branchLookup.get(branchStr.toLowerCase());
              if (!foundBr) {
                throw new Error(`Branch "${branchStr}" not found`);
              }
              targetBranchId = foundBr;
            }

            const isActive = parseBoolCsv(pickCsvField(raw, ['is_active', 'active', 'status']), true);
            const passwordRaw = pickCsvField(raw, ['password', 'pass']);

            const existing = existingByUsername.get(cleanUsername);
            if (existing) {
              if (!updateExisting) {
                skipped++;
                continue;
              }
              if (ownerUserId && existing.id === ownerUserId && !isActive) {
                throw new Error('Cannot deactivate primary restaurant owner account');
              }
              if (!existing.isActive && isActive && activeCount >= limit) {
                throw new Error(`Plan user limit reached (${limit} active staff)`);
              }
              if (passwordRaw && passwordRaw.length < cfg.auth.minPasswordLength) {
                throw new Error(`Password must be at least ${cfg.auth.minPasswordLength} characters`);
              }

              const passwordHash = passwordRaw ? await bcrypt.hash(passwordRaw, 12) : null;
              await client.query(
                `UPDATE app_users
                 SET full_name = $1,
                     mobile = COALESCE($2, mobile),
                     email = COALESCE($3, email),
                     branch_id = $4,
                     is_active = $5,
                     password_hash = COALESCE($6, password_hash)
                 WHERE id = $7 AND tenant_id = $8`,
                [fullName, mobile, email, targetBranchId, isActive, passwordHash, existing.id, tenantId]
              );

              await client.query(`DELETE FROM user_roles WHERE user_id = $1 AND tenant_id = $2`, [
                existing.id,
                tenantId
              ]);
              await client.query(
                `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
                [tenantId, existing.id, matchedRole.id, targetBranchId]
              );

              if (existing.isActive && !isActive) {
                activeCount--;
                await client.query(
                  `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
                  [existing.id]
                );
              } else if (!existing.isActive && isActive) {
                activeCount++;
              }
              existingByUsername.set(cleanUsername, { id: existing.id, isActive });
              updated++;
            } else {
              if (!passwordRaw || passwordRaw.length < cfg.auth.minPasswordLength) {
                throw new Error(`Password (min ${cfg.auth.minPasswordLength} chars) is required for new staff`);
              }
              if (isActive && activeCount >= limit) {
                throw new Error(`Plan user limit reached (${limit} active staff)`);
              }

              const passwordHash = await bcrypt.hash(passwordRaw, 12);
              const uRes = await client.query<{ id: string }>(
                `INSERT INTO app_users (
                  tenant_id, branch_id, user_scope, username, full_name, mobile, email, password_hash, is_active
                ) VALUES ($1, $2, 'tenant_user', $3, $4, $5, $6, $7, $8)
                RETURNING id`,
                [tenantId, targetBranchId, cleanUsername, fullName, mobile, email, passwordHash, isActive]
              );
              const newId = uRes.rows[0].id;
              await client.query(
                `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
                [tenantId, newId, matchedRole.id, targetBranchId]
              );
              existingByUsername.set(cleanUsername, { id: newId, isActive });
              if (isActive) activeCount++;
              created++;
            }
          } catch (rowErr) {
            errors.push({
              row: rowNum,
              name: usernameRaw || fullName || `Row ${rowNum}`,
              error: rowErr instanceof Error ? rowErr.message : 'Invalid row'
            });
          }
        }

        await writeAuditLog(client, {
          tenantId,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_CSV_IMPORTED',
          entityType: 'app_user',
          summary: `Staff CSV import: ${created} created, ${updated} updated, ${skipped} skipped, ${errors.length} error(s)`,
          ipAddress: req.ip
        });

        return {
          totalRows: parsed.rows.length,
          created,
          updated,
          skipped,
          errors
        };
      });

      res.json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }
);

const CreateStaffSchema = z.object({
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid username characters')
    .min(3)
    .max(60),
  fullName: z.string().trim().min(2).max(150),
  mobile: z.string().trim().min(8).max(20).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  password: z.string().min(cfg.auth.minPasswordLength).max(128),
  roleId: z.string().uuid(),
  branchId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().optional().default(true)
});

staffRouter.post(
  '/users',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(CreateStaffSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const cleanUsername = b.username.toLowerCase();
      const passwordHash = await bcrypt.hash(b.password, 12);

      const user = await withReqTenant(req, async (client) => {
        const countRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM app_users WHERE tenant_id = $1 AND is_active = TRUE AND archived_at IS NULL`,
          [req.auth!.tenantId]
        );
        const activeCount = Number(countRes.rows[0].cnt);
        const limit = req.auth!.subscription?.limits.users ?? 5;
        if (activeCount >= limit) {
          throw new ForbiddenError(
            `Plan user limit reached (${limit} active staff). Upgrade your plan to add more staff.`,
            'PLAN_LIMIT_REACHED'
          );
        }

        const existing = await client.query(
          `SELECT id FROM app_users WHERE tenant_id = $1 AND LOWER(username) = $2 AND archived_at IS NULL`,
          [req.auth!.tenantId, cleanUsername]
        );
        if (existing.rowCount && existing.rowCount > 0) {
          throw new ConflictError(`Username "${cleanUsername}" already exists in this restaurant`);
        }

        const roleRes = await client.query<{ id: string; slug: string }>(
          `SELECT id, slug FROM roles WHERE id = $1 AND tenant_id = $2`,
          [b.roleId, req.auth!.tenantId]
        );
        if (!roleRes.rows[0]) {
          throw new BadRequestError('Invalid role selected');
        }

        let branchId = b.branchId || req.auth!.branchId;
        if (!branchId) {
          const br = await client.query<{ id: string }>(
            `SELECT id FROM branches WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY is_default DESC LIMIT 1`,
            [req.auth!.tenantId]
          );
          branchId = br.rows[0]?.id ?? null;
        }

        const uRes = await client.query(
          `INSERT INTO app_users (
            tenant_id, branch_id, user_scope, username, full_name, mobile, email, password_hash, is_active
          ) VALUES ($1, $2, 'tenant_user', $3, $4, $5, $6, $7, $8)
          RETURNING id, username, full_name, mobile, email, branch_id, is_active, created_at`,
          [
            req.auth!.tenantId,
            branchId,
            cleanUsername,
            b.fullName,
            b.mobile ?? null,
            b.email || null,
            passwordHash,
            b.isActive
          ]
        );

        await client.query(
          `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
          [req.auth!.tenantId, uRes.rows[0].id, b.roleId, branchId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_CREATED',
          entityType: 'app_user',
          entityId: uRes.rows[0].id,
          summary: `Created staff account "${cleanUsername}" (${roleRes.rows[0].slug})`,
          ipAddress: req.ip
        });

        return uRes.rows[0];
      });

      res.status(201).json({ success: true, data: user });
    } catch (err) {
      next(err);
    }
  }
);

const UpdateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  mobile: z.string().trim().min(8).max(20).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  branchId: z.string().uuid().optional().nullable(),
  roleId: z.string().uuid().optional(),
  isActive: z.boolean().optional()
});

staffRouter.patch(
  '/users/:id',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(UpdateStaffSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withReqTenant(req, async (client) => {
        const targetRes = await client.query<{ id: string; username: string; is_active: boolean }>(
          `SELECT id, username, is_active FROM app_users WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!targetRes.rows[0]) throw new NotFoundError('Staff user not found');

        if (b.isActive === false) {
          // Ensure we do not deactivate the tenant owner or last active owner
          const ownerCheck = await client.query<{ owner_user_id: string }>(
            `SELECT owner_user_id FROM tenants WHERE id = $1`,
            [req.auth!.tenantId]
          );
          if (ownerCheck.rows[0]?.owner_user_id === req.params.id) {
            throw new BadRequestError('Cannot deactivate the primary restaurant owner account');
          }
        }

        const r = await client.query(
          `UPDATE app_users
           SET full_name = COALESCE($1, full_name),
               mobile = COALESCE($2, mobile),
               email = COALESCE($3, email),
               branch_id = COALESCE($4, branch_id),
               is_active = COALESCE($5, is_active)
           WHERE id = $6 AND tenant_id = $7
           RETURNING id, username, full_name, mobile, email, branch_id, is_active`,
          [
            b.fullName ?? null,
            b.mobile === undefined ? null : b.mobile,
            b.email === '' ? null : (b.email ?? null),
            b.branchId === undefined ? null : b.branchId,
            b.isActive ?? null,
            req.params.id,
            req.auth!.tenantId
          ]
        );

        if (b.roleId) {
          const roleRes = await client.query(`SELECT id FROM roles WHERE id = $1 AND tenant_id = $2`, [
            b.roleId,
            req.auth!.tenantId
          ]);
          if (!roleRes.rows[0]) throw new BadRequestError('Invalid role selected');
          await client.query(`DELETE FROM user_roles WHERE user_id = $1 AND tenant_id = $2`, [
            req.params.id,
            req.auth!.tenantId
          ]);
          await client.query(
            `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
            [req.auth!.tenantId, req.params.id, b.roleId, r.rows[0].branch_id]
          );
        }

        if (b.isActive === false) {
          await client.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
            req.params.id
          ]);
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_UPDATED',
          entityType: 'app_user',
          entityId: String(req.params.id),
          summary: `Updated staff account "${targetRes.rows[0].username}"`,
          ipAddress: req.ip
        });

        return r.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

const ResetStaffPasswordSchema = z.object({
  newPassword: z.string().min(cfg.auth.minPasswordLength).max(128),
  mustChangePassword: z.boolean().optional().default(true)
});

staffRouter.post(
  '/users/:id/reset-password',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(ResetStaffPasswordSchema),
  async (req, res, next) => {
    try {
      const hash = await bcrypt.hash(req.body.newPassword, 12);
      await withReqTenant(req, async (client) => {
        const uRes = await client.query<{ id: string; username: string }>(
          `SELECT id, username FROM app_users WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!uRes.rows[0]) throw new NotFoundError('Staff user not found');

        await client.query(
          `UPDATE app_users
           SET password_hash = $1, must_change_password = $2, failed_login_attempts = 0, locked_until = NULL
           WHERE id = $3 AND tenant_id = $4`,
          [hash, req.body.mustChangePassword, req.params.id, req.auth!.tenantId]
        );
        await client.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
          req.params.id
        ]);

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'STAFF_PASSWORD_RESET',
          entityType: 'app_user',
          entityId: String(req.params.id),
          summary: `Reset password for staff user "${uRes.rows[0].username}"`,
          ipAddress: req.ip
        });
      });
      res.json({ success: true, data: { reset: true } });
    } catch (err) {
      next(err);
    }
  }
);

// Roles & Configurable Permissions
staffRouter.get('/roles', requirePermission('staff:view', 'staff:manage'), async (req, res, next) => {
  try {
    const data = await withReqTenant(req, async (client) => {
      const rolesRes = await client.query(
        `SELECT r.id, r.name, r.slug, r.description, r.is_system, r.max_discount_percent, r.max_discount_amount,
                COALESCE(array_agg(p.code ORDER BY p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
         FROM roles r
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
         WHERE r.tenant_id = $1
         GROUP BY r.id
         ORDER BY r.created_at ASC`,
        [req.auth!.tenantId]
      );
      const permsRes = await client.query(
        `SELECT id, code, module, name, description FROM permissions ORDER BY module ASC, code ASC`
      );
      return {
        roles: rolesRes.rows,
        allPermissions: permsRes.rows
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

const CreateRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  maxDiscountPercent: z.coerce.number().min(0).max(100).default(0),
  maxDiscountAmount: z.coerce.number().min(0).optional().nullable(),
  permissionCodes: z.array(z.string()).min(1)
});

staffRouter.post(
  '/roles',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(CreateRoleSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const slug = b.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

      const role = await withReqTenant(req, async (client) => {
        const rRes = await client.query(
          `INSERT INTO roles (tenant_id, name, slug, description, is_system, max_discount_percent, max_discount_amount)
           VALUES ($1, $2, $3, $4, FALSE, $5, $6) RETURNING *`,
          [req.auth!.tenantId, b.name, slug, b.description ?? null, b.maxDiscountPercent, b.maxDiscountAmount ?? null]
        );
        const roleId = rRes.rows[0].id;

        await client.query(
          `INSERT INTO role_permissions (role_id, permission_id)
           SELECT $1, id FROM permissions WHERE code = ANY($2::text[])`,
          [roleId, b.permissionCodes]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ROLE_CREATED',
          entityType: 'role',
          entityId: roleId,
          summary: `Created custom role "${b.name}"`,
          ipAddress: req.ip
        });

        return rRes.rows[0];
      });
      res.status(201).json({ success: true, data: role });
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.patch(
  '/roles/:id',
  requireActiveSubscription,
  requirePermission('staff:manage'),
  validateBody(CreateRoleSchema.partial()),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withReqTenant(req, async (client) => {
        const existing = await client.query<{ id: string; slug: string; name: string }>(
          `SELECT id, slug, name FROM roles WHERE id = $1 AND tenant_id = $2`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!existing.rows[0]) throw new NotFoundError('Role not found');

        const rRes = await client.query(
          `UPDATE roles
           SET name = COALESCE($1, name),
               description = COALESCE($2, description),
               max_discount_percent = COALESCE($3, max_discount_percent),
               max_discount_amount = $4
           WHERE id = $5 AND tenant_id = $6 RETURNING *`,
          [
            b.name ?? null,
            b.description ?? null,
            b.maxDiscountPercent ?? null,
            b.maxDiscountAmount === undefined ? null : b.maxDiscountAmount,
            req.params.id,
            req.auth!.tenantId
          ]
        );

        if (b.permissionCodes) {
          if (existing.rows[0].slug === 'owner') {
            throw new BadRequestError('Owner role always retains full permissions');
          }
          await client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [req.params.id]);
          await client.query(
            `INSERT INTO role_permissions (role_id, permission_id)
             SELECT $1, id FROM permissions WHERE code = ANY($2::text[])`,
            [req.params.id, b.permissionCodes]
          );
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'ROLE_UPDATED',
          entityType: 'role',
          entityId: String(req.params.id),
          summary: `Updated permissions/limits for role "${rRes.rows[0].name}"`,
          ipAddress: req.ip
        });

        return rRes.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);
