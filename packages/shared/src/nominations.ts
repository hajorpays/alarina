import { emailHtml } from './email-layout';
/** Nomination & invitation contracts and wording (ADRs 0009, 0012). */

export const NOMINEE_RELATIONSHIPS = {
  FRIEND: 'Friend',
  FAMILY: 'Family member',
  COLLEAGUE: 'Colleague',
  CLASSMATE: 'Schoolmate',
  FAITH_COMMUNITY: 'From my faith community',
  NEIGHBOUR: 'Neighbour',
  OTHER: 'Someone I know well',
} as const;
export type NomineeRelationship = keyof typeof NOMINEE_RELATIONSHIPS;

/**
 * How an invitation or recommendation refers to a matchmaker who chose not to be named: only how
 * they know the person, never who they are (product owner, 2026-11-17).
 */
export const ANONYMOUS_SENDER: Record<NomineeRelationship, string> = {
  FRIEND: 'A friend',
  FAMILY: 'A family member',
  COLLEAGUE: 'A colleague',
  CLASSMATE: 'A schoolmate',
  FAITH_COMMUNITY: 'Someone from your faith community',
  NEIGHBOUR: 'A neighbour',
  OTHER: 'Someone who knows you well',
};

/** The sender as shown at the start of a sentence: their name, or the anonymous phrase. */
export function senderLabel(name: string | null, relationship: NomineeRelationship): string {
  return name ?? ANONYMOUS_SENDER[relationship];
}

/** Invitation channels where the nominator can stay unnamed. A WhatsApp message comes from their own number. */
export const ANONYMOUS_CHANNELS: readonly InvitationChannel[] = ['EMAIL', 'SMS'];

export const ACQUAINTANCE_DURATIONS = {
  LESS_THAN_1_YEAR: 'Less than a year',
  ONE_TO_3_YEARS: '1–3 years',
  THREE_TO_10_YEARS: '3–10 years',
  MORE_THAN_10_YEARS: 'More than 10 years',
} as const;
export type AcquaintanceDuration = keyof typeof ACQUAINTANCE_DURATIONS;

export type InvitationChannel = 'WHATSAPP_LINK' | 'SMS' | 'EMAIL' | 'LINK';
export const INVITATION_CHANNELS: readonly InvitationChannel[] = ['WHATSAPP_LINK', 'SMS', 'EMAIL', 'LINK'];
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'WITHDRAWN';

/**
 * What a nominator may see. Accept and decline both appear as RESPONDED, unless the nominee
 * explicitly chose to share that they joined.
 */
export type NominatorVisibleStatus = 'SENT' | 'RESPONDED' | 'JOINED' | 'EXPIRED' | 'WITHDRAWN';

export function nominatorVisibleStatus(
  status: InvitationStatus,
  shareJoinedWithNominator: boolean,
): NominatorVisibleStatus {
  switch (status) {
    case 'PENDING':
      return 'SENT';
    case 'ACCEPTED':
      return shareJoinedWithNominator ? 'JOINED' : 'RESPONDED';
    case 'DECLINED':
      return 'RESPONDED';
    case 'EXPIRED':
      return 'EXPIRED';
    case 'WITHDRAWN':
      return 'WITHDRAWN';
  }
}

export interface NominationSummary {
  id: string;
  /** Null once redacted under the retention schedule. */
  nomineeName: string | null;
  relationship: NomineeRelationship;
  channel: InvitationChannel;
  status: NominatorVisibleStatus;
  createdAt: string;
  expiresAt: string;
  canResend: boolean;
  /** When a resend becomes possible, if it is not yet. */
  resendAvailableAt: string | null;
  canWithdraw: boolean;
}

export interface ShareDetails {
  link: string;
  whatsappUrl: string;
  message: string;
}

export interface CreateNominationResponse {
  nomination: NominationSummary;
  /** Present for WHATSAPP_LINK only. Shown once — the token is not stored. */
  share: ShareDetails | null;
}

/** What the invitation recipient sees (token holder only). Never includes the full phone number. */
export interface InvitationView {
  state: 'OPEN' | 'ACCEPTED' | 'CLOSED' | 'EXPIRED';
  /** Null when the nominator chose not to be named; use `senderLabel` with `relationship`. */
  nominatorName: string | null;
  nomineeName: string | null;
  personalMessage: string | null;
  relationship: NomineeRelationship;
  /** Where the acceptance code goes: the number or address the nominator entered. */
  /** LINK: a shared link with no contact; the visitor gives their own email (ADR 0045). */
  contactKind: 'PHONE' | 'EMAIL' | 'LINK';
  /** PHONE invitations only. */
  phoneMasked: string | null;
  /** EMAIL invitations only. */
  emailMasked: string | null;
  expiresAt: string;
  /** Set when this is an invite into a circle (ADR 0037): the page points to the app instead. */
  circle: { name: string } | null;
}

/** Response to requesting an acceptance code. `sentTo` is masked. */
export interface AcceptCodeSent {
  channel: 'PHONE' | 'EMAIL';
  sentTo: string;
  resendAfterSeconds: number;
}

// ─── Wording ────────────────────────────────────────────────────────────────
// Lock-screen safe: never mention dating, matches, love or relationships (CLAUDE.md §6.12).

/** `sender` is the nominator's name, or `ANONYMOUS_SENDER[...]` if they chose not to be named. */
export function invitationSmsText(sender: string, link: string): string {
  return `${sender} has sent you a private invitation on MyAlárinà. View it here: ${link}`;
}

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}


/**
 * The invitation email. Inbox previews are as visible as a lock screen, so the subject and
 * opening line stay discreet: no dating, matches, love or relationships.
 */
export function invitationEmail(
  sender: string,
  nomineeName: string,
  link: string,
  expiresInDays: number,
  /** The nominator chose not to be named; `sender` is then e.g. "A friend". */
  anonymous = false,
): EmailContent {
  const subject = `${sender} sent you a private invitation`;
  // Mid-sentence reference to the nominator.
  const nominatorName = anonymous ? 'them' : sender;
  const text = [
    `Hi ${nomineeName},`,
    '',
    `${sender} has sent you a private invitation to MyAlárinà.${anonymous ? ' They chose not to share their name.' : ''}`,
    '',
    `Open it here: ${link}`,
    '',
    `Only you can see it. Nothing happens unless you choose to accept, and you can decline without ${nominatorName} being told which you chose.`,
    `The link works for ${expiresInDays} days. Please don't forward it — it's yours alone.`,
    '',
    "If you'd rather not get invitations like this, open the link, choose “No, thank you” and tick “Don't send me MyAlárinà invitations again”.",
    '',
    '— MyAlárinà',
  ].join('\n');
  const html = emailHtml({
    preheader: 'Only you can see it. Nothing happens unless you choose to accept.',
    eyebrow: 'Private invitation',
    title: `${sender} sent you a private invitation`,
    body: [
      `Hi ${nomineeName},`,
      `${anonymous ? 'They chose not to share their name. ' : ''}Only you can see this invitation, and nothing happens unless you choose to accept.`,
    ],
    button: { label: 'View invitation', href: link },
    note: `The link works for ${expiresInDays} days and is yours alone, so please don't forward it. You can decline without ${nominatorName} being told which you chose.`,
    footer: "Rather not get invitations like this? Open the link and choose “Don't send me invitations again”.",
  });
  return { subject, text, html };
}

/** Pre-filled WhatsApp message the nominator sends personally. */
export function whatsappShareText(nomineeName: string, link: string): string {
  return `Hi ${nomineeName}, I've sent you a private invitation to MyAlárinà. It's completely your choice, and only you will see it: ${link}`;
}

export function whatsappUrl(e164: string | null, text: string): string {
  // No number: WhatsApp lets you pick the chat (ADR 0045).
  return `https://wa.me/${e164 ? e164.replace(/^\+/, '') : ''}?text=${encodeURIComponent(text)}`;
}

/** The message for a shared invite link (ADR 0045). */
export function inviteLinkText(nomineeName: string, link: string): string {
  return `Hi ${nomineeName}, I think you'd love MyAlárinà, a private way to meet someone through friends. Here's your invitation, it's only for you: ${link}`;
}

export function invitationLink(webBaseUrl: string, token: string): string {
  return `${webBaseUrl}/i/${token}`;
}

/** A no-account nomination's result (ADR 0030). The link is shown once and emailed to the guest. */
export interface CreateGuestNominationResponse {
  nomination: NominationSummary;
  manageUrl: string;
}

/** `/s/<token>`: the page for a profile a friend set up (ADR 0055). */
export function setUpLink(webBaseUrl: string, token: string): string {
  return `${webBaseUrl.replace(/\/$/, '')}/s/${token}`;
}

/** The email for a profile a coordinator set up (ADR 0055). Says what happens, and what doesn't. */
export function profileDraftEmail(
  coordinator: string,
  name: string,
  circleName: string,
  link: string,
  expiresInDays: number,
  message?: string | null,
): EmailContent {
  const subject = `${coordinator} set up a profile for you`;
  const text = [
    `Hi ${name},`,
    '',
    `${coordinator} set up a profile for you on MyAlárinà, to be shown in ${circleName}.`,
    ...(message ? ['', `“${message}” — ${coordinator}`] : []),
    '',
    `Nothing is shown to anyone unless you say yes. See it and choose here: ${link}`,
    '',
    `You can show it without an account, set up the app yourself, or say no thanks. ${coordinator} isn't told which you chose.`,
    `The link works for ${expiresInDays} days. Please don't forward it — it's yours alone.`,
    `If you say no thanks, or don't answer by then, we delete your photo, name and email.`,
    '',
    '— MyAlárinà',
  ].join('\n');
  const html = emailHtml({
    preheader: 'Nothing is shown unless you say yes.',
    eyebrow: 'Set up by a friend',
    title: `${coordinator} set up a profile for you`,
    body: [
      `Hi ${name},`,
      `${coordinator} thinks you'd be great in ${circleName} and set up a profile for you.`,
      ...(message ? [`“${message}”`] : []),
      'Nothing is shown to anyone unless you say yes.',
    ],
    button: { label: 'See my profile', href: link },
    note: `You can show it without an account, set up the app yourself, or say no thanks. ${coordinator} isn't told which you chose. The link is yours alone; please don't forward it.`,
    footer: 'Rather not get emails like this? Open the link and choose “No thanks”.',
  });
  return { subject, text, html };
}

/** At most once a day while a hosted profile is shown (ADR 0055). Never names anyone. */
export function hostedInterestEmail(name: string, count: number, circleName: string, link: string): EmailContent {
  const people = count === 1 ? '1 person' : `${count} people`;
  const verb = count === 1 ? 'is' : 'are';
  const subject = `${people} in ${circleName} ${verb} interested`;
  const text = [
    `Hi ${name},`,
    '',
    `${people} in ${circleName} ${verb} interested in you. Get the MyAlárinà app and sign in with this email to see who, and answer if you like.`,
    '',
    `Get the app, or hide your profile: ${link}`,
    '',
    '— MyAlárinà',
  ].join('\n');
  const html = emailHtml({
    preheader: 'Get the app to see who.',
    eyebrow: 'Someone is interested',
    title: `${people} ${verb} interested`,
    body: [`Hi ${name},`, `${people} in ${circleName} ${verb} interested in you. Get the app and sign in with this email to see who.`],
    button: { label: 'See who', href: link },
    note: 'Only you get this email. Changed your mind? Open the link and hide your profile — it is removed at once.',
    footer: 'You get this because you chose to show a profile a friend set up for you.',
  });
  return { subject, text, html };
}
