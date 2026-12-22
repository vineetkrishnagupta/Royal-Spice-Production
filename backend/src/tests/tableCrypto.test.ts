import { describe, expect, it } from 'vitest';
import { decryptTableToken, encryptTableToken } from '../utils/tableCrypto.js';

describe('Encrypted Table ID & QR Token Crypto', () => {
  it('encrypts and decrypts table identity securely with AES-256-GCM', () => {
    const tenantId = '11111111-1111-1111-1111-111111111111';
    const tableId = '22222222-2222-2222-2222-222222222222';
    const tokenA = encryptTableToken(tenantId, tableId);
    const tokenB = encryptTableToken(tenantId, tableId);

    expect(tokenA.startsWith('etbl_')).toBe(true);
    expect(tokenA.length).toBeLessThanOrEqual(140);
    expect(tokenA).not.toBe(tokenB); // fresh random IV per generation
    expect(decryptTableToken(tokenA)).toEqual({ tenantId, tableId });
    expect(decryptTableToken(tokenB)).toEqual({ tenantId, tableId });
    expect(decryptTableToken(`${tokenA}tamper`)).toBeNull();
    expect(decryptTableToken('plain-id')).toBeNull();
  });
});
