import { describe, expect, it } from 'vitest';
import {
  countByReason,
  DAY_MS,
  decidedToday,
  decisionOf,
  formatWait,
  lagosDay,
  nextAfter,
  oldestFirst,
  oldestWaitMs,
  reasonsFor,
  shareOlderThanDay,
  shortcutFor,
  step,
  suggestedReason,
  waitingSince,
} from './logic';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const c = (id: string, startedAgo: number, completedAgo: number | null = null) => ({
  id,
  startedAt: iso(startedAgo),
  completedAt: completedAgo == null ? null : iso(completedAgo),
});

describe('waiting time', () => {
  it('counts from the provider result, else from the start', () => {
    expect(waitingSince(c('a', 5000, 1000))).toBe(NOW - 1000);
    expect(waitingSince(c('a', 5000))).toBe(NOW - 5000);
  });

  it('sorts oldest first with a stable tie-break', () => {
    const list = [c('b', 100), c('a', 100), c('z', 900, 50), c('old', 1000)];
    expect(oldestFirst(list).map((x) => x.id)).toEqual(['old', 'a', 'b', 'z']);
  });

  it('shares and oldest wait', () => {
    const list = [c('a', 2 * DAY_MS), c('b', DAY_MS / 2), c('c', DAY_MS + 1), c('d', 60_000)];
    expect(shareOlderThanDay(list, NOW)).toBe(0.5);
    expect(oldestWaitMs(list, NOW)).toBe(2 * DAY_MS);
    expect(shareOlderThanDay([], NOW)).toBeNull();
    expect(oldestWaitMs([], NOW)).toBeNull();
  });

  it('formats waits compactly', () => {
    expect(formatWait(null)).toBe('—');
    expect(formatWait(8 * 60_000)).toBe('8m');
    expect(formatWait((5 * 60 + 12) * 60_000)).toBe('5h 12m');
    expect(formatWait(3 * DAY_MS + 4 * 3_600_000)).toBe('3d 4h');
  });
});

describe('decided today (Lagos)', () => {
  it('uses the Lagos calendar day (UTC+1)', () => {
    expect(lagosDay('2026-12-11T23:30:00Z')).toBe('2026-12-12');
    const now = Date.parse('2026-12-12T10:00:00Z');
    expect(
      decidedToday(
        [{ reviewedAt: '2026-12-11T23:30:00Z' }, { reviewedAt: '2026-12-11T22:30:00Z' }, { reviewedAt: null }, { reviewedAt: '2026-12-12T09:00:00Z' }],
        now,
      ),
    ).toBe(2);
  });
});

describe('reasons', () => {
  it('splits the DTO reasons by decision', () => {
    expect(reasonsFor('APPROVED')).toEqual(['DOCUMENT_CONFIRMED', 'MINOR_DISCREPANCY', 'PREVIOUS_ACCOUNT_CLOSED']);
    expect(reasonsFor('REJECTED')).toEqual(['MISMATCH_CONFIRMED', 'DUPLICATE_CONFIRMED', 'UNDER_18', 'INSUFFICIENT_EVIDENCE']);
    expect(decisionOf('UNDER_18')).toBe('REJECTED');
  });

  it('suggests a reason that belongs to the chosen decision', () => {
    for (const r of ['DOB_MISMATCH', 'PROVIDER_INCONCLUSIVE', 'DUPLICATE_IDENTITY', 'UNDER_18_ON_DOCUMENT', null] as const) {
      expect(decisionOf(suggestedReason(r, 'APPROVED'))).toBe('APPROVED');
      expect(decisionOf(suggestedReason(r, 'REJECTED'))).toBe('REJECTED');
    }
    expect(suggestedReason('DUPLICATE_IDENTITY', 'REJECTED')).toBe('DUPLICATE_CONFIRMED');
  });

  it('counts by reason in a fixed order, skipping empties', () => {
    expect(countByReason([{ reason: 'DUPLICATE_IDENTITY' }, { reason: 'DOB_MISMATCH' }, { reason: null }, { reason: 'DOB_MISMATCH' }])).toEqual([
      { reason: 'DOB_MISMATCH', count: 2 },
      { reason: 'DUPLICATE_IDENTITY', count: 1 },
      { reason: null, count: 1 },
    ]);
  });
});

describe('navigation', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('advances after a decision', () => {
    expect(nextAfter(list, 'b')?.id).toBe('c');
    expect(nextAfter(list, 'c')?.id).toBe('b');
    expect(nextAfter([{ id: 'a' }], 'a')).toBeNull();
    expect(nextAfter(list, 'x')?.id).toBe('a');
  });
  it('steps with clamping', () => {
    expect(step(list, 'a', -1)?.id).toBe('a');
    expect(step(list, 'a', 1)?.id).toBe('b');
    expect(step(list, 'c', 1)?.id).toBe('c');
    expect(step(list, null, 1)?.id).toBe('a');
    expect(step([], 'a', 1)).toBeNull();
  });
});

describe('shortcuts', () => {
  it('maps keys and ignores typing and modifiers', () => {
    expect(shortcutFor({ key: 'a' })).toBe('approve');
    expect(shortcutFor({ key: 'F' })).toBe('fail');
    expect(shortcutFor({ key: 'j' })).toBe('next');
    expect(shortcutFor({ key: 'k' })).toBe('prev');
    expect(shortcutFor({ key: 'Enter' })).toBe('submit');
    expect(shortcutFor({ key: 'Enter', target: { tagName: 'BUTTON' } as unknown as EventTarget })).toBeNull();
    expect(shortcutFor({ key: 'a', metaKey: true })).toBeNull();
    expect(shortcutFor({ key: 'a', target: { tagName: 'INPUT' } as unknown as EventTarget })).toBeNull();
    expect(shortcutFor({ key: 'x' })).toBeNull();
  });
});
