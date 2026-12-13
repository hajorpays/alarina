import { describe, expect, it } from 'vitest';
import { clampRound, roundLabel, staffRoles, themeChoice } from './logic';

describe('settings logic', () => {
  it('names roundness', () => {
    expect(roundLabel(0.4)).toBe('Crisp');
    expect(roundLabel(0.8)).toBe('Soft');
    expect(roundLabel(1)).toBe('Standard');
    expect(roundLabel(1.15)).toBe('Rounded');
    expect(roundLabel(1.4)).toBe('Pebble');
  });

  it('clamps and snaps roundness', () => {
    expect(clampRound(2)).toBe(1.4);
    expect(clampRound(0)).toBe(0.4);
    expect(clampRound(1.03)).toBe(1.05);
    expect(clampRound(Number.NaN)).toBe(1);
  });

  it('shows staff roles only, in a stable order', () => {
    expect(staffRoles(['ANALYST', 'MATCHMAKER', 'SUPER_ADMIN'])).toEqual(['SUPER_ADMIN', 'ANALYST']);
    expect(staffRoles([])).toEqual([]);
  });

  it('falls back to system theme', () => {
    expect(themeChoice('dark')).toBe('dark');
    expect(themeChoice('light')).toBe('light');
    expect(themeChoice(undefined)).toBe('system');
    expect(themeChoice('system')).toBe('system');
  });
});
