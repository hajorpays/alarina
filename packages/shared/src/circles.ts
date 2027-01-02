/**
 * Circles (ADR 0031): a recommender's circle of friends. Members choose whether they are shown to
 * the single friends the recommender lets in (a pass), whether they accept Spotlights, and nothing
 * about them is ever listed publicly.
 */
import type { NigerianState } from './location';
import type { RelationshipIntention } from './intentions';
import type { VouchConfirm } from './vouch';

/**
 * - INVITED: the coordinator added you, or a member wants to bring you in; waiting for your yes.
 * - REQUESTED: you said yes to a member bringing you in (or applied, before ADR 0032); waiting
 *   for the coordinator.
 */
export type CircleMemberStatus = 'INVITED' | 'REQUESTED' | 'ACTIVE' | 'DECLINED' | 'REMOVED' | 'LEFT';

/** A newcomer is shown first, with a "New to the circle" ribbon, for this long (ADR 0032). */
/** Photos someone can show in Discover, the main one included. */
export const DISCOVER_PHOTOS = 3;

export const NEWCOMER_DAYS = 3;
export type CircleVouch = 'KNOWN_PERSONALLY' | 'THROUGH_FRIEND';

export const VOUCH_LABELS: Record<CircleVouch, string> = {
  KNOWN_PERSONALLY: 'I know them personally',
  THROUGH_FRIEND: 'I know them through a friend',
};

/** Short intention labels for cards. */
export const INTENTION_SHORT: Record<RelationshipIntention, string> = {
  MARRIAGE_ORIENTED: 'Marriage-minded',
  SERIOUS_RELATIONSHIP: 'Serious relationship',
  OPEN_TO_EXPLORING: 'Seeing where it goes',
};

/** How a vouch reads on a card, e.g. "Known personally by Ada". */
export function vouchLine(vouch: CircleVouch | null, ownerName: string): string {
  if (vouch === 'KNOWN_PERSONALLY') return `Known personally by ${ownerName}`;
  if (vouch === 'THROUGH_FRIEND') return `Known to ${ownerName} through a friend`;
  return `In ${ownerName}'s circle`;
}

/** Circle sizes and introductions are shown as bands, never exact counts (ADR 0031). */
export function band(n: number): string | null {
  if (n >= 50) return '50+';
  if (n >= 25) return '25+';
  if (n >= 10) return '10+';
  if (n >= 1) return 'Under 10';
  return null;
}

/** A person as a card: only what a pass holder, a recommender or someone they liked may see. */
/**
 * Why a coordinator removed someone (required; no approval needed). Kept on the record for staff
 * and audit only: the person is never told which (CLAUDE.md §3.5).
 */
export const REMOVE_REASONS = {
  NO_LONGER_SINGLE: 'No longer single',
  ASKED_TO_LEAVE: 'They asked to leave',
  NOT_A_FIT: 'Not right for this circle',
  BEHAVIOUR: 'Behaviour or safety concern',
  INACTIVE: 'No longer active',
  OTHER: 'Something else',
} as const;
export type RemoveReason = keyof typeof REMOVE_REASONS;
/** "Something else": the coordinator types it (required then). Stored encrypted, staff only. */
export const REMOVE_NOTE_MAX = 200;

// ─── Prompts and likes (ADR 0046) ──────────────────────────────────────────

/** Short prompts a member can answer on their profile (up to three). */
export const PROFILE_PROMPTS = {
  IDEAL_SUNDAY: 'My ideal Sunday looks like',
  GREEN_FLAG: 'A green flag I look for',
  FRIENDS_SAY: 'My friends would say I’m',
  LOVE_LANGUAGE: 'My love language is',
  FIRST_DATE: 'A perfect first date',
  GET_ALONG: 'We’ll get along if',
  FAMILY: 'Family to me means',
  THIS_YEAR: 'This year I really want to',
  NON_NEGOTIABLE: 'A non-negotiable for me',
  SIMPLE_JOY: 'My simplest pleasure',
  JOLLOF: 'The best jollof is made by',
  ASK_ME: 'Ask me about',
} as const;
export type ProfilePromptKey = keyof typeof PROFILE_PROMPTS;
export const PROFILE_PROMPT_KEYS = Object.keys(PROFILE_PROMPTS) as ProfilePromptKey[];
export const MAX_PROMPTS = 3;
export const PROMPT_ANSWER_MAX = 150;
/** A comment sent with a like. */
export const LIKE_COMMENT_MAX = 140;

export interface ProfilePromptAnswer {
  prompt: ProfilePromptKey;
  answer: string;
}

/** What a like was on: one of their photos, or one of their prompt answers. */
export type LikeTarget = { kind: 'PHOTO'; position: number } | { kind: 'PROMPT'; prompt: ProfilePromptKey };
/** As the API takes it: "photo:2" or "prompt:IDEAL_SUNDAY". */
export const likeTargetKey = (t: LikeTarget) => (t.kind === 'PHOTO' ? `photo:${t.position}` : `prompt:${t.prompt}`);
export function parseLikeTarget(s: string | null | undefined): LikeTarget | null {
  if (!s) return null;
  const [kind, value] = s.split(':');
  if (kind === 'photo' && /^\d{1,2}$/.test(value ?? '')) return { kind: 'PHOTO', position: Number(value) };
  if (kind === 'prompt' && value && value in PROFILE_PROMPTS) return { kind: 'PROMPT', prompt: value as ProfilePromptKey };
  return null;
}

export interface PersonCard {
  userId: string;
  firstName: string;
  age: number | null;
  location: string | null;
  intention: string | null;
  bio: string | null;
  /** What they do, as one line (ADR 0084): "Product designer". */
  work: string | null;
  /** What a recommender who knows them confirmed, with their yes (ADR 0084). Never who. */
  confirms: VouchConfirm[];
  /** Their prompt answers, in their order (ADR 0046). */
  prompts: ProfilePromptAnswer[];
  /** Identity verified (ADR 0046): a separate indicator, never a promise of character (§3.4). */
  verified: boolean;
  interests: string[];
  /** e.g. "Known personally by Ada". */
  vouch: string;
  /** Number of photos; fetch each from `/people/:userId/photos/:position`. */
  photoCount: number;
  /** Positions to show, main first: the photos they chose for Discover (at most DISCOVER_PHOTOS). */
  photos: number[];
  /** The circle the card came from; null when it came from the open pool (ADR 0034). */
  circleId: string | null;
  /** Joined this circle in the last few days (and didn't choose a quiet entrance). */
  newcomer: { welcomedBy: string } | null;
  /** A profile their friend set up, shown with their yes before they joined the app (ADR 0055). */
  setUpBy: string | null;
  /** Plus (ADR 0065): someone you said "Not now" to a while ago, back once. Only the viewer sees this. */
  secondLook?: boolean;
  /** "Active today" / "Active this week" in Discover (ADR 0081): never a live dot or a time; null if hidden either way. */
  active?: ActiveRecently | null;
}

/** How recently someone used the app, in two coarse steps (ADR 0081). */
export type ActiveRecently = 'TODAY' | 'WEEK';

/** Your "Active recently" setting: show yours, and see others'. */
export interface ActivitySettings {
  show: boolean;
}

/**
 * Circle cover photos: places and things, never people (a cover must not suggest who is in a
 * circle). Bundled with the app; see docs/brand.md for credits.
 */
export const CIRCLE_COVERS = {
  'lagos-skyline': 'Lagos skyline',
  'lagos-bridge': 'Lekki',
  'lagos-sunset': 'Lagos sunset',
  abuja: 'Abuja sunset',
  'city-fog': 'Abuja from above',
  books: 'Books',
  workspace: 'Work',
  music: 'Music',
  campus: 'Campus',
} as const;
export type CircleCoverKey = keyof typeof CIRCLE_COVERS;
export const CIRCLE_COVER_KEYS = Object.keys(CIRCLE_COVERS) as CircleCoverKey[];

/** Who can see a circle exists (ADR 0032). */
export type CircleVisibility = 'PRIVATE' | 'FRIENDS' | 'PUBLIC';
export const VISIBILITY_LABELS: Record<CircleVisibility, string> = {
  PRIVATE: 'Private',
  FRIENDS: 'Friends',
  PUBLIC: 'Public',
};

/** How people outside a circle get a 24-hour visitor pass. */
export type VisitorPassMode = 'OFF' | 'AUTO' | 'ASK';
export const VISITOR_MODE_LABELS: Record<VisitorPassMode, string> = {
  OFF: 'Off',
  AUTO: 'Automatic',
  ASK: 'Ask me',
};
export const VISITOR_PASS_HOURS = 24;
/**
 * A circle opens once this many singles are in it. Until then only its coordinator and its members
 * know it exists: it isn't listed, can't be visited or asked to join, and shows nobody (ADR 0036).
 */
export const CIRCLE_OPENS_AT = 2;

/** What MyAlárinà checks before someone joins or visits; the coordinator only sees ✓ or ✗. */
export type EntryRequirement = 'EMAIL_VERIFIED' | 'ID_VERIFIED' | 'PROFILE_COMPLETE' | 'INTENTION_SET' | 'SAME_STATE';
export const ENTRY_REQUIREMENTS: EntryRequirement[] = ['EMAIL_VERIFIED', 'ID_VERIFIED', 'PROFILE_COMPLETE', 'INTENTION_SET', 'SAME_STATE'];
export const REQUIREMENT_LABELS: Record<EntryRequirement, string> = {
  EMAIL_VERIFIED: 'Email verified',
  ID_VERIFIED: 'ID verified',
  PROFILE_COMPLETE: 'Profile complete, with photos',
  INTENTION_SET: 'Relationship intention set',
  SAME_STATE: 'Lives in the circle’s state',
};
export interface RequirementCheck {
  key: EntryRequirement;
  ok: boolean;
}

export interface CircleSettings {
  id: string;
  /** Your own name for it; null shows as "<your name>'s Singles Circle" to others. */
  name: string | null;
  bio: string | null;
  listed: boolean;
  state: NigerianState | null;
  cover: CircleCoverKey | null;
  /** Members browse the circle in Discover without a pass (default on). */
  membersBrowse: boolean;
  visibility: CircleVisibility;
  visitorPasses: VisitorPassMode;
  requirements: EntryRequirement[];
}

export interface OwnerMemberView {
  memberId: string;
  userId: string;
  name: string;
  vouch: CircleVouch | null;
  /** Shown to people with a pass (the member's own choice). */
  shown: boolean;
  /** Accepts Spotlights (the member's own choice). */
  spotlightOptIn: boolean;
  /** Has an active matchmaking profile, so can be matched or given a pass. */
  ready: boolean;
  photoCount: number;
  joinedAt: string;
  /** This member's active pass, if any. */
  pass: { id: string; expiresAt: string } | null;
  /** When this member can next be Spotlighted, if not now. */
  spotlightAvailableAt: string | null;
  /** A Spotlight waiting for this member to agree. */
  spotlightPending: boolean;
  /** This week's Spotlight from this circle, if any: offered (waiting for their yes) or sent. The coordinator can withdraw it. */
  spotlight: { id: string; status: 'PROPOSED' | 'SENT' } | null;
  /** They asked you for a pass and you haven't answered. */
  passAsked: boolean;
  /** Their card, shared with you as the coordinator; null while their profile isn't active. */
  person: PersonCard | null;
}

/** After asking a recommender for a pass, how long before you can ask again. */
export const PASS_ASK_WAIT_DAYS = 3;

export type CircleJoinRelation = 'FRIEND' | 'MUTUAL_FRIEND' | 'NOT_MET';

export const JOIN_RELATION_LABELS: Record<CircleJoinRelation, string> = {
  FRIEND: 'We’re friends',
  MUTUAL_FRIEND: 'Through a mutual friend',
  NOT_MET: 'We haven’t met yet',
};

/** What a join application shares with the recommender (ADR 0031). */
export const JOIN_INTRO_MIN = 20;
export const JOIN_INTRO_MAX = 280;

export interface JoinApplication {
  relation: CircleJoinRelation;
  /** Required when `relation` is MUTUAL_FRIEND. */
  mutualFriend?: string;
  /** A short intro in their own words. */
  note: string;
  /** "Share my card with the recommender": required. */
  shareProfile: true;
}

export interface JoinRequestView {
  memberId: string;
  userId: string;
  name: string;
  note: string | null;
  requestedAt: string;
  photoCount: number;
  relation: CircleJoinRelation | null;
  mutualFriend: string | null;
  /** The applicant's card (shared with the recommender when they applied). */
  person: PersonCard | null;
  /** The member who brought them in (ADR 0032); null for an old self-application. */
  broughtBy: string | null;
  /** Your entry requirements, checked by MyAlárinà. */
  checks: RequirementCheck[];
}

/** Someone outside your circle asking for a visitor pass (when visitor passes are "Ask me"). */
export interface VisitRequestView {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  checks: RequirementCheck[];
  /** Their card: asking shares it with you. */
  person: PersonCard | null;
}

export interface VisitorView {
  passId: string;
  userId: string;
  name: string;
  expiresAt: string;
}

/** One of the circles you coordinate (ADR 0033: you can run several). */
export interface OwnedCircleSummary {
  id: string;
  /** The name shown to others (a default follows your name when you haven't named it). */
  name: string;
  /** Whether you gave it a name yourself. */
  custom: boolean;
  cover: CircleCoverKey | null;
  visibility: CircleVisibility;
  members: number;
  /** At least CIRCLE_OPENS_AT singles are in, so others can find and visit it. */
  open: boolean;
  /** Join and visit requests waiting for you. */
  waiting: number;
}

export interface MyCircleView {
  circle: CircleSettings;
  members: OwnerMemberView[];
  requests: JoinRequestView[];
  visitRequests: VisitRequestView[];
  /** Visitors on a pass right now. */
  visitors: VisitorView[];
  /** Matches made through this circle, as a band. */
  matchesBand: string | null;
  /** When the recommender can send their next Spotlight, if not now. */
  nextSpotlightAt: string | null;
  /** Passes you offered friends outside the circle. Always "Offered": never whether they said yes. */
  passOffers: OwnerPassOffer[];
  /** Pass links you shared that nobody has opened yet (ADR 0049). */
  passLinks: OwnerPassLink[];
  /** This circle's sister circle (ADR 0061): running, waiting for your friend, or asking you. */
  sister: OwnerSisterView | null;
}

/** How long a sister circle runs once both coordinators agree (ADR 0061). */
export const SISTER_CIRCLE_DAYS = 7;
/** How long the other coordinator has to say yes. */
export const SISTER_ASK_OPEN_DAYS = 3;

/**
 * Your circle's sister circle, as its coordinator sees it. ACTIVE: running until `expiresAt`.
 * WAITING: you asked and they haven't said yes (a "Not now" also reads as waiting). INCOMING: a
 * friend asked you. Never who browsed or who was interested.
 */
export interface OwnerSisterView {
  id: string;
  status: 'ACTIVE' | 'WAITING' | 'INCOMING';
  circleId: string;
  circleName: string;
  ownerName: string;
  cover: CircleCoverKey | null;
  expiresAt: string;
}

/** A friend's open circle you could ask to be your sister circle. */
export interface SisterOption {
  circleId: string;
  circleName: string;
  ownerName: string;
  cover: CircleCoverKey | null;
  membersBand: string | null;
}

/** A one-use pass link for someone not on MyAlárinà yet. Once opened it becomes an offer to them. */
export interface OwnerPassLink {
  id: string;
  days: number;
  createdAt: string;
  expiresAt: string;
}

/** A pass link you just made. The token is shown once, in the link you share. */
export interface PassLinkView {
  token: string;
  expiresAt: string;
}

/**
 * Opening a pass link. STARTED: your pass is running. WAITING: finish setting up, then say yes in
 * your Circles inbox. MEMBER: you're already in the circle. NOT_FOR_YOU: passes are for singles.
 */
export interface PassLinkClaim {
  circleId: string;
  ownerName: string;
  days: number;
  status: 'STARTED' | 'WAITING' | 'MEMBER' | 'NOT_FOR_YOU';
}

/** How long someone has to open a pass link. */
export const PASS_LINK_OPEN_DAYS = 14;

/** How long a pass offered to a friend outside the circle lasts once they say yes (ADR 0049). */
export const PASS_OFFER_DAYS = [1, 3, 7] as const;
export type PassOfferDays = (typeof PASS_OFFER_DAYS)[number];
/** How long the friend has to say yes. */
export const PASS_OFFER_OPEN_DAYS = 7;

export interface OwnerPassOffer {
  id: string;
  userId: string;
  name: string;
  days: number;
  offeredAt: string;
}

/** A pass a friend's coordinator offered you, waiting for your yes. */
export interface IncomingPassOffer {
  id: string;
  circleId: string;
  circleName: string;
  ownerName: string;
  cover: CircleCoverKey | null;
  days: number;
  expiresAt: string;
}

export interface MembershipView {
  circleId: string;
  circleName: string;
  ownerName: string;
  /** The coordinator's id, only while you're friends with them, so you can message them (ADR 0036). */
  ownerFriendId: string | null;
  status: CircleMemberStatus;
  vouch: CircleVouch | null;
  /** What the coordinator confirms about you, shown on your card here once you say yes (ADR 0084). */
  confirms: VouchConfirm[];
  showInCircle: boolean;
  /** Also shown to visitors on a 24-hour pass. */
  showToVisitors: boolean;
  spotlightOptIn: boolean;
  /** A pass this circle's recommender gave you, if active. */
  pass: { id: string; expiresAt: string } | null;
  /** When you asked for a pass, while that ask still stands (never says if they said "Not now"). */
  passAskedAt: string | null;
  /** A Spotlight the recommender proposed for you, waiting for your yes. */
  spotlightOffer: { id: string; expiresAt: string } | null;
  /** INVITED only: who is asking you in. `broughtBy` is null when the coordinator added you. */
  invite: { broughtBy: string | null } | null;
  /** Members browse this circle in Discover without a pass (ADR 0032). */
  browse: boolean;
  /** At least CIRCLE_OPENS_AT singles are in. Before that there's nobody to meet yet. */
  open: boolean;
  bio: string | null;
  state: NigerianState | null;
  cover: CircleCoverKey | null;
  membersBand: string | null;
  /** You take part in this circle's sister circle (ADR 0061); off once you step out. */
  inSisterCircles: boolean;
  /** The sister circle running now, while you're an active member. */
  sister: { circleName: string; ownerName: string; endsAt: string } | null;
  /**
   * While you hold a pass: up to four shown members whose photos you may already see in Discover
   * (fetch each from `/people/:userId/photos/0`). Empty otherwise.
   */
  preview: string[];
}

export interface DirectoryEntry {
  circleId: string;
  name: string;
  ownerName: string;
  bio: string | null;
  state: NigerianState | null;
  cover: CircleCoverKey | null;
  membersBand: string | null;
  matchesBand: string | null;
  /** Your own relationship to this circle, if any. */
  yours: 'OWNER' | 'REQUESTED' | 'MEMBER' | null;
  /**
   * Friends' circles only: you know the recommender (you're in their circle, or they're in
   * yours), and how many people you know are shown in it. Never says who.
   */
  ownerKnown?: boolean;
  knownHere?: number;
}

/**
 * One of your people (ADR 0031): a recommender whose circle you're in, or a friend in your own
 * circle. Never anyone else, and never who is in a friend's circle unless you hold their pass.
 */
export interface FriendView {
  userId: string;
  name: string;
  /** How you know each other. */
  how: ('YOUR_RECOMMENDER' | 'IN_YOUR_CIRCLE' | 'SAME_CIRCLE')[];
  /** When you became friends. */
  since: string;
  /** True when you may see their photo (they're in your circle and share photos). */
  photo: boolean;
  /** Their photos and basics, when they chose "Friends can see my photos and basics". */
  profile: FriendProfile | null;
  /** Their main circle for you: the one you're part of, else the first you can see. */
  circle: FriendCircle | null;
  /** Every circle they run that you can see: ones you're part of, and ones not set to private. */
  circles: FriendCircle[];
  /** You're a single in matchmaking, so you can ask to join or visit (recommenders can't). */
  canJoin: boolean;
  /**
   * Only on a single friend's page (ADR 0064): CAN, you may recommend them; SENT, you already did
   * (whatever became of it); APPLY, become a recommender first. Shown for every friend alike.
   */
  recommend?: 'CAN' | 'SENT' | 'APPLY';
}

/** A circle a friend runs, and where you stand with it. */
export interface FriendCircle {
  id: string;
  name: string;
  bio: string | null;
  cover: CircleCoverKey | null;
  state: NigerianState | null;
  membersBand: string | null;
  yours: 'MEMBER' | 'REQUESTED' | 'INVITED' | null;
  /** INVITED only: what they confirm about you, to read before you say yes (ADR 0084). */
  confirms: VouchConfirm[];
  pass: { expiresAt: string } | null;
  /** When you asked them for a pass, while that ask still stands. */
  passAskedAt: string | null;
  /** With a pass: people there you haven't answered yet. */
  left: number | null;
  /** A pass they offered you, waiting for your yes (ADR 0049). */
  passOffer: { id: string; days: number } | null;
}

/** A circle you can browse in Discover: one you're a member of, or one you hold a pass for. */
export interface DiscoverPass {
  id: string;
  /** SISTER: your circle's sister circle (ADR 0061), shown as to a visitor. */
  kind: 'MEMBER' | 'PASS' | 'VISITOR' | 'SISTER';
  circleId: string;
  circleName: string;
  ownerName: string;
  cover: CircleCoverKey | null;
  /** When a pass ends; null for your own circles. */
  expiresAt: string | null;
  /** People in this circle you haven't answered yet. */
  left: number;
}

/** How long a "Not now" can be taken back (Second thoughts). */
export const UNDO_NOT_NOW_HOURS = 24;

export interface DiscoverView {
  passes: DiscoverPass[];
  /** The circle the cards are limited to, or null for all your passes. */
  circleId: string | null;
  cards: PersonCard[];
  /** "Interested" left today. */
  interestsLeft: number;
  /** You chose to be open (ADR 0034) and can see other open singles; cards with circleId null. */
  open: boolean;
  /** Founding Circles (ADR 0083): only circles for now; `open` is false for everyone until the team opens. */
  founding?: boolean;
}

/**
 * "Who fits me best here?" for someone holding a pass: the single best fit among the people they
 * can see in that circle, with plain reasons. Never a score.
 */
export interface BestFit {
  card: PersonCard;
  reasons: string[];
  /** How many others there are to browse. */
  others: number;
}

export interface IncomingInterest {
  id: string;
  person: PersonCard;
  /** What of yours they liked, and what they said about it (ADR 0046). */
  liked: { target: LikeTarget; answer: string | null } | null;
  comment: string | null;
  source: 'PASS' | 'SPOTLIGHT' | 'OPEN';
  circleName: string;
  createdAt: string;
}

export interface InterestResult {
  /** True when both said yes: a conversation is open. */
  matched: boolean;
  proposalId: string | null;
  conversationId: string | null;
}

// ─── Friends (ADR 0032) ─────────────────────────────────────────────────────

/** What a friend shares with friends: who they are, never what they're looking for. */
export interface FriendProfile {
  age: number | null;
  location: string | null;
  bio: string | null;
  interests: string[];
  /** Fetch each from `/people/:userId/photos/:position`. */
  photoCount: number;
}

export interface FriendSettings {
  /** Friends can see my photos and basics. */
  shareWithFriends: boolean;
}

/** Your private friend code: share it with someone you know so they can add you. */
export interface FriendCodeView {
  code: string;
}

export interface FriendRequestView {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  /** Their main photo can be shown (ADR 0069): two people can share a name. */
  photo: boolean;
  /** Friends you both have, to help tell who it is. */
  mutualFriends: number;
  /** When they joined MyAlárinà: the first of that month only (ISO date). */
  memberSince: string;
  /** A mutual friend who introduced you (ADR 0080): their first name. */
  introducedBy: string | null;
}

/** A friend you could bring into a circle you're in. Never says whether they're single. */
export interface BringInCandidate {
  userId: string;
  name: string;
  /** Already in, or already asked: nothing more to do. */
  status: 'MEMBER' | 'ASKED' | null;
}

/** Visiting a circle you're not in (ADR 0032). */
export interface VisitView {
  circleId: string;
  mode: VisitorPassMode;
  checks: RequirementCheck[];
  /** Your visitor pass, while it lasts. */
  pass: { expiresAt: string } | null;
  /** You asked the coordinator and they haven't answered (never says if they said "Not now"). */
  asked: boolean;
  /** Why you can't visit right now, if you can't. */
  blocked: 'OFF' | 'NOT_READY' | 'REQUIREMENTS' | 'RECENT' | 'FULL' | null;
  /** How long a visitor pass would last for you if given now: 24, or 72 with Plus (ADR 0065 §2.7). */
  passHours: number;
  /** You've had this circle's visit this month, and with Plus you could visit again now. */
  plusSooner: boolean;
}

// ─── Email invites into a circle (ADR 0037) ─────────────────────────────────

/**
 * What a coordinator sees of an email invite. Never whether the address had an account, opened
 * the link or said no: it reads "Invited" until the person joins, then disappears when it expires.
 */
export interface CircleEmailInvite {
  id: string;
  name: string | null;
  status: 'INVITED' | 'JOINED';
  createdAt: string;
  expiresAt: string;
}

export interface CreateCircleEmailInvite {
  circleId?: string;
  name: string;
  email: string;
  message?: string;
}

/** The circle an invite link opened, once the signed-in person holds it. */
/** Your shareable link for a circle (ADR 0041). The token is shown once; only its hash is kept. */
export interface CircleLinkView {
  token: string;
  expiresAt: string;
  /** The coordinator's link puts people straight in; a member's sends a request to the coordinator. */
  coordinator: boolean;
}

/** What opening a circle link did: you're in, you're waiting for the coordinator, or your profile comes first. */
export interface CircleLinkClaim {
  circleId: string;
  status: 'JOINED' | 'ASKED' | 'INVITED';
}

export interface CircleInviteClaim {
  circleId: string;
}

/**
 * A private invite link opened in the app by someone signed in. A circle invite is then claimed
 * through the circle's own route (ADR 0037). A friend's private link makes you friends at once, with Undo
 * (`friendId`, `name`). An unnamed invite (ADR 0028) only says you're in, naming nobody.
 */
export type InviteOpenResult =
  | { kind: 'CIRCLE' }
  | { kind: 'FRIEND'; friendId: string; name: string }
  | { kind: 'JOINED' };

/** Where you stand with a fellow member (ADR 0053). Never says whether they liked you. */
export type CircleMemberState = 'NEW' | 'INTERESTED' | 'NOT_NOW' | 'MATCHED' | 'CHATTING';

export interface CircleMemberEntry {
  card: PersonCard;
  state: CircleMemberState;
  /** Your chat with them (a match or circle chat), if there is one. */
  conversationId: string | null;
  /** You can still say Interested (not answered yet, and every hard rule is met). */
  canLike: boolean;
}

/**
 * Everyone shown in a circle you're a member of (ADR 0053), the people you haven't answered first.
 * Only members who chose to be shown; never anyone hidden from you by a hard rule or a block.
 */
export interface CirclePeopleView {
  circleId: string;
  name: string;
  members: CircleMemberEntry[];
  /** People you haven't answered yet: what Browse would show. */
  fresh: number;
}

// ─── A friend's profile, set up by the coordinator (ADR 0055) ────────────────

/** Days a profile the friend agreed to by email stays shown without them signing up. */
export const HOSTED_PROFILE_DAYS = 30;

/** What the coordinator sees: never a "no". */
export type ProfileDraftStatus = 'WAITING' | 'SHOWN' | 'JOINED';

export interface ProfileDraftView {
  id: string;
  /** Null while WAITING: a "no" deletes the name at once, and its absence must never say so. */
  name: string | null;
  status: ProfileDraftStatus;
  createdAt: string;
}

export interface SendProfileDraft {
  name: string;
  email: string;
  /** A short note to the friend, shown in the email. */
  message?: string;
}

/** The email page (`/s/<token>`). */
export interface SetUpView {
  firstName: string;
  coordinatorName: string;
  circleName: string;
  circleState: NigerianState | null;
  message: string | null;
  /** OPEN: waiting for their answer. SHOWN: agreed, shown in the circle. CLOSED: over. */
  status: 'OPEN' | 'SHOWN' | 'CLOSED';
  shownUntil: string | null;
  /** People who said Interested and are waiting. Only while SHOWN. */
  interested: number;
}

/** Their own answers on the email page: only what the hard rules need. */
export interface ShowMyProfile {
  token: string;
  confirmAdultAndSingle: true;
  gender: 'WOMAN' | 'MAN';
  dateOfBirth: string;
  state: NigerianState;
  intention: RelationshipIntention;
  ageMin: number;
  ageMax: number;
  hasChildren: boolean;
  wantsChildren: 'YES' | 'NO' | 'UNSURE';
  smoking: 'NEVER' | 'SOMETIMES' | 'REGULARLY';
  drinking: 'NEVER' | 'SOCIALLY' | 'REGULARLY';
  acceptTerms: true;
}

/** SHOWN, or OPEN_APP: the address already has an account, so they answer in the app. */
export type ShowMyProfileResult = { outcome: 'SHOWN'; shownUntil: string } | { outcome: 'OPEN_APP' };
