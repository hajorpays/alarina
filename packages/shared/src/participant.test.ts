import { describe, expect, it } from 'vitest';
import {
  ageBand,
  ageOn,
  birthdayFits,
  buildDisclosurePreview,
  defaultDisclosure,
  isLevelAllowed,
  isPairingAllowed,
  isValidIsoDate,
  latestAdultBirthday,
  parseAllowedPairings,
  type DisclosableProfile,
} from './participant';

const profile: DisclosableProfile = {
  firstName: 'Kemi',
  age: 31,
  state: 'LAGOS',
  area: 'YABA_SURULERE',
  intention: 'SERIOUS_RELATIONSHIP',
  interests: ['READING', 'TRAVEL'],
  hasChildren: false,
  wantsChildren: 'YES',
  smoking: 'NEVER',
  drinking: 'SOCIALLY',
  faith: 'CHRISTIAN',
  hasPhoto: true,
  trust: { phoneVerified: true, identityVerified: false, selfieVerified: false },
  recommendations: [],
};

describe('age helpers', () => {
  it('computes whole years in UTC, including the birthday itself', () => {
    expect(ageOn('2000-06-15', new Date('2026-06-14T23:59:00Z'))).toBe(25);
    expect(ageOn('2000-06-15', new Date('2026-06-15T00:00:00Z'))).toBe(26);
  });
  it('validates real calendar dates only', () => {
    expect(isValidIsoDate('2000-02-29')).toBe(true);
    expect(isValidIsoDate('2001-02-29')).toBe(false);
    expect(isValidIsoDate('2000-13-01')).toBe(false);
    expect(isValidIsoDate('15/06/2000')).toBe(false);
  });
  it('bands ages coarsely', () => {
    expect(ageBand(19)).toBe('18–24');
    expect(ageBand(26)).toBe('25–29');
    expect(ageBand(30)).toBe('30–34');
    expect(ageBand(49)).toBe('45–49');
    expect(ageBand(57)).toBe('50+');
  });
});

describe('gender pairings (ADR 0002)', () => {
  it('treats an empty setting as "none allowed"', () => {
    expect(parseAllowedPairings('')).toEqual([]);
  });
  it('parses and checks configured pairings', () => {
    const p = parseAllowedPairings('WOMAN:MAN, MAN:WOMAN')!;
    expect(isPairingAllowed(p, { gender: 'WOMAN', seekingGender: 'MAN' })).toBe(true);
    expect(isPairingAllowed(p, { gender: 'WOMAN', seekingGender: 'WOMAN' })).toBe(false);
  });
  it('rejects malformed configuration', () => {
    expect(parseAllowedPairings('WOMAN')).toBeNull();
    expect(parseAllowedPairings('WOMAN:ROBOT')).toBeNull();
    expect(parseAllowedPairings('WOMAN:MAN:X')).toBeNull();
  });
});

describe('disclosure preview', () => {
  it('never puts the name in the anonymous preview and coarsens age', () => {
    const p = buildDisclosurePreview(profile, defaultDisclosure());
    const previewText = JSON.stringify(p.anonymousPreview);
    expect(previewText).not.toContain('Kemi');
    expect(p.anonymousPreview).toContainEqual({ label: 'Age', value: '30–34' });
    expect(p.afterMutualApproval[0]).toEqual({ label: 'First name', value: 'Kemi' });
    expect(p.afterMutualApproval).toContainEqual({ label: 'Age', value: '31' });
  });
  it('never shows a photo in the preview, and only after mutual approval when shared', () => {
    const hidden = buildDisclosurePreview(profile, defaultDisclosure());
    expect(JSON.stringify(hidden)).not.toContain('Photo');
    const shared = buildDisclosurePreview(profile, { ...defaultDisclosure(), PHOTO: 'AFTER_MUTUAL' });
    expect(JSON.stringify(shared.anonymousPreview)).not.toContain('Photo');
    expect(shared.afterMutualApproval).toContainEqual({ label: 'Photo', value: 'Your photo' });
    const none = buildDisclosurePreview({ ...profile, hasPhoto: false }, { ...defaultDisclosure(), PHOTO: 'AFTER_MUTUAL' });
    expect(JSON.stringify(none)).not.toContain('Photo');
  });
  it('keeps faith hidden by default and respects HIDDEN everywhere', () => {
    expect(JSON.stringify(buildDisclosurePreview(profile, defaultDisclosure()))).not.toContain(
      'Christian',
    );
    const p = buildDisclosurePreview(profile, {
      AGE: 'HIDDEN',
      AREA: 'HIDDEN',
      INTERESTS: 'HIDDEN',
      LIFESTYLE: 'HIDDEN',
      FAITH: 'HIDDEN',
      RECOMMENDATIONS: 'HIDDEN',
      PHOTO: 'HIDDEN',
    });
    expect(p.anonymousPreview.map((i) => i.label)).toEqual(['Trust', 'Looking for']);
    expect(p.afterMutualApproval.map((i) => i.label)).toEqual(['First name']);
  });
  it('shows faith after mutual approval only when allowed', () => {
    const p = buildDisclosurePreview(profile, { ...defaultDisclosure(), FAITH: 'AFTER_MUTUAL' });
    expect(p.afterMutualApproval).toContainEqual({ label: 'Faith', value: 'Christian' });
    expect(JSON.stringify(p.anonymousPreview)).not.toContain('Christian');
  });
  it('does not allow sensitive fields in the anonymous preview', () => {
    expect(isLevelAllowed('FAITH', 'PREVIEW')).toBe(false);
    expect(isLevelAllowed('LIFESTYLE', 'PREVIEW')).toBe(false);
    expect(isLevelAllowed('AREA', 'PREVIEW')).toBe(true);
  });
  describe('trust and recommendations', () => {
    const verified: DisclosableProfile = {
      ...profile,
      trust: { phoneVerified: true, identityVerified: true, selfieVerified: true },
      recommendations: [
        { relationship: 'COLLEAGUE', acquaintance: 'THREE_TO_10_YEARS', note: 'Kind and steady.' },
        { relationship: 'FRIEND', acquaintance: null, note: null },
      ],
    };
    it('shows separate indicators in the preview and never the recommender', () => {
      const p = buildDisclosurePreview(verified, defaultDisclosure());
      expect(p.anonymousPreview[0]).toEqual({
        label: 'Trust',
        value:
          'Phone verified · Identity verified · Selfie verified · Recommended by several friends · Intention confirmed',
      });
      expect(JSON.stringify(p.anonymousPreview)).not.toContain('Kind and steady');
      expect(p.afterMutualApproval).toContainEqual({
        label: 'Recommendation',
        value: 'From a colleague, known 3–10 years: “Kind and steady.”',
      });
      expect(p.afterMutualApproval).toContainEqual({
        label: 'Recommendation',
        value: 'From a friend',
      });
    });
    it('holds recommendations back until mutual approval, or entirely, when asked', () => {
      const after = buildDisclosurePreview(verified, {
        ...defaultDisclosure(),
        RECOMMENDATIONS: 'AFTER_MUTUAL',
      });
      expect(after.anonymousPreview[0]!.value).not.toContain('Recommended');
      expect(after.afterMutualApproval).toContainEqual({
        label: 'Trust',
        value: 'Recommended by several friends',
      });
      const hidden = buildDisclosurePreview(verified, {
        ...defaultDisclosure(),
        RECOMMENDATIONS: 'HIDDEN',
      });
      expect(JSON.stringify(hidden)).not.toMatch(/Recommend/);
    });
  });
});

describe('birthday lists', () => {
  const latest = latestAdultBirthday(new Date(2027, 0, 2, 12));

  it('stops at people who are 18 today', () => {
    expect(latest).toBe('2009-01-02');
    expect(birthdayFits({ y: 2009, m: 1, d: 2 }, latest)).toBe(true);
    expect(birthdayFits({ y: 2009, m: 1, d: 3 }, latest)).toBe(false);
    expect(birthdayFits({ y: 2009, m: 2, d: 0 }, latest)).toBe(false);
    expect(birthdayFits({ y: 2009, m: 0, d: 3 }, latest)).toBe(false);
    expect(birthdayFits({ y: 2010, m: 0, d: 0 }, latest)).toBe(false);
  });

  it('only allows real dates', () => {
    expect(birthdayFits({ y: 0, m: 2, d: 29 }, latest)).toBe(true);
    expect(birthdayFits({ y: 1996, m: 2, d: 29 }, latest)).toBe(true);
    expect(birthdayFits({ y: 1995, m: 2, d: 29 }, latest)).toBe(false);
    expect(birthdayFits({ y: 0, m: 2, d: 30 }, latest)).toBe(false);
  });
});
