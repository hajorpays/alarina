/** A Google account as MyAlárinà sees it: the stable account id and a Google-verified email. */
export interface GoogleIdentity {
  sub: string;
  email: string;
}

/**
 * "Continue with Google" (ADR 0029): OpenID Connect authorization-code flow with PKCE.
 * Replaceable so development and tests never contact Google.
 */
export interface GoogleProvider {
  authorizeUrl(p: {
    state: string;
    nonce: string;
    codeChallenge: string;
    redirectUri: string;
  }): string;
  /** Exchanges the code and returns the verified identity. Throws if anything doesn't check out. */
  exchange(p: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    nonce: string;
  }): Promise<GoogleIdentity>;
}

export const GOOGLE_PROVIDER = Symbol('GOOGLE_PROVIDER');
