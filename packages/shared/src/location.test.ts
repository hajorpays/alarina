import { describe, expect, it } from 'vitest';
import {
  CITIES,
  CITY_KEYS,
  NIGERIAN_STATES,
  STATE_KEYS,
  citiesIn,
  locationAccepted,
  locationLabel,
  stateOf,
} from './location';
import { checkEligibility, scoreMatch, type MatchProfile } from './matching';
import type { GenderPairing } from './participant';

describe('Nigerian locations', () => {
  it('covers all 36 states plus the FCT', () => {
    expect(STATE_KEYS).toHaveLength(37);
    expect(NIGERIAN_STATES.FCT).toContain('Abuja');
  });
  it('places every city in a real state and keeps the original Lagos keys', () => {
    for (const c of CITY_KEYS) expect(STATE_KEYS).toContain(CITIES[c].state);
    expect(citiesIn('LAGOS')).toEqual(
      expect.arrayContaining(['YABA_SURULERE', 'LEKKI_AJAH', 'IKORODU', 'ALIMOSHO_EGBEDA']),
    );
    expect(stateOf('PORT_HARCOURT')).toBe('RIVERS');
  });
  it('labels a city with its state, or a state alone', () => {
    expect(locationLabel('LAGOS', 'YABA_SURULERE')).toBe('Yaba, Surulere & Ebute Metta, Lagos');
    expect(locationLabel('KANO', null)).toBe('Kano');
  });
});

describe('partner-location preferences', () => {
  const kanoCity = { state: 'KANO', city: 'KANO_CITY' } as const;
  const lekki = { state: 'LAGOS', city: 'LEKKI_AJAH' } as const;
  const ogunNoCity = { state: 'OGUN', city: null } as const;

  it('accepts anywhere when nothing is chosen', () => {
    expect(locationAccepted({ states: [], cities: [] }, kanoCity)).toBe(true);
  });
  it('rejects a state that was not chosen', () => {
    expect(locationAccepted({ states: ['LAGOS', 'OGUN'], cities: [] }, kanoCity)).toBe(false);
  });
  it('lets a city narrow only its own state', () => {
    const pref = { states: ['LAGOS', 'OGUN'] as const, cities: ['IKEJA_MARYLAND'] as const };
    expect(locationAccepted({ states: [...pref.states], cities: [...pref.cities] }, lekki)).toBe(
      false,
    );
    expect(
      locationAccepted({ states: [...pref.states], cities: [...pref.cities] }, ogunNoCity),
    ).toBe(true);
    expect(
      locationAccepted(
        { states: [...pref.states], cities: [...pref.cities] },
        { state: 'LAGOS', city: 'IKEJA_MARYLAND' },
      ),
    ).toBe(true);
  });
  it('does not let someone without a city slip past a city filter in that state', () => {
    expect(
      locationAccepted(
        { states: ['LAGOS'], cities: ['LEKKI_AJAH'] },
        { state: 'LAGOS', city: null },
      ),
    ).toBe(false);
  });
});

describe('matching across states', () => {
  const PAIRS: GenderPairing[] = [
    { gender: 'WOMAN', seekingGender: 'MAN' },
    { gender: 'MAN', seekingGender: 'WOMAN' },
  ];
  const base: Omit<MatchProfile, 'userId' | 'gender' | 'seekingGender'> = {
    age: 31,
    state: 'FCT',
    area: 'ABUJA_CENTRAL',
    intention: 'SERIOUS_RELATIONSHIP',
    openToMarriage: false,
    openToSerious: false,
    marriageTimeline: null,
    ageMin: 25,
    ageMax: 40,
    partnerStates: [],
    partnerAreas: [],
    hasChildren: false,
    wantsChildren: 'YES',
    smoking: 'NEVER',
    drinking: 'SOCIALLY',
    relocation: null,
    familyInvolvement: null,
    intercultural: null,
    dealBreakers: [],
    interests: ['READING'],
    faith: null,
    faithImportance: null,
    genotype: 'AA',
  };
  const b: MatchProfile = { ...base, userId: 'b', gender: 'WOMAN', seekingGender: 'MAN' };
  const d: MatchProfile = { ...base, userId: 'd', gender: 'MAN', seekingGender: 'WOMAN' };

  it('matches people outside Lagos and explains a shared city', () => {
    expect(checkEligibility(b, d, PAIRS)).toEqual([]);
    const s = scoreMatch(b, d);
    expect(s.reasons.map((r) => r.text).join(' ')).toContain('Central Abuja');
  });
  it('ranks same city above same state above different states', () => {
    const sameCity = scoreMatch(b, d).score;
    const sameState = scoreMatch(b, { ...d, area: 'ABUJA_GWARINPA_KUBWA' }).score;
    const otherState = scoreMatch(b, { ...d, state: 'KANO', area: 'KANO_CITY' }).score;
    expect(sameCity).toBeGreaterThan(sameState);
    expect(sameState).toBeGreaterThan(otherState);
  });
  it('honours a state preference in both directions', () => {
    expect(checkEligibility({ ...b, partnerStates: ['LAGOS'] }, d, PAIRS)).toContain(
      'AREA_PREFERENCE',
    );
    expect(checkEligibility(b, { ...d, partnerStates: ['KANO'] }, PAIRS)).toContain(
      'AREA_PREFERENCE',
    );
  });
});
