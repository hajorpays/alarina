import { createHash } from 'node:crypto';
import type { AppleIdentity, AppleProvider } from './apple-provider';

/**
 * DEVELOPMENT/TEST ONLY (refused in staging/production by config validation). Never contacts
 * Apple. A "token" is base64url JSON `{ sub, email?, nonce }`, where nonce is the SHA-256 of the
 * raw nonce, the same rule as the real token.
 */
export class MockAppleProvider implements AppleProvider {
  static token(p: { sub: string; email?: string | null; rawNonce: string }): string {
    const nonce = createHash('sha256').update(p.rawNonce).digest('hex');
    return Buffer.from(JSON.stringify({ sub: p.sub, email: p.email ?? undefined, nonce }), 'utf8').toString('base64url');
  }

  verify(identityToken: string, rawNonce: string): Promise<AppleIdentity> {
    try {
      const t = JSON.parse(Buffer.from(identityToken, 'base64url').toString('utf8')) as { sub?: string; email?: string; nonce?: string };
      const nonce = createHash('sha256').update(rawNonce).digest('hex');
      if (!t.sub || t.nonce !== nonce) throw new Error('mock_apple_rejected');
      return Promise.resolve({ sub: t.sub, email: t.email ?? null });
    } catch {
      return Promise.reject(new Error('mock_apple_rejected'));
    }
  }
}
