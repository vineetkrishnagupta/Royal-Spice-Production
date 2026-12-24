import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { env } from '../../config/env.js';
import { BadRequestError } from '../../utils/errors.js';

const WEBSITE_MEDIA_MIMES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico'
};

function getSupabaseClient() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function sanitizeSvgBuffer(buf: Buffer): Buffer {
  let svg = buf.toString('utf-8');
  svg = svg.replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '');
  svg = svg.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  svg = svg.replace(/javascript\s*:/gi, '');
  return Buffer.from(svg, 'utf-8');
}

export async function storeWebsiteMediaFile(opts: {
  file: Express.Multer.File;
  maxSizeMb?: number;
}): Promise<{
  mediaId: string;
  storageProvider: 'supabase' | 'local';
  storageBucket: string | null;
  storagePath: string;
  publicUrl: string;
  sizeBytes: number;
}> {
  const ext = WEBSITE_MEDIA_MIMES[opts.file.mimetype];
  if (!ext) {
    throw new BadRequestError(
      'Unsupported file format. Allowed: PNG, JPG, JPEG, WebP, GIF, SVG, ICO'
    );
  }
  const maxBytes = (opts.maxSizeMb ?? 8) * 1024 * 1024;
  if (opts.file.size > maxBytes) {
    throw new BadRequestError(`File exceeds maximum size of ${opts.maxSizeMb ?? 8} MB`);
  }

  const mediaId = crypto.randomUUID();
  const relPath = `website/${mediaId}.${ext}`;
  const bufferToWrite =
    opts.file.mimetype === 'image/svg+xml' ? sanitizeSvgBuffer(opts.file.buffer) : opts.file.buffer;

  const baseApi = env.PUBLIC_API_URL ? env.PUBLIC_API_URL.replace(/\/+$/, '') : '';
  const fallbackProxyUrl = `${baseApi}/api/v1/public/website/media/${mediaId}/content`;

  const supabase = getSupabaseClient();
  if (supabase) {
    const bucket = env.SUPABASE_STORAGE_BUCKET || 'restaurant-assets';
    const { error } = await supabase.storage.from(bucket).upload(relPath, bufferToWrite, {
      contentType: opts.file.mimetype,
      upsert: true
    });
    if (!error) {
      const { data: pubData } = supabase.storage.from(bucket).getPublicUrl(relPath);
      const url = pubData?.publicUrl || fallbackProxyUrl;
      return {
        mediaId,
        storageProvider: 'supabase',
        storageBucket: bucket,
        storagePath: relPath,
        publicUrl: url,
        sizeBytes: bufferToWrite.length
      };
    }
  }

  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_LOCAL_DIR || './uploads');
  const fullPath = path.join(uploadRoot, relPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, bufferToWrite);

  return {
    mediaId,
    storageProvider: 'local',
    storageBucket: null,
    storagePath: relPath,
    publicUrl: fallbackProxyUrl,
    sizeBytes: bufferToWrite.length
  };
}

export async function readWebsiteLocalFile(storagePath: string): Promise<Buffer> {
  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_LOCAL_DIR || './uploads');
  const resolved = path.resolve(uploadRoot, storagePath);
  if (!resolved.startsWith(uploadRoot + path.sep)) {
    throw new BadRequestError('Invalid media storage path');
  }
  return fs.readFile(resolved);
}

/**
 * Triggers Next.js On-Demand ISR cache revalidation when Super Admin updates Website CMS data.
 * Fails silently if WEBSITE_REVALIDATE_URL is not configured or Next.js server is offline.
 */
export function triggerWebsiteRevalidation(tags: string[] = ['website-cms']): void {
  const targetUrl =
    env.WEBSITE_REVALIDATE_URL ||
    (env.WEBSITE_URL ? `${env.WEBSITE_URL.replace(/\/+$/, '')}/api/revalidate` : '');
  if (!targetUrl) return;

  const secret = env.WEBSITE_REVALIDATE_SECRET || '';
  void fetch(targetUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(secret ? { 'x-revalidate-secret': secret } : {})
    },
    body: JSON.stringify({ tags }),
    signal: AbortSignal.timeout(2500)
  }).catch(() => undefined);
}
