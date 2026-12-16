// Real-time signals for conversations (ADR 0017). The socket carries signals only — never message
// text, names or anything else from a conversation. Clients re-fetch through the checked REST API.

/** Socket.IO path on the API origin (outside every REST route prefix). */
export const REALTIME_PATH = '/api/v1/socket';

/** Send a "still typing" signal at most this often. */
export const TYPING_EMIT_MS = 2_000;
/** Hide a typing indicator if no update arrives within this time. */
export const TYPING_IDLE_MS = 5_000;

export interface ConversationSignal {
  conversationId: string;
}

export interface TypingSignal extends ConversationSignal {
  typing: boolean;
}

export interface PresenceSignal extends ConversationSignal {
  /** Whether the other person in this conversation has MyAlárinà open right now. */
  online: boolean;
}

export interface ServerToClientEvents {
  /** A new message in this conversation: fetch it. */
  'message:new': (e: ConversationSignal) => void;
  /** Messages here changed (deleted, reacted to, opened, disappeared): fetch them (ADR 0052). */
  'messages:changed': (e: ConversationSignal) => void;
  /** Something about this conversation changed (ended, unavailable, opened): fetch it. */
  'conversation:changed': (e: ConversationSignal) => void;
  /** The other person has read your messages up to now (blue ticks). */
  'conversation:read': (e: ConversationSignal) => void;
  typing: (e: TypingSignal) => void;
  presence: (e: PresenceSignal) => void;
  /** This session was signed out or the account is unavailable; the socket closes next. */
  'session:ended': () => void;
}

export interface ClientToServerEvents {
  typing: (e: TypingSignal) => void;
}

export interface RealtimeTicket {
  /** Opaque, single-use connection ticket. Pass as `auth.ticket` when connecting. */
  ticket: string;
  expiresAt: string;
}
