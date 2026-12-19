/**
 * A referral link opened while signed out: kept in memory (never stored on disk) so the app can
 * open it right after you sign in. The link itself is the secret, so it is never logged.
 */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

let pending: string | null = null;

/** Pull the token out of anything that looks like an MyAlárinà referral link (or a bare token). */
export function referralToken(text: string): string | null {
  const t = text.trim();
  if (TOKEN.test(t)) return t;
  const m = /(?:^|[/:])r\/([A-Za-z0-9_-]{43})(?:[/?#\s]|$)/.exec(t);
  return m ? m[1]! : null;
}

export function rememberReferral(token: string): void {
  pending = token;
}

/** The waiting link, once: reading it clears it. */
export function takeReferral(): string | null {
  const t = pending;
  pending = null;
  return t;
}

export function forgetReferral(): void {
  pending = null;
}

// ─── Circle email invites (ADR 0037): alarina://i/<token> or the web link ──────

let pendingInvite: string | null = null;

/** The token from an MyAlárinà invite link (…/i/<token>). */
export function inviteToken(text: string): string | null {
  const m = /(?:^|[/:])i\/([A-Za-z0-9_-]{43})(?:[/?#\s]|$)/.exec(text.trim());
  return m ? m[1]! : null;
}

export function rememberInvite(token: string): void {
  pendingInvite = token;
}

/** The waiting invite, once: reading it clears it. */
export function takeInvite(): string | null {
  const t = pendingInvite;
  pendingInvite = null;
  return t;
}

// ─── Circle join links (ADR 0041): …/c/<token> ─────────────────────────────────

let pendingCircle: string | null = null;

/** The token from an MyAlárinà circle link (…/c/<token>). */
export function circleLinkToken(text: string): string | null {
  const m = /(?:^|[/:])c\/([A-Za-z0-9_-]{43})(?:[/?#\s]|$)/.exec(text.trim());
  return m ? m[1]! : null;
}

export function rememberCircleLink(token: string): void {
  pendingCircle = token;
}

/** The waiting circle link, once: reading it clears it. */
export function takeCircleLink(): string | null {
  const t = pendingCircle;
  pendingCircle = null;
  return t;
}

// ─── Pass links (ADR 0049): …/p/<token> ────────────────────────────────────────

let pendingPass: string | null = null;

/** The token from an MyAlárinà pass link (…/p/<token>). */
export function passLinkToken(text: string): string | null {
  const m = /(?:^|[/:])p\/([A-Za-z0-9_-]{43})(?:[/?#\s]|$)/.exec(text.trim());
  return m ? m[1]! : null;
}

export function rememberPassLink(token: string): void {
  pendingPass = token;
}

/** The waiting pass link, once: reading it clears it. */
export function takePassLink(): string | null {
  const t = pendingPass;
  pendingPass = null;
  return t;
}

/** A friend code from a shared link (…/f/ABCD1234). Codes are shared openly, so this isn't a secret. */
export function friendCodeFromLink(text: string): string | null {
  const m = /(?:^|[/:])f\/([0-9A-Za-z]{8})(?:[/?#\s]|$)/.exec(text.trim());
  return m ? m[1]!.toUpperCase() : null;
}

let pendingFriend: string | null = null;

/** A friend's link that arrived before signing in (the Play Store hand-off): opens once you're in. */
export function rememberFriendCode(code: string): void {
  pendingFriend = code;
}

/** The waiting friend code, once: reading it clears it. */
export function takeFriendCode(): string | null {
  const c = pendingFriend;
  pendingFriend = null;
  return c;
}

/** Hold any shared MyAlárinà link (or its path) until you're signed in. True if it was one. */
export function rememberSharedLink(link: string): boolean {
  const referral = referralToken(link);
  if (referral) {
    rememberReferral(referral);
    return true;
  }
  const invite = inviteToken(link);
  if (invite) {
    rememberInvite(invite);
    return true;
  }
  const circle = circleLinkToken(link);
  if (circle) {
    rememberCircleLink(circle);
    return true;
  }
  const pass = passLinkToken(link);
  if (pass) {
    rememberPassLink(pass);
    return true;
  }
  const friend = friendCodeFromLink(link);
  if (friend) {
    rememberFriendCode(friend);
    return true;
  }
  return false;
}
