import { describe, expect, it } from 'vitest';
import { areIntentionsCompatible, type IntentionSelection } from './intentions';

const M: IntentionSelection = { intention: 'MARRIAGE_ORIENTED' };
const S: IntentionSelection = { intention: 'SERIOUS_RELATIONSHIP' };
const SopenM: IntentionSelection = { intention: 'SERIOUS_RELATIONSHIP', openToMarriage: true };
const E: IntentionSelection = { intention: 'OPEN_TO_EXPLORING' };
const EopenS: IntentionSelection = { intention: 'OPEN_TO_EXPLORING', openToSerious: true };

describe('areIntentionsCompatible (ADR 0003)', () => {
  it('matches identical intentions', () => {
    expect(areIntentionsCompatible(M, M)).toBe(true);
    expect(areIntentionsCompatible(S, S)).toBe(true);
    expect(areIntentionsCompatible(E, E)).toBe(true);
  });

  it('matches Marriage with Serious only when Serious is open to marriage', () => {
    expect(areIntentionsCompatible(M, S)).toBe(false);
    expect(areIntentionsCompatible(M, SopenM)).toBe(true);
    expect(areIntentionsCompatible(SopenM, M)).toBe(true);
  });

  it('matches Serious with Exploring only when Exploring is open to serious', () => {
    expect(areIntentionsCompatible(S, E)).toBe(false);
    expect(areIntentionsCompatible(S, EopenS)).toBe(true);
    expect(areIntentionsCompatible(EopenS, S)).toBe(true);
  });

  it('never matches Marriage with Exploring, regardless of flags', () => {
    expect(areIntentionsCompatible(M, E)).toBe(false);
    expect(areIntentionsCompatible(M, EopenS)).toBe(false);
    expect(areIntentionsCompatible({ ...M, openToSerious: true }, EopenS)).toBe(false);
  });

  it('ignores openToMarriage set on the wrong party', () => {
    expect(areIntentionsCompatible({ ...M, openToMarriage: true }, S)).toBe(false);
  });
});
