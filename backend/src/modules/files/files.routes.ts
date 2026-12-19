import { Router } from 'express';
import { withAuthBypassContext, withTenantContext } from '../../db/pool.js';
import { REFRESH_COOKIE_NAME, hashToken, verifyAccessToken } from '../auth/auth.tokens.js';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../../utils/errors.js';
import { readLocalUploadedFile, verifyFileAccessToken } from './storage.service.js';

export const filesRouter = Router();

filesRouter.get('/:fileId/content', async (req, res, next) => {
  try {
    const fileId = String(req.params.fileId || '');
    const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;

    let authorizedTenantId: string | null = null;

    if (queryToken) {
      const verified = verifyFileAccessToken(queryToken);
      if (!verified || verified.fileId !== fileId) {
        throw new UnauthorizedError('Invalid or expired file token');
      }
      authorizedTenantId = verified.tenantId;
    } else if (req.headers.authorization?.startsWith('Bearer ')) {
      const decoded = verifyAccessToken(req.headers.authorization.slice(7).trim());
      authorizedTenantId = decoded.tenantId;
    } else if (req.cookies?.[REFRESH_COOKIE_NAME]) {
      const tokenHash = hashToken(req.cookies[REFRESH_COOKIE_NAME] as string);
      const row = await withAuthBypassContext(async (client) => {
        const r = await client.query<{ tenant_id: string | null }>(
          `SELECT tenant_id FROM refresh_tokens WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > NOW()`,
          [tokenHash]
        );
        return r.rows[0];
      });
      authorizedTenantId = row?.tenant_id ?? null;
    }

    if (!authorizedTenantId) {
      throw new UnauthorizedError('Authentication required to view file');
    }

    const fileRow = await withTenantContext(authorizedTenantId, async (client) => {
      const r = await client.query<{
        id: string;
        tenant_id: string;
        storage_provider: string;
        storage_path: string;
        mime_type: string;
        public_url: string | null;
      }>(
        `SELECT id, tenant_id, storage_provider, storage_path, mime_type, public_url
         FROM file_uploads WHERE id = $1 AND tenant_id = $2`,
        [fileId, authorizedTenantId]
      );
      return r.rows[0];
    });

    if (!fileRow) {
      throw new NotFoundError('File not found');
    }
    if (fileRow.tenant_id !== authorizedTenantId) {
      throw new ForbiddenError('Access denied');
    }

    if (fileRow.storage_provider === 'supabase' && fileRow.public_url) {
      res.redirect(fileRow.public_url);
      return;
    }

    const buf = await readLocalUploadedFile(fileRow.storage_path);
    res.setHeader('Content-Type', fileRow.mime_type);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(buf);
  } catch (err) {
    next(err);
  }
});
