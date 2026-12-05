/** Out-of-app nudges (ADR 0019). */

export const NOTIFICATION_KINDS = [
  'INTRODUCTION_WAITING',
  'INTRODUCTION_CONFIRMED',
  'NEW_MESSAGE',
  'VERIFICATION_UPDATE',
  'RECOMMENDATION_WAITING',
  'HELP_REQUESTED',
  /** A verified identity expires within 30 days (ADR 0020). */
  'VERIFICATION_EXPIRING',
  /** An appeal reversed a suspension; the person can sign in again (ADR 0020). */
  'APPEAL_DECIDED',
  /** Someone in a circle said "Interested" (ADR 0031). */
  'INTEREST_RECEIVED',
  /** A join request, a pass or a Spotlight offer in a circle (ADR 0031). */
  'CIRCLE_UPDATE',
  /** A matchmaker asked "Can I check in?" (ADR 0043). */
  'CHECK_IN_REQUEST',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export type NotificationCategory = 'introductions' | 'messages' | 'account';

/** Which switch in the member's settings controls each kind. */
export const NOTIFICATION_CATEGORY: Record<NotificationKind, NotificationCategory> = {
  INTRODUCTION_WAITING: 'introductions',
  INTRODUCTION_CONFIRMED: 'introductions',
  NEW_MESSAGE: 'messages',
  VERIFICATION_UPDATE: 'account',
  RECOMMENDATION_WAITING: 'account',
  HELP_REQUESTED: 'account',
  VERIFICATION_EXPIRING: 'account',
  APPEAL_DECIDED: 'account',
  INTEREST_RECEIVED: 'introductions',
  CIRCLE_UPDATE: 'account',
  CHECK_IN_REQUEST: 'messages',
};

export interface NotificationPreferencesView {
  introductions: boolean;
  messages: boolean;
  account: boolean;
  /** No texts between 22:00 and 07:00 Lagos time; they wait until morning. */
  quietHours: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferencesView = {
  introductions: true,
  messages: true,
  account: true,
  quietHours: true,
};

/**
 * The only text a nudge ever sends, whatever it is about. A phone's lock screen, a shared
 * device or a curious relative learns nothing: no names, no "match", no "introduction",
 * no "message from". Anything specific is shown only after signing in.
 */
export function notificationSmsText(webBaseUrl: string): string {
  return `Alárinà: you have an update. See it at ${webBaseUrl.replace(/\/$/, '')}/home`;
}

/**
 * The push form of the same nudge (ADR 0026). Lock screens show exactly this and nothing else:
 * no name, no "match", no "message from".
 */
export const NOTIFICATION_PUSH = { title: 'Alárinà', body: 'You have an update.' } as const;

/** Push token formats Expo issues. */
export const EXPO_PUSH_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

export type PushPlatform = 'IOS' | 'ANDROID';

/** The email form of the same nudge (ADR 0023): just as generic, in subject and body. */
export function notificationEmail(webBaseUrl: string): {
  subject: string;
  text: string;
  html: string;
} {
  const url = `${webBaseUrl.replace(/\/$/, '')}/home`;
  return {
    subject: 'You have an update on Alárinà',
    text: `You have an update on Alárinà.\n\nSee it here: ${url}\n\nYou can change which updates you get in your Alárinà settings.\n\n— Alárinà`,
    html: simpleEmailHtml(
      'You have an update',
      'Sign in to see it. You can change which updates you get in your settings.',
      { label: 'Open Alárinà', href: url },
    ),
  };
}

/** Sign-in code email (ADR 0023). Discreet; the code is never logged. */
export function signInCodeEmail(
  code: string,
  minutes: number,
  title = 'Your sign-in code',
): { subject: string; text: string; html: string } {
  return {
    subject: `${code} is your Alárinà code`,
    text: `Your Alárinà code is ${code}. It expires in ${minutes} minutes.\n\nNever share this code. Alárinà will never ask you for it.\n\nIf you didn't ask for a code, you can ignore this email.\n\n— Alárinà`,
    html: simpleEmailHtml(
      title,
      `It expires in ${minutes} minutes. Never share this code — Alárinà will never ask you for it. If you didn't ask for a code, you can ignore this email.`,
      undefined,
      code,
    ),
  };
}

/**
 * Sent when an account is signed in again on a new session, so a stolen password is noticed.
 * Discreet like every other email: nothing about dating, only the device and the time.
 */
export function newSignInEmail(device: string, when: string): { subject: string; text: string; html: string } {
  return {
    subject: 'New sign-in to your Alárinà account',
    text: `Your account was just signed in on ${device}, ${when}.

If this was you, there's nothing to do.

If it wasn't, open Alárinà, go to You, sign out of every device, and change your password.

— Alárinà`,
    html: simpleEmailHtml(
      'New sign-in to your account',
      `Your account was just signed in on ${device}, ${when}. If this was you, there's nothing to do. If it wasn't, open Alárinà, go to You, sign out of every device, and change your password.`,
    ),
  };
}

/**
 * Sent to a guest matchmaker after a no-account nomination (ADR 0030). Deliberately bland: no
 * friend's name and nothing about dating, so it means nothing to anyone glancing at an inbox.
 */
export function guestManageEmail(link: string): { subject: string; text: string; html: string } {
  return {
    subject: 'Your Alárinà link',
    text: `Your invitation has been sent.\n\nThis private link shows whether it has been answered, and lets you withdraw it:\n${link}\n\nKeep it to yourself: anyone with the link can see this.\n\n— Alárinà`,
    html: simpleEmailHtml(
      'Your invitation has been sent',
      'This private link shows whether it has been answered, and lets you withdraw it. Keep it to yourself: anyone with the link can see this.',
      { label: 'Check on it', href: link },
    ),
  };
}

function simpleEmailHtml(
  title: string,
  body: string,
  button?: { label: string; href: string },
  code?: string,
): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html><html lang="en"><body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:20px;padding:32px">
<tr><td style="font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#6e6e73">Alárinà</td></tr>
<tr><td style="padding-top:12px;font-size:24px;line-height:1.25;font-weight:700">${esc(title)}</td></tr>
${code ? `<tr><td style="padding-top:20px;font-size:34px;font-weight:700;letter-spacing:.18em">${esc(code)}</td></tr>` : ''}
<tr><td style="padding-top:12px;font-size:17px;line-height:1.5">${esc(body)}</td></tr>
${button ? `<tr><td style="padding-top:24px"><a href="${esc(button.href)}" style="display:inline-block;background:#14213d;color:#ffffff;text-decoration:none;font-size:17px;font-weight:600;padding:14px 24px;border-radius:999px">${esc(button.label)}</a></td></tr>` : ''}
</table></td></tr></table></body></html>`;
}

// ─── Lagos time (West Africa Time, UTC+1, no daylight saving) ──────────────

const LAGOS_OFFSET_MS = 60 * 60_000;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** Hour of day (0–23) in Lagos. */
export function lagosHour(at: Date): number {
  return new Date(at.getTime() + LAGOS_OFFSET_MS).getUTCHours();
}

/** Start of the Lagos calendar day containing `at`, as a UTC instant. */
export function lagosDayStart(at: Date): Date {
  const local = at.getTime() + LAGOS_OFFSET_MS;
  return new Date(local - (local % DAY) - LAGOS_OFFSET_MS);
}

/** True inside [start, end) Lagos hours; the window may wrap midnight (e.g. 22 → 7). */
export function inQuietHours(at: Date, start: number, end: number): boolean {
  const h = lagosHour(at);
  return start === end ? false : start < end ? h >= start && h < end : h >= start || h < end;
}

/** The next instant at `hour`:00 Lagos time strictly after `at`. */
export function nextLagosHour(at: Date, hour: number): Date {
  const candidate = new Date(lagosDayStart(at).getTime() + hour * HOUR);
  return candidate > at ? candidate : new Date(candidate.getTime() + DAY);
}
