import { Logger } from '@nestjs/common';
import type { GoogleIdentity, GoogleProvider } from './google-provider';

const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

interface IdTokenClaims {
  iss?: string;
  aud?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  exp?: number;
  nonce?: string;
}

/**
 * Google's OpenID Connect endpoints. Only the `openid email` scopes are requested: no name,
 * photo or contacts (data minimisation). The ID token comes straight from Google's token
 * endpoint over TLS, authenticated with our client secret, so per OpenID Connect Core 3.1.3.7
 * its claims are checked (issuer, audience, expiry, nonce, verified email) without fetching
 * signing keys.
 */
export class GoogleOAuthProvider implements GoogleProvider {
  private readonly logger = new Logger(GoogleOAuthProvider.name);

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) {}

  authorizeUrl(p: { state: string; nonce: string; codeChallenge: string; redirectUri: string }) {
    const q = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: p.redirectUri,
      response_type: 'code',
      scope: 'openid email',
      state: p.state,
      nonce: p.nonce,
      code_challenge: p.codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return `${AUTHORIZE}?${q.toString()}`;
  }

  async exchange(p: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    nonce: string;
  }): Promise<GoogleIdentity> {
    const res = await fetch(TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: p.code,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: p.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: p.codeVerifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Status only: the body can echo request details.
      this.logger.warn({ status: res.status }, 'Google token exchange failed');
      throw new Error('google_token_exchange_failed');
    }
    const body = (await res.json()) as { id_token?: unknown };
    if (typeof body.id_token !== 'string') throw new Error('google_no_id_token');
    const claims = decodeClaims(body.id_token);
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    if (
      !claims.iss ||
      !ISSUERS.has(claims.iss) ||
      claims.aud !== this.clientId ||
      typeof claims.exp !== 'number' ||
      claims.exp * 1000 < Date.now() ||
      claims.nonce !== p.nonce ||
      !claims.sub ||
      !claims.email ||
      !verified
    ) {
      throw new Error('google_id_token_rejected');
    }
    return { sub: claims.sub, email: claims.email };
  }
}

function decodeClaims(idToken: string): IdTokenClaims {
  const payload = idToken.split('.')[1];
  if (!payload) throw new Error('google_id_token_malformed');
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as IdTokenClaims;
}
