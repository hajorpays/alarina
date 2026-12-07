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
const ENC_V2 = 'v2';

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

  /**
   * AES-256-GCM application-level field encryption. With the original key the output is
   * v1.<iv>.<tag>.<ciphertext>; with a rotated key it is v2.<keyId>.<iv>.<tag>.<ciphertext>
   * (ADR 0050), so every value says which key opens it.
   */
  encrypt(plaintext: string): string {
    const { fieldKeyId } = this.config.secrets;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(fieldKeyId), iv);
    const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const head = fieldKeyId === ENC_VERSION ? [ENC_VERSION] : [ENC_V2, fieldKeyId];
    return [...head, ...[iv, tag, ct].map((b) => b.toString('base64url'))].join('.');
  }

  decrypt(payload: string): string {
    const parts = payload.split('.');
    let keyId: string;
    let rest: string[];
    if (parts[0] === ENC_VERSION && parts.length === 4) {
      keyId = ENC_VERSION;
      rest = parts.slice(1);
    } else if (parts[0] === ENC_V2 && parts.length === 5) {
      keyId = parts[1]!;
      rest = parts.slice(2);
    } else {
      throw new Error('Unsupported ciphertext format');
    }
    const [iv, tag, ct] = rest as [string, string, string];
    const ivBuf = Buffer.from(iv, 'base64url');
    const tagBuf = Buffer.from(tag, 'base64url');
    // Only full-length 16-byte tags: truncated GCM tags make forgery far easier.
    if (ivBuf.length !== 12 || tagBuf.length !== 16) {
      throw new Error('Unsupported ciphertext format');
    }
    const decipher = createDecipheriv('aes-256-gcm', this.key(keyId), ivBuf, {
      authTagLength: 16,
    });
    decipher.setAuthTag(tagBuf);
    return Buffer.concat([
      decipher.update(Buffer.from(ct, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }

  /**
   * AES-256-GCM for binary data (chat media, ADR 0052), kept as bytes rather than base64 text.
   * Layout: [keyId length (1 byte)][keyId][iv (12)][tag (16)][ciphertext]. The key id says which
   * key opens it, as with text values.
   */
  encryptBytes(plain: Buffer): Buffer {
    const { fieldKeyId } = this.config.secrets;
    const id = Buffer.from(fieldKeyId, 'utf8');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(fieldKeyId), iv);
    const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
    return Buffer.concat([Buffer.from([id.length]), id, iv, cipher.getAuthTag(), ct]);
  }

  decryptBytes(payload: Buffer): Buffer {
    const idLen = payload[0];
    if (idLen === undefined || idLen < 1 || payload.length < 1 + idLen + 28) throw new Error('Unsupported ciphertext format');
    const keyId = payload.subarray(1, 1 + idLen).toString('utf8');
    const iv = payload.subarray(1 + idLen, 13 + idLen);
    const tag = payload.subarray(13 + idLen, 29 + idLen);
    const decipher = createDecipheriv('aes-256-gcm', this.key(keyId), iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(payload.subarray(29 + idLen)), decipher.final()]);
  }

  /** The prefix every value written with the current key starts with (for rotation). */
  currentKeyPrefix(): string {
    const { fieldKeyId } = this.config.secrets;
    return fieldKeyId === ENC_VERSION ? `${ENC_VERSION}.` : `${ENC_V2}.${fieldKeyId}.`;
  }

  private key(id: string): Buffer {
    if (id === ENC_VERSION) return this.config.secrets.fieldEncryption;
    const key = this.config.secrets.fieldKeys.get(id);
    if (!key) throw new Error('Unknown field key');
    return key;
  }
}
