import { emailHtml } from './email-layout';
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
  /** The MyAlárinà team replied to a help request (ADR 0053). */
  'SUPPORT_REPLY',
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
  SUPPORT_REPLY: 'account',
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
  return `MyAlárinà: you have an update. See it at ${webBaseUrl.replace(/\/$/, '')}/home`;
}

/**
 * The push form of the same nudge (ADR 0026). Lock screens show exactly this and nothing else:
 * no name, no "match", no "message from".
 */
export const NOTIFICATION_PUSH = { title: 'MyAlárinà', body: 'You have an update.' } as const;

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
    subject: 'You have an update on MyAlárinà',
    text: `You have an update on MyAlárinà.\n\nSee it here: ${url}\n\nYou can change which updates you get in your MyAlárinà settings.\n\n— MyAlárinà`,
    html: emailHtml({
      preheader: 'Something new is waiting for you in MyAlárinà.',
      eyebrow: 'New update',
      title: 'You have an update',
      body: ['Something new is waiting for you. Open MyAlárinà to see it.'],
      button: { label: 'Open MyAlárinà', href: url },
      footer: 'You can choose which updates you get in MyAlárinà › You › Notifications.',
    }),
  };
}

/** Sign-in code email (ADR 0023). Discreet; the code is never logged. */
export function signInCodeEmail(
  code: string,
  minutes: number,
  title = 'Your sign-in code',
): { subject: string; text: string; html: string } {
  return {
    subject: `${code} is your MyAlárinà code`,
    text: `Your MyAlárinà code is ${code}. It expires in ${minutes} minutes.\n\nNever share this code. MyAlárinà will never ask you for it.\n\nIf you didn't ask for a code, you can ignore this email.\n\n— MyAlárinà`,
    html: emailHtml({
      preheader: `Your code expires in ${minutes} minutes.`,
      eyebrow: title === 'Your sign-in code' ? 'Sign-in code' : 'Confirmation code',
      title,
      code,
      codeNote: `Expires in ${minutes} minutes`,
      body: ['Enter this code in MyAlárinà to continue.'],
      note: 'Never share this code. MyAlárinà will never ask you for it.',
      footer: "Didn't ask for a code? You can safely ignore this email.",
    }),
  };
}

/**
 * Sent when an account is signed in again on a new session, so a sign-in by someone else is noticed.
 * Discreet like every other email: nothing about dating, only the device and the time.
 */
export function newSignInEmail(device: string, when: string): { subject: string; text: string; html: string } {
  return {
    subject: 'New sign-in to your MyAlárinà account',
    text: `Your account was just signed in on ${device}, ${when}.

If this was you, there's nothing to do.

If it wasn't, open MyAlárinà, go to You, sign out of every device, and change your email password.

— MyAlárinà`,
    html: emailHtml({
      preheader: `Your account was signed in on ${device}.`,
      eyebrow: 'Security',
      title: 'New sign-in to your account',
      body: [`Your account was just signed in on ${device}, ${when}.`, "If this was you, there's nothing to do."],
      note: "Wasn't you? Open MyAlárinà, go to You › Sign out of every device, then change your email password.",
      footer: 'We send this whenever your account is signed in somewhere new.',
    }),
  };
}

/**
 * To the team (TEAM_ALERT_EMAIL) when someone applies to be a recommender (ADR 0064). Names
 * nobody: the dashboard has the details, behind staff sign-in.
 */
export function recommenderAppliedEmail(dashboardUrl: string | null): { subject: string; text: string; html: string } {
  const link = dashboardUrl ? `${dashboardUrl.replace(/\/$/, '')}/recommenders` : null;
  return {
    subject: 'New recommender application',
    text: `Someone has applied to be a recommender.${link ? `\n\nReview it: ${link}` : '\n\nReview it in the dashboard, under Recommenders.'}\n\n— MyAlárinà`,
    html: emailHtml({
      preheader: 'Someone has applied to be a recommender.',
      eyebrow: 'Team',
      title: 'New recommender application',
      body: ['Someone has applied to be a recommender.', 'Their circle and invites wait until you decide.'],
      ...(link ? { button: { label: 'Review in the dashboard', href: link } } : {}),
      footer: 'Sent to the team address whenever someone applies.',
    }),
  };
}

/**
 * Sent to a guest matchmaker after a no-account nomination (ADR 0030). Deliberately bland: no
 * friend's name and nothing about dating, so it means nothing to anyone glancing at an inbox.
 */
export function guestManageEmail(link: string): { subject: string; text: string; html: string } {
  return {
    subject: 'Your MyAlárinà link',
    text: `Your invitation has been sent.\n\nThis private link shows whether it has been answered, and lets you withdraw it:\n${link}\n\nKeep it to yourself: anyone with the link can see this.\n\n— MyAlárinà`,
    html: emailHtml({
      preheader: 'Your private link to check on it.',
      eyebrow: 'Sent',
      title: 'Your invitation has been sent',
      body: ['This private link shows whether it has been answered, and lets you withdraw it.'],
      button: { label: 'Check on it', href: link },
      note: 'Keep this link to yourself: anyone with it can see this page.',
    }),
  };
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
