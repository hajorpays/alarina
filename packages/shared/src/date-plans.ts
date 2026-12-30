import { emailHtml } from './email-layout';

/**
 * Safe First Date (ADR 0078): a day, a time and a typed place agreed in a match or circle chat,
 * which either person may share with one friend, then a "Home safe?" check-in.
 */

/** The place is typed, never a location: at most this many characters. */
export const DATE_PLACE_MAX = 80;
/** A plan can be made for at most this many days ahead. */
export const DATE_PLAN_MAX_DAYS_AHEAD = 60;
/** Active plans (waiting or agreed, not yet over) a person may have at once. */
export const DATE_PLANS_ACTIVE_MAX = 3;
/** Nigeria's emergency number, shown wherever Safe Date is. We never promise to send help. */
export const EMERGENCY_NUMBER = '112';

/** On the card: waiting for the other's yes, agreed, over, or changed (a newer card replaced it, or it was cancelled). */
export type DatePlanState = 'WAITING' | 'CONFIRMED' | 'UNDERWAY' | 'ENDED' | 'CHANGED';

/** Your own "Home safe?" for one plan. */
export type SafeCheckIn = 'NOT_YET' | 'ASKED' | 'SAFE';

/** A plan as one of the two people in the chat sees it. */
export interface DatePlanView {
  id: string;
  /** The other person on the date (never offered as your safety friend). */
  withUserId: string | null;
  /** You proposed it. */
  mine: boolean;
  state: DatePlanState;
  startsAt: string;
  place: string;
  /** The other person may agree (you can't agree to your own). */
  canConfirm: boolean;
  /** Either of you may send a new card while it hasn't started. */
  canChange: boolean;
  /** Your safety friend, if you shared it. */
  sharedWith: { userId: string; name: string } | null;
  /** The other person shared it with a friend (never who). */
  otherShared: boolean;
  /** You may share it (agreed, not over). */
  canShare: boolean;
  /** Your own check-in, once you've shared it. */
  checkIn: { state: SafeCheckIn; askAt: string } | null;
  /** Location for your safety friend (ADR 0080): you may share it now, and when you last did (null = off). */
  location: { canShare: boolean; sharedAt: string | null };
}

/** What the safety friend sees: never the chat, never the date's profile. */
export type WatchStep = 'PLANNED' | 'OUT' | 'SAFE' | 'CHANGED';
export interface WatchView {
  id: string;
  step: WatchStep;
  /** The friend who shared it with you. */
  sharer: { userId: string; name: string };
  /** Gone once it's over or changed. */
  details: {
    startsAt: string;
    place: string;
    /** The date's first name; their main photo is under /people/:userId/photos/0. */
    date: { userId: string; firstName: string };
  } | null;
  /** The friend chat with the sharer, for "Message". */
  conversationId: string | null;
  /** Their location, only while they share it with you (ADR 0080). */
  location: SafeDateLocation | null;
}

/** A point a Safe Date sharer sent their safety friend (ADR 0080). */
export interface SafeDateLocation {
  lat: number;
  lng: number;
  /** Metres, as the phone reported it. */
  accuracy: number | null;
  at: string;
}

/** Everything Safe Date for you right now: your own check-ins and the friends you're backing up. */
export interface SafeDateHome {
  checkIns: Array<{ planId: string; startsAt: string; place: string; dateName: string; state: SafeCheckIn; sharedWith: string }>;
  watching: WatchView[];
}

/** Sends nothing that identifies the date on a lock screen (ADR 0012/0078). */
export const SAFE_DATE_TEXT = {
  sharedTitle: 'MyAlárinà',
  shared: (name: string) => `${name} shared plans with you`,
  askTitle: 'MyAlárinà',
  ask: 'How did tonight go? Tap to check in.',
  lateTitle: 'MyAlárinà',
  late: (name: string) => `${name} hasn't checked in yet. Maybe send a message.`,
} as const;


type Email = { subject: string; text: string; html: string };

/**
 * Safe Date emails (ADR 0078), for when push can't reach someone. Discreet: an inbox preview is as
 * visible as a lock screen, so no "date", no match's name and no place.
 */
export function safeDateEmail(kind: 'shared' | 'ask' | 'late', name: string, url: string): Email {
  const call = `In danger? Call ${EMERGENCY_NUMBER}. MyAlárinà can't send help.`;
  if (kind === 'shared') {
    return {
      subject: `${name} shared plans with you`,
      text: `${name} shared their plans with you on MyAlárinà, so a friend knows where they'll be.\n\nOpen MyAlárinà to see them: ${url}\n\n${call}\n\n— MyAlárinà`,
      html: emailHtml({
        preheader: `${name} shared plans with you.`,
        eyebrow: 'Safe Date',
        title: `${name} shared plans with you`,
        body: [`${name} wants a friend to know where they'll be. We'll let you know if they don't check in afterwards.`],
        button: { label: 'See the plans', href: url },
        note: call,
        footer: 'You get this because a friend chose you as their safety friend.',
      }),
    };
  }
  if (kind === 'ask') {
    return {
      subject: 'How did tonight go?',
      text: `How did tonight go? Tap to check in, so your friend knows you're home: ${url}\n\n${call}\n\n— MyAlárinà`,
      html: emailHtml({
        preheader: 'Tap to check in.',
        eyebrow: 'Safe Date',
        title: 'How did tonight go?',
        body: ["Let your friend know you're home safe. It takes one tap."],
        button: { label: "I'm home safe", href: url },
        note: call,
        footer: 'You get this because you shared plans with a friend.',
      }),
    };
  }
  return {
    subject: `${name} hasn't checked in yet`,
    text: `${name} hasn't checked in after their plans. Maybe send them a message: ${url}\n\n${call}\n\n— MyAlárinà`,
    html: emailHtml({
      preheader: `${name} hasn't checked in yet.`,
      eyebrow: 'Safe Date',
      title: `${name} hasn't checked in yet`,
      body: [`${name} hasn't checked in after their plans. They may just be busy, so a quick message is a kind way to check.`],
      button: { label: 'Send a message', href: url },
      note: call,
      footer: 'You get this because a friend chose you as their safety friend.',
    }),
  };
}

/** Location for your safety friend opens this long before the start (ADR 0080). */
export const SAFE_DATE_LOCATION_LEAD_MS = 2 * 60 * 60_000;
/** The app sends a fresh point this often while it's open and sharing. */
export const SAFE_DATE_LOCATION_EVERY_MS = 2 * 60_000;
