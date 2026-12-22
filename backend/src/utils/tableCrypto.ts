import crypto from 'node:crypto';
import { env } from '../config/env.js';

function getTableEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(`table-qr:${env.JWT_ACCESS_SECRET}`).digest();
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function encodeIdentity(tenantId: string, tableId: string): Buffer {
  if (UUID_RE.test(tenantId) && UUID_RE.test(tableId)) {
    const tBytes = Buffer.from(tenantId.replace(/-/g, ''), 'hex');
    const idBytes = Buffer.from(tableId.replace(/-/g, ''), 'hex');
    return Buffer.concat([Buffer.from([0x01]), tBytes, idBytes]);
  }
  const utf8 = Buffer.from(`${tenantId}:${tableId}`, 'utf8');
  return Buffer.concat([Buffer.from([0x02]), utf8]);
}

function formatUuidBytes(bytes: Buffer): string {
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Encrypts tenant + table identity with AES-256-GCM into a compact URL-safe token (`etbl_...`).
 * Uses a fresh 96-bit IV on each generation so every table has a unique encrypted ID.
 */
export function encryptTableToken(tenantId: string, tableId: string): string {
  const key = getTableEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = encodeIdentity(tenantId, tableId);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const packed = Buffer.concat([iv, authTag, encrypted]).toString('base64url');
  return `etbl_${packed}`;
}

export function decryptTableToken(
  token: string
): { tenantId: string; tableId: string } | null {
  try {
    const clean = token.trim();
    if (!clean.startsWith('etbl_')) return null;
    const raw = Buffer.from(clean.slice(5), 'base64url');
    if (raw.length < 12 + 16 + 2) return null;
    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const key = getTableEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    if (decrypted[0] === 0x01 && decrypted.length === 33) {
      return {
        tenantId: formatUuidBytes(decrypted.subarray(1, 17)),
        tableId: formatUuidBytes(decrypted.subarray(17, 33))
      };
    }
    if (decrypted[0] === 0x02) {
      const str = decrypted.subarray(1).toString('utf8');
      const sep = str.indexOf(':');
      if (sep <= 0) return null;
      return { tenantId: str.slice(0, sep), tableId: str.slice(sep + 1) };
    }
    return null;
  } catch {
    return null;
  }
}
