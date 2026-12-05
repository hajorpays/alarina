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
  return `${sender} has sent you a private invitation on Alárinà. View it here: ${link}`;
}

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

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
    `${sender} has sent you a private invitation to Alárinà.${anonymous ? ' They chose not to share their name.' : ''}`,
    '',
    `Open it here: ${link}`,
    '',
    `Only you can see it. Nothing happens unless you choose to accept, and you can decline without ${nominatorName} being told which you chose.`,
    `The link works for ${expiresInDays} days. Please don't forward it — it's yours alone.`,
    '',
    "If you'd rather not get invitations like this, open the link, choose “No, thank you” and tick “Don't send me Alárinà invitations again”.",
    '',
    '— Alárinà',
  ].join('\n');
  const n = escapeHtml(nominatorName);
  const from = escapeHtml(sender);
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:20px;padding:32px">
<tr><td style="font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#6e6e73">Alárinà</td></tr>
<tr><td style="padding-top:12px;font-size:24px;line-height:1.25;font-weight:700">${from} sent you a private invitation</td></tr>
<tr><td style="padding-top:12px;font-size:17px;line-height:1.5">Hi ${escapeHtml(nomineeName)}, ${anonymous ? 'they chose not to share their name. ' : ''}Only you can see this invitation. Nothing happens unless you choose to accept.</td></tr>
<tr><td style="padding-top:24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#14213d;color:#ffffff;text-decoration:none;font-size:17px;font-weight:600;padding:14px 24px;border-radius:999px">View invitation</a></td></tr>
<tr><td style="padding-top:24px;font-size:13px;line-height:1.5;color:#6e6e73">The link works for ${expiresInDays} days. Please don't forward it — it's yours alone. You can decline without ${n} being told which you chose, and ask not to be invited again.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

/** Pre-filled WhatsApp message the nominator sends personally. */
export function whatsappShareText(nomineeName: string, link: string): string {
  return `Hi ${nomineeName}, I've sent you a private invitation to Alárinà. It's completely your choice, and only you will see it: ${link}`;
}

export function whatsappUrl(e164: string | null, text: string): string {
  // No number: WhatsApp lets you pick the chat (ADR 0045).
  return `https://wa.me/${e164 ? e164.replace(/^\+/, '') : ''}?text=${encodeURIComponent(text)}`;
}

/** The message for a shared invite link (ADR 0045). */
export function inviteLinkText(nomineeName: string, link: string): string {
  return `Hi ${nomineeName}, I think you'd love Alárinà, a private way to meet someone through friends. Here's your invitation, it's only for you: ${link}`;
}

export function invitationLink(webBaseUrl: string, token: string): string {
  return `${webBaseUrl}/i/${token}`;
}

/** A no-account nomination's result (ADR 0030). The link is shown once and emailed to the guest. */
export interface CreateGuestNominationResponse {
  nomination: NominationSummary;
  manageUrl: string;
}
