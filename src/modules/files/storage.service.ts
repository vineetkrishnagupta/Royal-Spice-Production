import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import jwt from 'jsonwebtoken';
import { loadAppConfig } from '../../config/config.js';
import { env } from '../../config/env.js';
import { BadRequestError } from '../../utils/errors.js';

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp'
};

function getSupabaseStorageClient() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  // Used strictly for server-side Supabase Storage object uploads; NEVER Supabase Auth.
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

export function signFileAccessToken(fileId: string, tenantId: string): string {
  return jwt.sign({ fileId, tenantId, purpose: 'file_access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: '7d'
  });
}

export function verifyFileAccessToken(token: string): { fileId: string; tenantId: string } | null {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
      fileId?: string;
      tenantId?: string;
      purpose?: string;
    };
    if (payload.purpose === 'file_access' && payload.fileId && payload.tenantId) {
      return { fileId: payload.fileId, tenantId: payload.tenantId };
    }
    return null;
  } catch {
    return null;
  }
}

export async function storeUploadedImage(opts: {
  tenantId: string;
  entityType: 'logo' | 'menu_item' | 'staff_photo' | 'other';
  file: Express.Multer.File;
  maxSizeMb: number;
}): Promise<{
  fileId: string;
  storageProvider: 'supabase' | 'local';
  storageBucket: string | null;
  storagePath: string;
  publicUrl: string;
}> {
  const cfg = loadAppConfig();
  if (!cfg.uploads.allowedMimeTypes.includes(opts.file.mimetype)) {
    throw new BadRequestError(`Unsupported file type. Allowed: ${cfg.uploads.allowedMimeTypes.join(', ')}`);
  }

  const maxBytes = opts.maxSizeMb * 1024 * 1024;
  if (opts.file.size > maxBytes) {
    throw new BadRequestError(`File exceeds maximum size of ${opts.maxSizeMb} MB`);
  }

  const ext = MIME_TO_EXT[opts.file.mimetype] || 'bin';
  const fileId = crypto.randomUUID();
  const relPath = `${opts.tenantId}/${opts.entityType}/${fileId}.${ext}`;

  const supabase = getSupabaseStorageClient();
  if (supabase) {
    const bucket = env.SUPABASE_STORAGE_BUCKET || 'restaurant-assets';
    const { error } = await supabase.storage.from(bucket).upload(relPath, opts.file.buffer, {
      contentType: opts.file.mimetype,
      upsert: true
    });
    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }
    const { data: signed, error: signErr } = await supabase.storage
      .from(bucket)
      .createSignedUrl(relPath, 60 * 60 * 24 * 365);

    const url =
      !signErr && signed?.signedUrl
        ? signed.signedUrl
        : `/api/v1/files/${fileId}/content?token=${encodeURIComponent(signFileAccessToken(fileId, opts.tenantId))}`;

    return {
      fileId,
      storageProvider: 'supabase',
      storageBucket: bucket,
      storagePath: relPath,
      publicUrl: url
    };
  }

  // Local disk fallback
  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_LOCAL_DIR || './uploads');
  const fullPath = path.join(uploadRoot, relPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, opts.file.buffer);

  const token = signFileAccessToken(fileId, opts.tenantId);
  const baseUrl = env.PUBLIC_API_URL ? env.PUBLIC_API_URL.replace(/\/+$/, '') : '';
  return {
    fileId,
    storageProvider: 'local',
    storageBucket: null,
    storagePath: relPath,
    publicUrl: `${baseUrl}/api/v1/files/${fileId}/content?token=${encodeURIComponent(token)}`
  };
}

export async function readLocalUploadedFile(storagePath: string): Promise<Buffer> {
  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_LOCAL_DIR || './uploads');
  const resolved = path.resolve(uploadRoot, storagePath);
  if (!resolved.startsWith(uploadRoot + path.sep)) {
    throw new BadRequestError('Invalid file path');
  }
  return fs.readFile(resolved);
}
