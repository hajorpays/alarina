import { describe, expect, it } from 'vitest';
import { checkEligibility, pairKey, reasonsFor, scoreMatch, type MatchProfile } from './matching';
import { defaultDisclosure, type GenderPairing } from './participant';
import { facilitatorVisibleStatus, referrerVisibleStatus } from './introductions';

const PAIRS: GenderPairing[] = [
  { gender: 'WOMAN', seekingGender: 'MAN' },
  { gender: 'MAN', seekingGender: 'WOMAN' },
];

const base: Omit<MatchProfile, 'userId' | 'gender' | 'seekingGender'> = {
  age: 31,
  state: 'LAGOS',
  area: 'YABA_SURULERE',
  intention: 'SERIOUS_RELATIONSHIP',
  openToMarriage: true,
  openToSerious: false,
  marriageTimeline: 'WITHIN_2_4_YEARS',
  ageMin: 27,
  ageMax: 38,
  partnerStates: [],
  partnerAreas: [],
  hasChildren: false,
  wantsChildren: 'YES',
  smoking: 'NEVER',
  drinking: 'SOCIALLY',
  relocation: 'MAYBE',
  familyInvolvement: 'SOME',
  intercultural: 'YES',
  dealBreakers: [],
  interests: ['READING', 'TRAVEL', 'COOKING'],
  faith: null,
  faithImportance: null,
  genotype: 'AA',
};
const b: MatchProfile = { ...base, userId: 'b', gender: 'WOMAN', seekingGender: 'MAN' };
const d: MatchProfile = {
  ...base,
  userId: 'd',
  gender: 'MAN',
  seekingGender: 'WOMAN',
  age: 34,
  interests: ['TRAVEL', 'FOOTBALL'],
};

describe('eligibility (hard constraints)', () => {
  it('genotype (ADR 0038): two possible carriers never see each other; AA meets anyone', () => {
    const g = (x: MatchProfile, genotype: MatchProfile['genotype']) => ({ ...x, genotype });
    expect(checkEligibility(g(b, 'AS'), g(d, 'AS'), PAIRS)).toContain('GENOTYPE');
    expect(checkEligibility(g(b, 'AS'), g(d, 'SS'), PAIRS)).toContain('GENOTYPE');
    expect(checkEligibility(g(b, 'SS'), g(d, 'AS'), PAIRS)).toContain('GENOTYPE');
    expect(checkEligibility(g(b, 'AC'), g(d, 'SC'), PAIRS)).toContain('GENOTYPE');
    expect(checkEligibility(g(b, 'UNKNOWN'), g(d, 'AS'), PAIRS)).toContain('GENOTYPE');
    expect(checkEligibility(g(b, null), g(d, null), PAIRS)).toContain('GENOTYPE');
    expect(checkEligibility(g(b, 'AA'), g(d, 'SS'), PAIRS)).toEqual([]);
    expect(checkEligibility(g(b, 'AS'), g(d, 'AA'), PAIRS)).toEqual([]);
    expect(checkEligibility(g(b, 'UNKNOWN'), g(d, 'AA'), PAIRS)).toEqual([]);
  });
  it('accepts a compatible pair, in both orders', () => {
    expect(checkEligibility(b, d, PAIRS)).toEqual([]);
    expect(checkEligibility(d, b, PAIRS)).toEqual([]);
  });
  it('refuses pairings that are not configured, or with no configuration at all', () => {
    expect(checkEligibility(b, d, [])).toContain('PAIRING');
    expect(checkEligibility(b, { ...d, gender: 'WOMAN' }, PAIRS)).toContain('PAIRING');
  });
  it('applies the intention matrix (ADR 0003)', () => {
    expect(
      checkEligibility(
        { ...b, intention: 'MARRIAGE_ORIENTED' },
        { ...d, intention: 'OPEN_TO_EXPLORING' },
        PAIRS,
      ),
    ).toContain('INTENTION');
  });
  it('respects age ranges and areas in both directions', () => {
    expect(checkEligibility({ ...b, ageMax: 33 }, d, PAIRS)).toContain('AGE_PREFERENCE');
    expect(checkEligibility(b, { ...d, ageMin: 32 }, PAIRS)).toContain('AGE_PREFERENCE');
    expect(checkEligibility({ ...b, partnerAreas: ['IKORODU'] }, d, PAIRS)).toContain(
      'AREA_PREFERENCE',
    );
  });
  it('treats every deal-breaker as absolute', () => {
    expect(
      checkEligibility(
        { ...b, dealBreakers: ['PARTNER_SMOKES'] },
        { ...d, smoking: 'SOMETIMES' },
        PAIRS,
      ),
    ).toContain('DEAL_BREAKER');
    expect(
      checkEligibility(b, { ...d, dealBreakers: ['PARTNER_WANTS_CHILDREN'] }, PAIRS),
    ).toContain('DEAL_BREAKER');
  });
  it('requires the same faith only when someone made it essential', () => {
    const essential = { ...b, faith: 'MUSLIM' as const, faithImportance: 'ESSENTIAL' as const };
    expect(checkEligibility(essential, d, PAIRS)).toContain('FAITH_ESSENTIAL');
    expect(checkEligibility(essential, { ...d, faith: 'MUSLIM' }, PAIRS)).toEqual([]);
    expect(checkEligibility({ ...essential, faithImportance: 'PREFERRED' }, d, PAIRS)).toEqual([]);
  });
  it('never pairs anyone under 18', () => {
    expect(checkEligibility({ ...b, age: 17, ageMin: 18 }, d, PAIRS)).toContain('UNDER_18');
  });
});

describe('scoring and reasons', () => {
  it('is symmetric, bounded and explains itself', () => {
    const r1 = scoreMatch(b, d);
    const r2 = scoreMatch(d, b);
    expect(r1.score).toBeCloseTo(r2.score, 3);
    expect(r1.score).toBeGreaterThan(0.5);
    expect(r1.score).toBeLessThanOrEqual(1);
    expect(r1.reasons.map((r) => r.key)).toEqual(
      expect.arrayContaining(['intention', 'preferences', 'area', 'interests', 'children']),
    );
  });
  it('scores closer lifestyles higher', () => {
    const close = scoreMatch(b, d).score;
    const far = scoreMatch(b, { ...d, drinking: 'REGULARLY', wantsChildren: 'UNSURE' }).score;
    expect(close).toBeGreaterThan(far);
  });
  it('shows a reason only when the other person allows that field at this stage', () => {
    const { reasons } = scoreMatch(b, d);
    const preview = reasonsFor(reasons, defaultDisclosure(), 'PREVIEW');
    expect(preview.join(' ')).toContain('Yaba'); // AREA is in the preview by default
    expect(preview.join(' ')).not.toMatch(/interests|children|smokes|marriage timing/i);
    const mutual = reasonsFor(reasons, defaultDisclosure(), 'MUTUAL');
    expect(mutual.join(' ')).toMatch(/Travel/);
    expect(mutual.join(' ')).toMatch(/want children/);
    const hidden = reasonsFor(reasons, { ...defaultDisclosure(), AREA: 'HIDDEN' }, 'MUTUAL');
    expect(hidden.join(' ')).not.toContain('Yaba');
  });
  it('never shows values reasons to participants', () => {
    const { reasons } = scoreMatch(b, d);
    expect(reasons.some((r) => r.field === 'VALUES')).toBe(true);
    expect(reasonsFor(reasons, defaultDisclosure(), 'MUTUAL').join(' ')).not.toMatch(
      /timing|family/,
    );
  });
});

describe('visible statuses and keys', () => {
  it('hides declines from matchmakers and referrers', () => {
    expect(facilitatorVisibleStatus('DECLINED')).toBe('CLOSED');
    expect(facilitatorVisibleStatus('CONFIRMED')).toBe('CLOSED');
    expect(facilitatorVisibleStatus('QUEUED')).toBe('IN_PROGRESS');
    expect(referrerVisibleStatus('DECLINED')).toBe('CLOSED');
  });
  it('makes pair keys order-independent', () => {
    expect(pairKey('b', 'a')).toBe(pairKey('a', 'b'));
  });
});
