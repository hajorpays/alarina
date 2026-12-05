/**
 * Transparent rules-based matching (CLAUDE.md §6.8, ADRs 0003, 0015). Pure functions: hard
 * eligibility first, then a weighted compatibility score with plain-language reasons. A score can
 * never override an explicit preference, because ineligible pairs are never scored.
 */
import { areIntentionsCompatible, type RelationshipIntention } from './intentions';
import {
  INTENTION_LABELS,
  INTERESTS,
  isPairingAllowed,
  type DealBreaker,
  type DisclosureSettings,
  type Drinking,
  type Faith,
  type FaithImportance,
  type Genotype,
  genotypesCompatible,
  type FamilyInvolvement,
  type Gender,
  type GenderPairing,
  type Intercultural,
  type Interest,
  type MarriageTimeline,
  type Relocation,
  type Smoking,
  type WantsChildren,
} from './participant';
import {
  CITIES,
  NIGERIAN_STATES,
  locationAccepted,
  type City,
  type NigerianState,
} from './location';

/** v2: nationwide location — state plus optional city (ADR 0021). */
export const MATCHING_ENGINE_VERSION = 'rules-v2';

/** Everything the engine may use about one participant. Built in-process; never logged. */
export interface MatchProfile {
  userId: string;
  age: number;
  state: NigerianState;
  /** Optional broad city/area inside `state`. */
  area: City | null;
  gender: Gender;
  seekingGender: Gender;
  intention: RelationshipIntention;
  openToMarriage: boolean;
  openToSerious: boolean;
  marriageTimeline: MarriageTimeline | null;
  ageMin: number;
  ageMax: number;
  /** Empty = anywhere in Nigeria. */
  partnerStates: NigerianState[];
  /** Each city narrows only its own state. */
  partnerAreas: City[];
  hasChildren: boolean;
  wantsChildren: WantsChildren;
  smoking: Smoking;
  drinking: Drinking;
  relocation: Relocation | null;
  familyInvolvement: FamilyInvolvement | null;
  intercultural: Intercultural | null;
  dealBreakers: DealBreaker[];
  interests: Interest[];
  faith: Faith | null;
  faithImportance: FaithImportance | null;
  /** ADR 0038: only ever used here, as a two-way hard rule. */
  genotype: Genotype | null;
}

export type IneligibleReason =
  | 'UNDER_18'
  | 'PAIRING'
  | 'INTENTION'
  | 'AGE_PREFERENCE'
  | 'AREA_PREFERENCE'
  | 'DEAL_BREAKER'
  | 'FAITH_ESSENTIAL'
  | 'GENOTYPE';

function breaks(dealBreaker: DealBreaker, other: MatchProfile): boolean {
  switch (dealBreaker) {
    case 'PARTNER_SMOKES':
      return other.smoking !== 'NEVER';
    case 'PARTNER_DRINKS_REGULARLY':
      return other.drinking === 'REGULARLY';
    case 'PARTNER_HAS_CHILDREN':
      return other.hasChildren;
    case 'PARTNER_WANTS_CHILDREN':
      return other.wantsChildren === 'YES';
    case 'PARTNER_DOES_NOT_WANT_CHILDREN':
      return other.wantsChildren === 'NO';
  }
}

/** One direction: does `b` satisfy everything `a` has explicitly asked for? */
function oneWay(a: MatchProfile, b: MatchProfile): IneligibleReason[] {
  const out: IneligibleReason[] = [];
  if (b.age < a.ageMin || b.age > a.ageMax) out.push('AGE_PREFERENCE');
  if (
    !locationAccepted(
      { states: a.partnerStates, cities: a.partnerAreas },
      { state: b.state, city: b.area },
    )
  ) {
    out.push('AREA_PREFERENCE');
  }
  if (a.dealBreakers.some((d) => breaks(d, b))) out.push('DEAL_BREAKER');
  if (
    a.faithImportance === 'ESSENTIAL' &&
    (!a.faith || a.faith === 'PREFER_NOT_TO_SAY' || b.faith !== a.faith)
  ) {
    out.push('FAITH_ESSENTIAL');
  }
  return out;
}

/** Hard constraints, both directions. Empty result = eligible. */
export function checkEligibility(
  a: MatchProfile,
  b: MatchProfile,
  allowedPairings: GenderPairing[],
): IneligibleReason[] {
  const out = new Set<IneligibleReason>();
  if (a.userId === b.userId) out.add('PAIRING');
  if (a.age < 18 || b.age < 18) out.add('UNDER_18');
  if (
    a.seekingGender !== b.gender ||
    b.seekingGender !== a.gender ||
    !isPairingAllowed(allowedPairings, { gender: a.gender, seekingGender: a.seekingGender }) ||
    !isPairingAllowed(allowedPairings, { gender: b.gender, seekingGender: b.seekingGender })
  ) {
    out.add('PAIRING');
  }
  if (!areIntentionsCompatible(a, b)) out.add('INTENTION');
  if (!genotypesCompatible(a.genotype, b.genotype)) out.add('GENOTYPE');
  for (const r of [...oneWay(a, b), ...oneWay(b, a)]) out.add(r);
  return [...out];
}

// ─── Scoring ─────────────────────────────────────────────────────────────────

export const MATCH_DIMENSIONS = [
  'intentions',
  'values',
  'lifestyle',
  'age',
  'geography',
  'interests',
] as const;
export type MatchDimension = (typeof MATCH_DIMENSIONS)[number];
export type MatchWeights = Record<MatchDimension, number>;

/** Initial hypotheses from CLAUDE.md §6.8 — configurable, not established benchmarks. */
export const DEFAULT_MATCH_WEIGHTS: MatchWeights = {
  intentions: 0.25,
  values: 0.25,
  lifestyle: 0.2,
  age: 0.15,
  geography: 0.1,
  interests: 0.05,
};

/**
 * Which disclosure setting a reason depends on. A reason is shown to a person only when the
 * other person allows that field at the current stage. VALUES reasons are never shown to
 * participants (those answers are not disclosable); they exist for audit and explainability.
 */
export type ReasonField = 'NONE' | 'AGE' | 'AREA' | 'INTERESTS' | 'LIFESTYLE' | 'VALUES';

export interface MatchReason {
  key: string;
  text: string;
  field: ReasonField;
}

export interface MatchResult {
  /** 0..1. Stored for audit; never shown to participants. */
  score: number;
  dimensions: Record<MatchDimension, number>;
  reasons: MatchReason[];
}

const ordinal = <T extends string>(order: readonly T[], a: T, b: T, steps: number[]): number =>
  steps[Math.min(Math.abs(order.indexOf(a) - order.indexOf(b)), steps.length - 1)]!;

const TIMELINES: readonly MarriageTimeline[] = [
  'WITHIN_1_2_YEARS',
  'WITHIN_2_4_YEARS',
  'NO_FIXED_TIMELINE',
  'UNSURE_ABOUT_MARRIAGE',
];
const FAMILY: readonly FamilyInvolvement[] = ['CLOSE', 'SOME', 'INDEPENDENT'];
const RELOCATION_ORDER: readonly Relocation[] = ['OPEN', 'MAYBE', 'NO'];
const INTERCULTURAL_ORDER: readonly Intercultural[] = ['YES', 'OPEN_TO_DISCUSS', 'NOT_SURE'];
const SMOKING_ORDER: readonly Smoking[] = ['NEVER', 'SOMETIMES', 'REGULARLY'];
const DRINKING_ORDER: readonly Drinking[] = ['NEVER', 'SOCIALLY', 'REGULARLY'];

const mean = (xs: number[], fallback = 0.5) =>
  xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : fallback;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

/** How centrally `age` sits within [min, max]: 1 at the middle, ~0.5 at the edges. */
function ageFit(age: number, min: number, max: number): number {
  const mid = (min + max) / 2;
  const half = Math.max(1, (max - min) / 2);
  return clamp(1 - Math.abs(age - mid) / (2 * half));
}

/** Score an eligible pair. Call only after checkEligibility returned no reasons. */
export function scoreMatch(
  a: MatchProfile,
  b: MatchProfile,
  weights: MatchWeights = DEFAULT_MATCH_WEIGHTS,
): MatchResult {
  const reasons: MatchReason[] = [];

  // Intentions
  const sameIntention = a.intention === b.intention;
  const intentions = sameIntention ? 1 : 0.6;
  reasons.push(
    sameIntention
      ? {
          key: 'intention',
          text: `You're both looking for ${INTENTION_LABELS[a.intention].toLowerCase()}.`,
          field: 'NONE',
        }
      : { key: 'intention', text: 'Your relationship goals are compatible.', field: 'NONE' },
  );
  reasons.push({
    key: 'preferences',
    text: 'You each fit what the other said they are looking for.',
    field: 'NONE',
  });

  // Values and long-term expectations
  const values: number[] = [];
  if (a.marriageTimeline && b.marriageTimeline) {
    const v = ordinal(TIMELINES, a.marriageTimeline, b.marriageTimeline, [1, 0.6, 0.2]);
    values.push(v);
    if (v === 1)
      reasons.push({ key: 'timeline', text: 'Similar timing for marriage.', field: 'VALUES' });
  }
  if (a.familyInvolvement && b.familyInvolvement) {
    const v = ordinal(FAMILY, a.familyInvolvement, b.familyInvolvement, [1, 0.5, 0]);
    values.push(v);
    if (v === 1)
      reasons.push({
        key: 'family',
        text: 'Similar views on family involvement.',
        field: 'VALUES',
      });
  }
  if (a.relocation && b.relocation)
    values.push(ordinal(RELOCATION_ORDER, a.relocation, b.relocation, [1, 0.6, 0.2]));
  if (a.intercultural && b.intercultural)
    values.push(ordinal(INTERCULTURAL_ORDER, a.intercultural, b.intercultural, [1, 0.6, 0.3]));
  const faithMatters = a.faithImportance === 'PREFERRED' || b.faithImportance === 'PREFERRED';
  if (faithMatters && a.faith && b.faith) {
    values.push(a.faith === b.faith ? 1 : 0.3);
    if (a.faith === b.faith)
      reasons.push({ key: 'faith', text: 'You share a faith.', field: 'VALUES' });
  }

  // Lifestyle
  const lifestyle = mean([
    a.wantsChildren === b.wantsChildren
      ? 1
      : a.wantsChildren === 'UNSURE' || b.wantsChildren === 'UNSURE'
        ? 0.6
        : 0,
    ordinal(SMOKING_ORDER, a.smoking, b.smoking, [1, 0.5, 0]),
    ordinal(DRINKING_ORDER, a.drinking, b.drinking, [1, 0.5, 0]),
  ]);
  if (a.wantsChildren === b.wantsChildren && a.wantsChildren !== 'UNSURE') {
    reasons.push({
      key: 'children',
      text:
        a.wantsChildren === 'YES'
          ? 'You both want children.'
          : 'You agree about not having children.',
      field: 'LIFESTYLE',
    });
  }
  if (a.smoking === 'NEVER' && b.smoking === 'NEVER') {
    reasons.push({ key: 'smoking', text: 'Neither of you smokes.', field: 'LIFESTYLE' });
  }

  // Age
  const age = mean([ageFit(b.age, a.ageMin, a.ageMax), ageFit(a.age, b.ageMin, b.ageMax)]);

  // Geography
  // Same city 1, same state 0.75, different states 0.25 (ADR 0021).
  const sameCity = a.area !== null && a.area === b.area;
  const sameState = a.state === b.state;
  const geography = sameCity ? 1 : sameState ? 0.75 : 0.25;
  if (sameCity) {
    reasons.push({ key: 'area', text: `You're both in ${CITIES[a.area!].label}.`, field: 'AREA' });
  } else if (sameState) {
    reasons.push({
      key: 'area',
      text: `You're both in ${NIGERIAN_STATES[a.state]}.`,
      field: 'AREA',
    });
  }

  // Interests
  const shared = a.interests.filter((i) => b.interests.includes(i));
  const smaller = Math.min(a.interests.length, b.interests.length);
  const interests = smaller === 0 ? 0.3 : clamp(shared.length / Math.min(smaller, 3));
  if (shared.length) {
    reasons.push({
      key: 'interests',
      text: `You share interests: ${shared.map((i) => INTERESTS[i]).join(', ')}.`,
      field: 'INTERESTS',
    });
  }

  const dimensions: Record<MatchDimension, number> = {
    intentions,
    values: mean(values),
    lifestyle,
    age,
    geography,
    interests,
  };
  const total = MATCH_DIMENSIONS.reduce((s, d) => s + weights[d], 0) || 1;
  const score = MATCH_DIMENSIONS.reduce((s, d) => s + dimensions[d] * weights[d], 0) / total;
  return { score: Math.round(score * 1000) / 1000, dimensions, reasons };
}

/**
 * The reasons one person may see, given what the other allows at this stage. VALUES reasons
 * are never shown to participants.
 */
export function reasonsFor(
  reasons: MatchReason[],
  otherDisclosure: DisclosureSettings,
  stage: 'PREVIEW' | 'MUTUAL',
): string[] {
  return reasons
    .filter((r) => {
      if (r.field === 'NONE') return true;
      if (r.field === 'VALUES') return false;
      const level = otherDisclosure[r.field];
      return stage === 'PREVIEW' ? level === 'PREVIEW' : level !== 'HIDDEN';
    })
    .map((r) => r.text);
}

/** Order-independent key for a pair of users (duplicate and history checks). */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}
