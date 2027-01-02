/**
 * Private participation (Phase 3): onboarding vocabularies, disclosure rules and pure helpers.
 * Labels are user-facing copy. Every option is the participant's own explicit answer — nothing
 * here is ever inferred (CLAUDE.md §4, §6.5).
 */
import type { RelationshipIntention } from './intentions';
import type { VouchConfirm } from './vouch';
import type { Work } from './work';
import { locationLabel, type City, type NigerianState } from './location';
import {
  ACQUAINTANCE_DURATIONS,
  type AcquaintanceDuration,
  type NomineeRelationship,
} from './nominations';
import {
  CREDIBILITY_INDICATORS,
  credibilityIndicators,
  type CredibilityIndicator,
  type GivenRecommendation,
} from './trust';

/**
 * Generic, market-neutral values (ADR 0002). Which (gender, seekingGender) pairings are allowed
 * is configuration decided after legal advice; with none configured the step is not offered.
 */
export const GENDERS = { WOMAN: 'A woman', MAN: 'A man' } as const;
export type Gender = keyof typeof GENDERS;
export const SEEKING_LABELS: Record<Gender, string> = { WOMAN: 'A woman', MAN: 'A man' };

export interface GenderPairing {
  gender: Gender;
  seekingGender: Gender;
}

/** Parses `WOMAN:MAN,MAN:WOMAN`. Returns null on any malformed entry (config must fail loudly). */
export function parseAllowedPairings(value: string): GenderPairing[] | null {
  const trimmed = value.trim();
  if (!trimmed) return [];
  const out: GenderPairing[] = [];
  for (const raw of trimmed.split(',')) {
    const [g, s, ...rest] = raw.trim().split(':');
    if (rest.length || !g || !s || !(g in GENDERS) || !(s in GENDERS)) return null;
    out.push({ gender: g as Gender, seekingGender: s as Gender });
  }
  return out;
}

export function isPairingAllowed(allowed: GenderPairing[], p: GenderPairing): boolean {
  return allowed.some((a) => a.gender === p.gender && a.seekingGender === p.seekingGender);
}

export const INTENTION_LABELS: Record<RelationshipIntention, string> = {
  MARRIAGE_ORIENTED: 'A relationship heading towards marriage',
  SERIOUS_RELATIONSHIP: 'A serious, committed relationship',
  OPEN_TO_EXPLORING: 'Dating with intent, to see where it goes',
};

export const MARRIAGE_TIMELINES = {
  WITHIN_1_2_YEARS: 'Within 1–2 years',
  WITHIN_2_4_YEARS: 'Within 2–4 years',
  NO_FIXED_TIMELINE: 'No fixed timeline',
  UNSURE_ABOUT_MARRIAGE: "I'm not sure about marriage",
} as const;
export type MarriageTimeline = keyof typeof MARRIAGE_TIMELINES;

export const WANTS_CHILDREN = {
  YES: 'I would like children',
  NO: "I don't want children",
  UNSURE: "I'm not sure yet",
} as const;
export type WantsChildren = keyof typeof WANTS_CHILDREN;

export const SMOKING = { NEVER: 'Never', SOMETIMES: 'Sometimes', REGULARLY: 'Regularly' } as const;
export type Smoking = keyof typeof SMOKING;

export const DRINKING = { NEVER: 'Never', SOCIALLY: 'Socially', REGULARLY: 'Regularly' } as const;
export type Drinking = keyof typeof DRINKING;

export const RELOCATION = {
  OPEN: 'Open to relocating',
  MAYBE: 'Maybe, for the right person',
  NO: "I'm staying where I am",
} as const;
export type Relocation = keyof typeof RELOCATION;

export const FAMILY_INVOLVEMENT = {
  CLOSE: 'My family will be closely involved in my choice',
  SOME: 'My family will have some say',
  INDEPENDENT: 'It is my decision alone',
} as const;
export type FamilyInvolvement = keyof typeof FAMILY_INVOLVEMENT;

export const INTERCULTURAL = {
  YES: 'Yes',
  OPEN_TO_DISCUSS: 'Open to discussing it',
  NOT_SURE: 'Not sure',
} as const;
export type Intercultural = keyof typeof INTERCULTURAL;

/** Explicit deal-breakers — each one is a hard filter, never a score (CLAUDE.md §6.8). */
export const DEAL_BREAKERS = {
  PARTNER_SMOKES: 'They smoke',
  PARTNER_DRINKS_REGULARLY: 'They drink regularly',
  PARTNER_HAS_CHILDREN: 'They already have children',
  PARTNER_WANTS_CHILDREN: 'They want children',
  PARTNER_DOES_NOT_WANT_CHILDREN: "They don't want children",
} as const;
export type DealBreaker = keyof typeof DEAL_BREAKERS;

export const INTERESTS = {
  AFROBEATS_MUSIC: 'Music',
  LIVE_MUSIC: 'Live shows',
  FOOTBALL: 'Football',
  FITNESS: 'Fitness',
  COOKING: 'Cooking',
  FOOD_SPOTS: 'Trying new restaurants',
  TRAVEL: 'Travel',
  READING: 'Reading',
  FILM_SERIES: 'Films & series',
  NOLLYWOOD: 'Nollywood',
  ART_DESIGN: 'Art & design',
  FASHION: 'Fashion',
  TECH: 'Technology',
  ENTREPRENEURSHIP: 'Business & entrepreneurship',
  FAITH_COMMUNITY: 'Faith community',
  VOLUNTEERING: 'Volunteering',
  BEACH_OUTDOORS: 'Beach & outdoors',
  GAMES: 'Games',
  DANCING: 'Dancing',
  PHOTOGRAPHY: 'Photography',
} as const;
export type Interest = keyof typeof INTERESTS;
export const MAX_INTERESTS = 8;

/**
 * Genotype (ADR 0038): asked of everyone, separately consented (SENSITIVE_DATA_GENOTYPE),
 * encrypted, and never shown to anyone else: not on cards, not to friends, coordinators or staff.
 * It only decides who can see whom. UNKNOWN (and no answer) is treated as possibly carrying a trait.
 */
export const GENOTYPES = {
  AA: 'AA',
  AS: 'AS',
  AC: 'AC',
  SS: 'SS',
  SC: 'SC',
  UNKNOWN: 'I don’t know yet',
} as const;
export type Genotype = keyof typeof GENOTYPES;

/**
 * Two people can see each other unless both may carry a sickle-cell or C trait (AS + AS, AS + SS,
 * SS + SC …), where every child could inherit two. AA can meet anyone. An unknown or missing answer
 * counts as possibly carrying a trait, so it meets AA only.
 */
export function genotypesCompatible(a: Genotype | null, b: Genotype | null): boolean {
  return a === 'AA' || b === 'AA';
}

/** Optional, separately consented (ADR 0004, consent type SENSITIVE_DATA_FAITH). */
export const FAITHS = {
  CHRISTIAN: 'Christian',
  MUSLIM: 'Muslim',
  TRADITIONAL: 'Traditional',
  OTHER: 'Other',
  PREFER_NOT_TO_SAY: 'Prefer not to say',
} as const;
export type Faith = keyof typeof FAITHS;

export const FAITH_IMPORTANCE = {
  ESSENTIAL: 'Essential — only introduce me to someone of my faith',
  PREFERRED: 'Preferred, but not essential',
  NOT_IMPORTANT: 'Not important to me',
} as const;
export type FaithImportance = keyof typeof FAITH_IMPORTANCE;

export const MIN_AGE = 18;
export const MAX_AGE = 80;

/** Whole years between `dob` (YYYY-MM-DD) and `now`, in UTC. */
export function ageOn(dob: string, now: Date = new Date()): number {
  const [y, m, d] = dob.split('-').map(Number) as [number, number, number];
  let age = now.getUTCFullYear() - y;
  const mm = now.getUTCMonth() + 1;
  if (mm < m || (mm === m && now.getUTCDate() < d)) age -= 1;
  return age;
}

/** Strict ISO calendar date check (rejects 2001-02-30). */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** A birthday picked from day, month and year lists; 0 = not chosen yet. */
export type BirthdayParts = { y: number; m: number; d: number };

export const birthdayIso = ({ y, m, d }: BirthdayParts): string =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** The latest birthday (YYYY-MM-DD) of someone who is 18 today, in the person's own time zone. */
export function latestAdultBirthday(now: Date = new Date()): string {
  return birthdayIso({ y: now.getFullYear() - MIN_AGE, m: now.getMonth() + 1, d: now.getDate() });
}

/**
 * Whether some real date no later than `latest` fits what's chosen so far. The lists on the web
 * grey out everything else, because a browser's own date box treats its latest date as a hint.
 */
export function birthdayFits({ y, m, d }: BirthdayParts, latest: string): boolean {
  const day = d || 1;
  const months = m ? [m] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  // With no year yet, a leap year keeps 29 February open.
  return months.some((mm) => isValidIsoDate(birthdayIso({ y: y || 2000, m: mm, d: day })) && (!y || birthdayIso({ y, m: mm, d: day }) <= latest));
}

/** Coarse age band shown at the anonymous-preview stage (ADR 0005). */
export function ageBand(age: number): string {
  if (age < 25) return '18–24';
  if (age >= 50) return '50+';
  const lo = Math.floor(age / 5) * 5;
  return `${lo}–${lo + 4}`;
}

// ─── Disclosure permissions (CLAUDE.md §6.3, ADR 0005) ───────────────────────

/**
 * PREVIEW = shown (coarsely) in the anonymous preview before anyone approves.
 * AFTER_MUTUAL = shown only after both people approve. HIDDEN = never shown.
 */
export const DISCLOSURE_LEVELS = ['PREVIEW', 'AFTER_MUTUAL', 'HIDDEN'] as const;
export type DisclosureLevel = (typeof DISCLOSURE_LEVELS)[number];

export const DISCLOSURE_FIELDS = {
  AGE: {
    label: 'Your age',
    allowed: ['PREVIEW', 'AFTER_MUTUAL', 'HIDDEN'],
    default: 'PREVIEW',
    note: 'The preview shows an age range, not your exact age.',
  },
  AREA: {
    label: 'Your state and city',
    allowed: ['PREVIEW', 'AFTER_MUTUAL', 'HIDDEN'],
    default: 'PREVIEW',
    note: 'Always a broad city or area, never an address.',
  },
  INTERESTS: {
    label: 'Your interests',
    allowed: ['PREVIEW', 'AFTER_MUTUAL', 'HIDDEN'],
    default: 'AFTER_MUTUAL',
  },
  LIFESTYLE: {
    label: 'Children, smoking and drinking',
    allowed: ['AFTER_MUTUAL', 'HIDDEN'],
    default: 'AFTER_MUTUAL',
  },
  FAITH: {
    label: 'Your faith',
    allowed: ['AFTER_MUTUAL', 'HIDDEN'],
    default: 'HIDDEN',
    note: 'Only if you chose to tell us your faith.',
  },
  RECOMMENDATIONS: {
    label: "Friends' recommendations",
    allowed: ['PREVIEW', 'AFTER_MUTUAL', 'HIDDEN'],
    default: 'PREVIEW',
    note: "The preview only says that you're recommended. Notes are shown only where you allow it, and never who wrote them.",
  },
  PHOTO: {
    label: 'Your photo',
    // Never in the anonymous preview (ADR 0005); hidden until you choose otherwise (ADR 0027).
    allowed: ['AFTER_MUTUAL', 'HIDDEN'],
    default: 'HIDDEN',
    note: 'Only after you have both said yes, and only if you uploaded one.',
  },
} as const satisfies Record<
  string,
  { label: string; allowed: readonly DisclosureLevel[]; default: DisclosureLevel; note?: string }
>;
export type DisclosureField = keyof typeof DISCLOSURE_FIELDS;
export const DISCLOSURE_FIELD_KEYS = Object.keys(DISCLOSURE_FIELDS) as DisclosureField[];

export function isLevelAllowed(field: DisclosureField, level: DisclosureLevel): boolean {
  return (DISCLOSURE_FIELDS[field].allowed as readonly DisclosureLevel[]).includes(level);
}

export type DisclosureSettings = Record<DisclosureField, DisclosureLevel>;

export function defaultDisclosure(): DisclosureSettings {
  return Object.fromEntries(
    DISCLOSURE_FIELD_KEYS.map((k) => [k, DISCLOSURE_FIELDS[k].default]),
  ) as DisclosureSettings;
}

/** The participant's own data that may ever be disclosed. Nominator/network are never included. */
export interface DisclosableProfile {
  firstName: string | null;
  age: number | null;
  state: NigerianState | null;
  area: City | null;
  intention: RelationshipIntention | null;
  interests: Interest[];
  hasChildren: boolean | null;
  wantsChildren: WantsChildren | null;
  smoking: Smoking | null;
  drinking: Drinking | null;
  faith: Faith | null;
  /** Whether the participant has uploaded a photo (the image itself is never part of a preview). */
  hasPhoto: boolean;
  /** Trust facts, shown as separate indicators (CLAUDE.md §6.6) — never a score. */
  trust: {
    phoneVerified: boolean;
    identityVerified: boolean;
    selfieVerified: boolean;
  };
  /** Accepted recommendations only. `note` is null unless the participant chose to share it. */
  recommendations: {
    relationship: NomineeRelationship;
    acquaintance: AcquaintanceDuration | null;
    note: string | null;
  }[];
}

/** How a recommender is described to others: by relationship, never by name. */
const RECOMMENDER_PHRASE: Record<NomineeRelationship, string> = {
  FRIEND: 'a friend',
  FAMILY: 'a family member',
  COLLEAGUE: 'a colleague',
  CLASSMATE: 'a schoolmate',
  FAITH_COMMUNITY: 'someone from their faith community',
  NEIGHBOUR: 'a neighbour',
  OTHER: 'someone who knows them well',
};

export function describeRecommendation(r: DisclosableProfile['recommendations'][number]): string {
  let text = `From ${RECOMMENDER_PHRASE[r.relationship]}`;
  if (r.acquaintance) text += `, known ${ACQUAINTANCE_DURATIONS[r.acquaintance].toLowerCase()}`;
  if (r.note) text += `: “${r.note}”`;
  return text;
}

export interface DisclosureItem {
  label: string;
  value: string;
}

export interface DisclosurePreview {
  /** What a proposed match sees before either of you approves (no name, no photo). */
  anonymousPreview: DisclosureItem[];
  /** What they additionally see once you have both approved. */
  afterMutualApproval: DisclosureItem[];
}

/**
 * Builds exactly what another person would see at each stage. First name and intention are
 * fixed: intention is always in the preview (it is the basis of the suggestion) and the first
 * name is always shared on mutual approval (you cannot be introduced anonymously).
 */
export function buildDisclosurePreview(
  p: DisclosableProfile,
  s: DisclosureSettings,
): DisclosurePreview {
  const preview: DisclosureItem[] = [];
  const after: DisclosureItem[] = [];

  if (p.intention) {
    preview.push({ label: 'Looking for', value: INTENTION_LABELS[p.intention] });
  }
  if (p.age !== null) {
    if (s.AGE === 'PREVIEW') preview.push({ label: 'Age', value: ageBand(p.age) });
    if (s.AGE !== 'HIDDEN') after.push({ label: 'Age', value: String(p.age) });
  }
  if (p.state) {
    const item = { label: 'Location', value: locationLabel(p.state, p.area) };
    if (s.AREA === 'PREVIEW') preview.push(item);
    else if (s.AREA === 'AFTER_MUTUAL') after.push(item);
  }
  if (p.interests.length) {
    const item = { label: 'Interests', value: p.interests.map((i) => INTERESTS[i]).join(', ') };
    if (s.INTERESTS === 'PREVIEW') preview.push(item);
    else if (s.INTERESTS === 'AFTER_MUTUAL') after.push(item);
  }
  if (s.LIFESTYLE === 'AFTER_MUTUAL') {
    if (p.hasChildren !== null)
      after.push({ label: 'Has children', value: p.hasChildren ? 'Yes' : 'No' });
    if (p.wantsChildren) after.push({ label: 'Children', value: WANTS_CHILDREN[p.wantsChildren] });
    if (p.smoking) after.push({ label: 'Smokes', value: SMOKING[p.smoking] });
    if (p.drinking) after.push({ label: 'Drinks', value: DRINKING[p.drinking] });
  }
  if (p.faith && p.faith !== 'PREFER_NOT_TO_SAY' && s.FAITH === 'AFTER_MUTUAL') {
    after.push({ label: 'Faith', value: FAITHS[p.faith] });
  }
  const recs = s.RECOMMENDATIONS === 'HIDDEN' ? [] : p.recommendations;
  const indicators = credibilityIndicators({
    ...p.trust,
    acceptedRecommendations: s.RECOMMENDATIONS === 'PREVIEW' ? recs.length : 0,
    intentionConfirmed: p.intention !== null,
  });
  if (indicators.length) {
    preview.unshift({
      label: 'Trust',
      value: indicators.map((k) => CREDIBILITY_INDICATORS[k].label).join(' · '),
    });
  }
  if (recs.length) {
    if (s.RECOMMENDATIONS === 'AFTER_MUTUAL') {
      after.push({
        label: 'Trust',
        value:
          CREDIBILITY_INDICATORS[
            recs.length > 1 ? 'MULTIPLE_RECOMMENDATIONS' : 'FRIEND_RECOMMENDED'
          ].label,
      });
    }
    for (const r of recs) after.push({ label: 'Recommendation', value: describeRecommendation(r) });
  }
  if (p.hasPhoto && s.PHOTO === 'AFTER_MUTUAL') after.push({ label: 'Photo', value: 'Your photo' });
  if (p.firstName) after.unshift({ label: 'First name', value: p.firstName });

  return { anonymousPreview: preview, afterMutualApproval: after };
}

// ─── Trusted Circle (CLAUDE.md §6.7) ─────────────────────────────────────────

export const TRUST_PERMISSIONS = {
  RECOMMENDER: {
    label: 'Recommender',
    description:
      'Can write a recommendation for you, even without an account. You approve it first.',
  },
  MATCHMAKER: {
    label: 'Matchmaker',
    description: 'Can also suggest people they think you could meet.',
  },
  TRUSTED_MATCHMAKER: {
    label: 'Trusted matchmaker',
    description:
      'Can also refer you to another matchmaker they trust, who sees only your anonymous preview, and help when you ask them to. They still never see your conversations or decide for you.',
  },
} as const;
export type TrustPermission = keyof typeof TRUST_PERMISSIONS;

// ─── API shapes ──────────────────────────────────────────────────────────────

export type ParticipantStatus = 'ONBOARDING' | 'ACTIVE' | 'WITHDRAWN';
export type PoolStatus = 'OPTED_IN' | 'PAUSED' | 'OPTED_OUT';
export type VerificationStatus =
  'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'FAILED' | 'EXPIRED' | 'REQUIRES_REVIEW';

export type OnboardingSection =
  'basics' | 'matchingDetails' | 'intention' | 'partner' | 'lifestyle' | 'photos';

export interface ParticipantPreferencesView {
  ageMin: number | null;
  ageMax: number | null;
  /** Empty = anywhere in Nigeria. */
  partnerStates: NigerianState[];
  /** Optional cities; each narrows only its own state (see `locationAccepted`). */
  partnerAreas: City[];
  hasChildren: boolean | null;
  wantsChildren: WantsChildren | null;
  smoking: Smoking | null;
  drinking: Drinking | null;
  relocation: Relocation | null;
  familyInvolvement: FamilyInvolvement | null;
  intercultural: Intercultural | null;
  dealBreakers: DealBreaker[];
  interests: Interest[];
}

export interface PoolView {
  status: PoolStatus;
  pausedUntil: string | null;
  /** True only when every requirement is met and the person will be considered (ADR 0007). */
  considered: boolean;
  /** Human-readable reasons the person is not currently considered. */
  blockers: string[];
}

/**
 * The person's own relationship status (ADR 0048). Only SINGLE may take part in matchmaking;
 * anyone else helps friends as a recommender. Never shown to anyone else.
 */
export const RELATIONSHIP_STATUSES = {
  SINGLE: 'Single',
  IN_RELATIONSHIP: 'In a relationship',
  ENGAGED: 'Engaged',
  MARRIED: 'Married',
} as const;
export type RelationshipStatus = keyof typeof RELATIONSHIP_STATUSES;
export const RELATIONSHIP_STATUS_KEYS = Object.keys(RELATIONSHIP_STATUSES) as RelationshipStatus[];

/** The participant's own record — returned only to its owner. */
export interface ParticipantView {
  status: ParticipantStatus | 'NOT_STARTED';
  /** Your own answer, or null if you haven't said yet. */
  relationshipStatus: RelationshipStatus | null;
  /** Not single: you help friends as a recommender and can't join matchmaking (ADR 0048). */
  recommenderOnly: boolean;
  /** You've agreed to the community standards (no hookups, no paid dating, respect). */
  standardsAgreed: boolean;
  /** "Be open" is unlocked: you're in a circle or a friend has recommended you. */
  canBeOpen: boolean;
  /** An approved recommender has vouched for you: a place in their circle, or their recommendation (ADR 0064). */
  vouched: boolean;
  /** Vouched launch (ADR 0064): you're seen, browse and chat once vouched for; no ID check yet. */
  vouchedLaunch: boolean;
  dateOfBirth: string | null;
  age: number | null;
  state: NigerianState | null;
  area: City | null;
  gender: Gender | null;
  seekingGender: Gender | null;
  intention: {
    intention: RelationshipIntention;
    openToMarriage: boolean;
    openToSerious: boolean;
    marriageTimeline: MarriageTimeline | null;
    availableToMeet: boolean;
    confirmedAt: string;
  } | null;
  preferences: ParticipantPreferencesView;
  faith: { faith: Faith; importance: FaithImportance } | null;
  /** Your own answer only (ADR 0038); never part of anything another person sees. */
  genotype: Genotype | null;
  disclosure: DisclosureSettings;
  /** Your own photo, if uploaded (ADR 0027). The image is fetched separately. */
  photo: { uploaded: boolean; updatedAt: string | null };
  /** All your photos, main first (ADR 0031). Images are fetched separately by position. */
  photos: { position: number; updatedAt: string; discover: boolean }[];
  /** Your short "about me" (ADR 0031). */
  bio: string | null;
  /** What you do (ADR 0084); null until you say. Shown on your profile. */
  work: Work | null;
  /** What your recommenders confirmed in vouches you accepted (ADR 0084). */
  vouchConfirms: VouchConfirm[];
  pool: PoolView;
  verificationStatus: VerificationStatus;
  /** The owner's own credibility indicators (what others may see depends on disclosure). */
  indicators: CredibilityIndicator[];
  /** Sections still needed before activation. */
  missing: OnboardingSection[];
  /** Whether the gender / introduction-preference step is offered (ADR 0002). */
  matchingDetailsEnabled: boolean;
  allowedPairings: GenderPairing[];
  activatedAt: string | null;
}

export interface TrustedMember {
  id: string;
  name: string;
  permission: TrustPermission;
  since: string;
}

export interface TrustedCircleView {
  members: TrustedMember[];
  pendingInvites: { id: string; permission: TrustPermission; expiresAt: string }[];
  /** People who invited you and could be added in one tap (you already know each other). */
  suggestions: { invitationId: string; name: string }[];
}

export interface TrustInviteCreated {
  invite: { id: string; permission: TrustPermission; expiresAt: string };
  link: string;
  message: string;
  whatsappUrl: string;
}

export interface TrustInviteView {
  participantName: string;
  permission: TrustPermission;
}

/** What a matchmaker sees about someone who trusts them: a name and a permission. Nothing else. */
export interface TrustedByEntry {
  id: string;
  name: string;
  permission: TrustPermission;
  since: string;
  /** Your own recommendation for them, if you wrote one (status as you may see it). */
  recommendation: GivenRecommendation | null;
}

export function trustInviteLink(webBaseUrl: string, token: string): string {
  return `${webBaseUrl.replace(/\/+$/, '')}/t/${token}`;
}

export function trustInviteMessage(participantName: string, link: string): string {
  return `${participantName} would like to add you to their trusted circle on MyAlárinà. Open this private link to accept: ${link}`;
}
