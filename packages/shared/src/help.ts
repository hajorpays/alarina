/**
 * Help (ADR 0053): members ask the MyAlárinà team for help, or complain, from the Help screen or by
 * telling their companion. Only the member and support staff can read a request.
 */
export const HELP_TOPICS = {
  ACCOUNT: 'My account or sign-in',
  SAFETY: 'Someone made me feel unsafe',
  CIRCLES: 'Circles and friends',
  MATCHES_CHATS: 'Matches and chats',
  VERIFICATION: 'ID verification',
  PRIVACY: 'My privacy or data',
  BUG: 'Something isn’t working',
  IDEA: 'An idea for MyAlárinà',
  OTHER: 'Something else',
} as const;
export type HelpTopic = keyof typeof HELP_TOPICS;
export const HELP_TOPIC_KEYS = Object.keys(HELP_TOPICS) as HelpTopic[];

export type HelpVia = 'HELP_CENTER' | 'COMPANION';
export type HelpStatus = 'OPEN' | 'ANSWERED' | 'CLOSED';

export const HELP_STATUS_LABELS: Record<HelpStatus, string> = {
  OPEN: 'With the team',
  ANSWERED: 'Replied',
  CLOSED: 'Closed',
};

export const MAX_HELP_MESSAGE = 2000;
/** Open requests a member may have at once. */
export const MAX_OPEN_HELP_REQUESTS = 5;

export interface HelpMessageView {
  id: string;
  /** True: the MyAlárinà team (never a named person). */
  fromTeam: boolean;
  text: string;
  sentAt: string;
}

export interface HelpRequestSummary {
  id: string;
  topic: HelpTopic;
  via: HelpVia;
  status: HelpStatus;
  preview: string;
  /** The team replied since you last looked. */
  unread: boolean;
  lastMessageAt: string;
  createdAt: string;
}

export interface HelpThread extends HelpRequestSummary {
  messages: HelpMessageView[];
}

/** Support staff's view: the member's first name only, never contact details. */
export interface HelpAdminSummary {
  id: string;
  topic: HelpTopic;
  via: HelpVia;
  status: HelpStatus;
  memberName: string | null;
  preview: string;
  messages: number;
  lastMessageAt: string;
  createdAt: string;
}

export interface HelpAdminThread extends HelpAdminSummary {
  thread: HelpMessageView[];
}
