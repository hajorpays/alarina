import { describe, expect, it } from 'vitest';
import { goalProgress, readiness, toGo } from './logic';

describe('launch page', () => {
  it('progress: more is better for counts, closer to even is better for balance', () => {
    expect(goalProgress({ key: 'LAGOS', value: 75, target: 150, met: false })).toBe(0.5);
    expect(goalProgress({ key: 'LAGOS', value: 900, target: 150, met: true })).toBe(1);
    expect(goalProgress({ key: 'BALANCE', value: 55, target: 60, met: true })).toBe(1);
    expect(goalProgress({ key: 'BALANCE', value: 80, target: 60, met: false })).toBe(0.5);
    expect(goalProgress({ key: 'FITS', value: null, target: 70, met: false })).toBe(0);
  });
  it('is ready only when every goal is met', () => {
    const g = (met: boolean) => ({ key: 'LAGOS' as const, value: 1, target: 1, met });
    expect(readiness({ goals: [g(true), g(false), g(true)] })).toMatchObject({ met: 2, ready: false });
    expect(readiness({ goals: [g(true), g(true), g(true)] }).ready).toBe(true);
  });
  it('says how many more a circle needs', () => expect(toGo(3)).toBe('2 more to reach 5'));
});
