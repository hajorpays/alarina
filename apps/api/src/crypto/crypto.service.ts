import { Inject, Injectable } from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../config/env';

const ENC_VERSION = 'v1';

/**
 * Single home for cryptographic primitives. Secrets come from validated config;
 * nothing here logs inputs or outputs.
 */
@Injectable()
export class CryptoService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** URL-safe random token (default 32 bytes = 256 bits). */
  randomToken(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
  }

  /** Unkeyed SHA-256 — suitable for high-entropy random tokens only. */
  sha256(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
  }

  /** Keyed, deterministic lookup hash for low-entropy identifiers (e.g. phone numbers). */
  lookupHash(value: string): string {
    return createHmac('sha256', this.config.secrets.lookupHmac).update(value, 'utf8').digest('hex');
  }

  /** 6-digit OTP from a CSPRNG. */
  generateOtp(): string {
    return randomInt(0, 1_000_000).toString().padStart(6, '0');
  }

  /** OTP hash bound to its challenge so a hash cannot be replayed against another challenge. */
  otpHash(challengeId: string, code: string): string {
    return createHmac('sha256', this.config.secrets.otpHmac)
      .update(`${challengeId}:${code}`, 'utf8')
      .digest('hex');
  }

  /** Constant-time comparison of two hex digests. */
  safeEqualHex(a: string, b: string): boolean {
    const ab = Buffer.from(a, 'hex');
    const bb = Buffer.from(b, 'hex');
    return ab.length === bb.length && ab.length > 0 && timingSafeEqual(ab, bb);
  }

  /** AES-256-GCM application-level field encryption. Output: v1.<iv>.<tag>.<ciphertext>. */
  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.config.secrets.fieldEncryption, iv);
    const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [ENC_VERSION, iv, tag, ct]
      .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
      .join('.');
  }

  decrypt(payload: string): string {
    const [version, iv, tag, ct] = payload.split('.');
    if (version !== ENC_VERSION || !iv || !tag || ct === undefined) {
      throw new Error('Unsupported ciphertext format');
    }
    const ivBuf = Buffer.from(iv, 'base64url');
    const tagBuf = Buffer.from(tag, 'base64url');
    // Only full-length 16-byte tags: truncated GCM tags make forgery far easier.
    if (ivBuf.length !== 12 || tagBuf.length !== 16) {
      throw new Error('Unsupported ciphertext format');
    }
    const decipher = createDecipheriv('aes-256-gcm', this.config.secrets.fieldEncryption, ivBuf, {
      authTagLength: 16,
    });
    decipher.setAuthTag(tagBuf);
    return Buffer.concat([
      decipher.update(Buffer.from(ct, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}
