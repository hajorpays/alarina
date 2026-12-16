/** An Apple account as MyAlárinà sees it: the stable account id and, when shared, a verified email. */
export interface AppleIdentity {
  sub: string;
  /** Apple's verified address (often a private relay address). Can be missing on later sign-ins. */
  email: string | null;
}

/**
 * Sign in with Apple (ADR 0035). The phone gets an identity token from Apple's own sheet; this
 * checks it. Replaceable so tests never contact Apple.
 */
export interface AppleProvider {
  /** Verifies the identity token for the raw nonce the app made. Throws if anything is off. */
  verify(identityToken: string, rawNonce: string): Promise<AppleIdentity>;
}

export const APPLE_PROVIDER = Symbol('APPLE_PROVIDER');
