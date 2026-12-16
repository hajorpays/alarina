import { describe, expect, it } from 'vitest';
import {
  inQuietHours,
  lagosDayStart,
  lagosHour,
  nextLagosHour,
  notificationSmsText,
} from './notifications';

describe('notificationSmsText', () => {
  const text = notificationSmsText('https://alarina.example/');

  it('is one generic line that links to the signed-in home', () => {
    expect(text).toBe('MyAlárinà: you have an update. See it at https://alarina.example/home');
  });

  it.each([
    'date',
    'dating',
    'match',
    'love',
    'romance',
    'relationship',
    'single',
    'partner',
    'introduc',
    'message from',
    'verif',
    'recommend',
  ])('never mentions "%s"', (word) => {
    expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${word}`));
  });

  it('fits in one SMS segment', () => {
    // Non-GSM characters (á) switch to UCS-2, which allows 70 characters per segment.
    expect(notificationSmsText('https://alarina.ng').length).toBeLessThanOrEqual(70);
  });
});

describe('Lagos time', () => {
  it('is UTC+1', () => {
    expect(lagosHour(new Date('2026-11-10T21:30:00Z'))).toBe(22);
    expect(lagosHour(new Date('2026-11-10T23:30:00Z'))).toBe(0);
  });

  it('day start is midnight Lagos', () => {
    expect(lagosDayStart(new Date('2026-11-10T23:30:00Z')).toISOString()).toBe(
      '2026-11-10T23:00:00.000Z',
    );
    expect(lagosDayStart(new Date('2026-11-10T22:59:00Z')).toISOString()).toBe(
      '2026-11-09T23:00:00.000Z',
    );
  });

  it('quiet hours wrap midnight', () => {
    expect(inQuietHours(new Date('2026-11-10T20:59:00Z'), 22, 7)).toBe(false); // 21:59
    expect(inQuietHours(new Date('2026-11-10T21:00:00Z'), 22, 7)).toBe(true); // 22:00
    expect(inQuietHours(new Date('2026-11-11T05:59:00Z'), 22, 7)).toBe(true); // 06:59
    expect(inQuietHours(new Date('2026-11-11T06:00:00Z'), 22, 7)).toBe(false); // 07:00
    expect(inQuietHours(new Date('2026-11-11T10:00:00Z'), 9, 17)).toBe(true);
    expect(inQuietHours(new Date('2026-11-11T10:00:00Z'), 7, 7)).toBe(false);
  });

  it('next 07:00 Lagos', () => {
    expect(nextLagosHour(new Date('2026-11-10T21:30:00Z'), 7).toISOString()).toBe(
      '2026-11-11T06:00:00.000Z',
    );
    expect(nextLagosHour(new Date('2026-11-11T03:00:00Z'), 7).toISOString()).toBe(
      '2026-11-11T06:00:00.000Z',
    );
    expect(nextLagosHour(new Date('2026-11-11T06:00:00Z'), 7).toISOString()).toBe(
      '2026-11-12T06:00:00.000Z',
    );
  });
});
