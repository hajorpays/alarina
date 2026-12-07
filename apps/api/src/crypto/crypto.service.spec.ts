import { randomBytes } from 'node:crypto';
import type { AppConfig } from '../config/env';
import { CryptoService } from './crypto.service';

const config = {
  secrets: {
    lookupHmac: randomBytes(32),
    otpHmac: randomBytes(32),
    fieldEncryption: randomBytes(32),
    fieldKeys: new Map<string, Buffer>(),
    fieldKeyId: 'v1',
  },
} as AppConfig;

describe('CryptoService', () => {
  const crypto = new CryptoService(config);

  it('generates 6-digit OTPs', () => {
    for (let i = 0; i < 200; i++) expect(crypto.generateOtp()).toMatch(/^\d{6}$/);
  });

  it('generates unique URL-safe tokens with 256 bits of entropy', () => {
    const a = crypto.randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(crypto.randomToken()).not.toBe(a);
  });

  it('binds OTP hashes to the challenge', () => {
    const h1 = crypto.otpHash('challenge-1', '123456');
    expect(crypto.otpHash('challenge-1', '123456')).toBe(h1);
    expect(crypto.otpHash('challenge-2', '123456')).not.toBe(h1);
    expect(crypto.otpHash('challenge-1', '123457')).not.toBe(h1);
  });

  it('produces keyed lookup hashes that differ from plain SHA-256', () => {
    expect(crypto.lookupHash('+2348031234567')).not.toBe(crypto.sha256('+2348031234567'));
    const other = new CryptoService({
      secrets: { ...config.secrets, lookupHmac: randomBytes(32) },
    } as AppConfig);
    expect(other.lookupHash('+2348031234567')).not.toBe(crypto.lookupHash('+2348031234567'));
  });

  it('compares hex digests safely', () => {
    const h = crypto.sha256('x');
    expect(crypto.safeEqualHex(h, h)).toBe(true);
    expect(crypto.safeEqualHex(h, crypto.sha256('y'))).toBe(false);
    expect(crypto.safeEqualHex(h, 'abcd')).toBe(false);
    expect(crypto.safeEqualHex('', '')).toBe(false);
  });

  it('round-trips field encryption with random IVs', () => {
    const c1 = crypto.encrypt('+2348031234567');
    const c2 = crypto.encrypt('+2348031234567');
    expect(c1).not.toBe(c2);
    expect(c1).not.toContain('2348031234567');
    expect(crypto.decrypt(c1)).toBe('+2348031234567');
  });

  it('rejects tampered ciphertext', () => {
    const parts = crypto.encrypt('secret').split('.');
    const ct = Buffer.from(parts[3]!, 'base64url');
    ct[0] = ct[0]! ^ 0xff;
    parts[3] = ct.toString('base64url');
    expect(() => crypto.decrypt(parts.join('.'))).toThrow();
  });

  it('rejects truncated authentication tags', () => {
    const parts = crypto.encrypt('secret').split('.');
    for (const n of [1, 4, 12]) {
      const p = [...parts];
      p[2] = Buffer.from(parts[2]!, 'base64url').subarray(0, n).toString('base64url');
      expect(() => crypto.decrypt(p.join('.'))).toThrow();
    }
  });

  it('rejects ciphertext encrypted with another key', () => {
    const other = new CryptoService({
      secrets: { ...config.secrets, fieldEncryption: randomBytes(32) },
    } as AppConfig);
    expect(() => crypto.decrypt(other.encrypt('secret'))).toThrow();
  });

  describe('key rotation (ADR 0050)', () => {
    const k2 = randomBytes(32);
    const rotated = new CryptoService({ secrets: { ...config.secrets, fieldKeys: new Map([['k2', k2]]), fieldKeyId: 'k2' } } as AppConfig);

    it('writes with the current key, names it, and still reads values under the original key', () => {
      const old = crypto.encrypt('08031234567');
      expect(old.startsWith('v1.')).toBe(true);
      const fresh = rotated.encrypt('08031234567');
      expect(fresh.startsWith('v2.k2.')).toBe(true);
      expect(rotated.currentKeyPrefix()).toBe('v2.k2.');
      expect(rotated.decrypt(old)).toBe('08031234567');
      expect(rotated.decrypt(fresh)).toBe('08031234567');
    });

    it('refuses an unknown key id and tampered key ids', () => {
      const fresh = rotated.encrypt('x');
      expect(() => crypto.decrypt(fresh)).toThrow('Unknown field key');
      expect(() => rotated.decrypt(fresh.replace('v2.k2.', 'v2.k3.'))).toThrow();
      expect(() => rotated.decrypt('v2.k2.abc')).toThrow('Unsupported ciphertext format');
    });
  });
  describe('bytes (ADR 0052)', () => {
    it('round-trips binary data and rejects tampering', () => {
      const plain = Buffer.from([0, 1, 2, 250, 255, 7]);
      const sealed = crypto.encryptBytes(plain);
      expect(sealed.includes(plain)).toBe(false);
      expect(crypto.decryptBytes(sealed).equals(plain)).toBe(true);
      sealed.writeUInt8(sealed.readUInt8(sealed.length - 1) ^ 1, sealed.length - 1);
      expect(() => crypto.decryptBytes(sealed)).toThrow();
      expect(() => crypto.decryptBytes(Buffer.from([3]))).toThrow();
    });
  });
});

