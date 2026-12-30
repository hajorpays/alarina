/**
 * Introduce a Friend (ADR 0080). In a friend chat, one person introduces one of their friends to
 * the person they're chatting with. That person says Sure first; then the friend gets an ordinary
 * friend request labelled "Introduced by …". A no, or no answer, both read as "ended", after 14 days.
 */

/** ASKED: waiting for Sure. SENT: the friend has the request. FRIENDS: they're friends. ENDED: it's over. */
export type FriendIntroductionState = 'ASKED' | 'SENT' | 'FRIENDS' | 'ENDED';

export interface FriendIntroductionView {
  id: string;
  /** You made the introduction. */
  mine: boolean;
  state: FriendIntroductionState;
  /** The person you're chatting with can say Sure or No thanks. */
  canAnswer: boolean;
  /** Who's introduced: always to the introducer, to the other person only once they're friends. */
  friend: { userId: string; name: string } | null;
  /** First name of whoever made the introduction. */
  introducer: string;
  /** For the introducer: the person they're introducing their friend to. */
  to: string;
}

/** A friend you can introduce in this chat (left out: friends already, no photo). */
export interface IntroduceCandidate {
  userId: string;
  name: string;
}

/** At most this many introductions waiting at once. */
export const INTRODUCTIONS_OPEN_MAX = 5;
/** A request from an introduction is withdrawn after this many days without a yes. */
export const INTRODUCTION_DAYS = 14;
