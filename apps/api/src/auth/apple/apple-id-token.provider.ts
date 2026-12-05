import { createHash, createPublicKey, verify, type JsonWebKey } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { AppleIdentity, AppleProvider } from './apple-provider';

const ISSUER = 'https://appleid.apple.com';
const KEYS_URL = 'https://appleid.apple.com/auth/keys';
const KEYS_TTL_MS = 60 * 60_000;

interface Claims {
  iss?: string;
  aud?: string;
  sub?: string;
  exp?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean | string;
}
type AppleJwk = JsonWebKey & { kid?: string };

/**
 * Checks an Apple identity token: the RS256 signature against Apple's published keys, then the
 * issuer, audience (our bundle id), expiry and nonce. The token comes from the phone, so unlike
 * Google's back-channel token its signature must be verified. No new dependency: node:crypto.
 */
export class AppleIdTokenProvider implements AppleProvider {
  private readonly logger = new Logger(AppleIdTokenProvider.name);
  private keys: { at: number; list: AppleJwk[] } | null = null;

  constructor(private readonly audiences: readonly string[]) {}

  async verify(identityToken: string, rawNonce: string): Promise<AppleIdentity> {
    const [h, p, sig] = identityToken.split('.');
    if (!h || !p || !sig) throw new Error('apple_token_malformed');
    const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8')) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) throw new Error('apple_token_alg');
    const jwk = await this.key(header.kid);
    const ok = verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(sig, 'base64url'));
    if (!ok) throw new Error('apple_token_signature');

    const c = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as Claims;
    // The app sends Apple the SHA-256 of its nonce, and us the nonce itself.
    const nonce = createHash('sha256').update(rawNonce).digest('hex');
    if (
      c.iss !== ISSUER ||
      !c.aud ||
      !this.audiences.includes(c.aud) ||
      typeof c.exp !== 'number' ||
      c.exp * 1000 < Date.now() ||
      c.nonce !== nonce ||
      !c.sub
    ) {
      throw new Error('apple_token_rejected');
    }
    const verified = c.email_verified === true || c.email_verified === 'true';
    return { sub: c.sub, email: c.email && verified ? c.email : null };
  }

  private async key(kid: string): Promise<AppleJwk> {
    const fresh = this.keys && Date.now() - this.keys.at < KEYS_TTL_MS;
    let found = fresh ? this.keys!.list.find((k) => k.kid === kid) : undefined;
    if (!found) {
      // Unknown key id: Apple may have rotated, so fetch again (at most once per call).
      const res = await fetch(KEYS_URL, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        this.logger.warn({ status: res.status }, 'Apple keys fetch failed');
        throw new Error('apple_keys_unavailable');
      }
      const body = (await res.json()) as { keys?: AppleJwk[] };
      this.keys = { at: Date.now(), list: body.keys ?? [] };
      found = this.keys.list.find((k) => k.kid === kid);
    }
    if (!found) throw new Error('apple_key_unknown');
    return found;
  }
}
