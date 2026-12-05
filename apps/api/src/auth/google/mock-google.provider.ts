import { createHash } from 'node:crypto';
import type { GoogleIdentity, GoogleProvider } from './google-provider';

/**
 * DEVELOPMENT/TEST ONLY (refused in staging/production by config validation). Never contacts
 * Google: the "Google" page is the dev controller's form, which lets a developer type a
 * fictional address. The same address always maps to the same mock Google account id.
 */
export class MockGoogleProvider implements GoogleProvider {
  constructor(private readonly webBaseUrl: string) {}

  authorizeUrl(p: { state: string; nonce: string }) {
    const q = new URLSearchParams({ state: p.state, nonce: p.nonce });
    return `${this.webBaseUrl}/api/v1/dev/google?${q.toString()}`;
  }

  /** The dev form encodes the chosen address and the nonce it was given into the code. */
  static code(email: string, nonce: string): string {
    return Buffer.from(JSON.stringify({ email, nonce }), 'utf8').toString('base64url');
  }

  static sub(email: string): string {
    return `mock-${createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 20)}`;
  }

  exchange(p: { code: string; nonce: string }): Promise<GoogleIdentity> {
    const { email, nonce } = JSON.parse(Buffer.from(p.code, 'base64url').toString('utf8')) as {
      email?: string;
      nonce?: string;
    };
    if (!email || nonce !== p.nonce) return Promise.reject(new Error('mock_google_rejected'));
    return Promise.resolve({ sub: MockGoogleProvider.sub(email), email });
  }
}
