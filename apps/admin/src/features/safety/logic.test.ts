import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import {
  actionErrorMessage,
  categoryCounts,
  countLabel,
  isRestrictive,
  oldestFirst,
  oldestWaiting,
  reasonsForDecision,
  shareWaitingUnder,
  suggestedReason,
  urgency,
  waitLabel,
} from './logic';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

describe('urgency and wait', () => {
  it('grades by age', () => {
    expect(urgency(hoursAgo(1), NOW)).toBe('fresh');
    expect(urgency(hoursAgo(30), NOW)).toBe('aging');
    expect(urgency(hoursAgo(80), NOW)).toBe('overdue');
  });
  it('labels compactly', () => {
    expect(waitLabel(hoursAgo(0), NOW)).toBe('1 min');
    expect(waitLabel(hoursAgo(0.5), NOW)).toBe('30 min');
    expect(waitLabel(hoursAgo(5), NOW)).toBe('5 h');
    expect(waitLabel(hoursAgo(50), NOW)).toBe('2 d');
  });
});

describe('queues', () => {
  it('sorts oldest first without mutating', () => {
    const items = [{ createdAt: hoursAgo(1) }, { createdAt: hoursAgo(9) }];
    const sorted = oldestFirst(items);
    expect(sorted[0]).toBe(items[1]);
    expect(items[0]!.createdAt).toBe(hoursAgo(1));
  });
  it('finds the oldest across lists, null when empty', () => {
    expect(oldestWaiting([undefined, []])).toBeNull();
    expect(oldestWaiting([[{ createdAt: hoursAgo(2) }], undefined, [{ createdAt: hoursAgo(7) }]])).toBe(hoursAgo(7));
  });
  it('shares under 24h, null (not zero) when empty', () => {
    expect(shareWaitingUnder([], NOW)).toBeNull();
    expect(shareWaitingUnder([{ createdAt: hoursAgo(1) }, { createdAt: hoursAgo(30) }], NOW)).toBe(0.5);
  });
  it('counts categories busiest first', () => {
    const c = categoryCounts([{ category: 'HOOKUP_OR_PAID' }, { category: 'HARASSMENT' }, { category: 'HOOKUP_OR_PAID' }]);
    expect(c[0]).toEqual({ key: 'HOOKUP_OR_PAID', label: 'Looking for sex or paid dating', count: 2 });
    expect(c).toHaveLength(2);
  });
  it('shows the cap as "100+"', () => {
    expect(countLabel(4)).toBe('4');
    expect(countLabel(100)).toBe('100+');
  });
});

describe('decisions', () => {
  it('asks first for anything restrictive', () => {
    expect(isRestrictive('NO_ACTION')).toBe(false);
    expect(isRestrictive('MATCHING_RESTRICTED')).toBe(true);
    expect(isRestrictive('SUSPENDED')).toBe(true);
  });
  it('offers fitting reasons and never APPEAL_UPHELD', () => {
    expect(reasonsForDecision('NO_ACTION')).toEqual(['NOT_A_VIOLATION', 'INSUFFICIENT_EVIDENCE']);
    const r = reasonsForDecision('SUSPENDED');
    expect(r).toContain('HARASSMENT');
    expect(r).not.toContain('APPEAL_UPHELD');
    expect(r).not.toContain('NOT_A_VIOLATION');
  });
  it('suggests a reason that is in the offered list', () => {
    expect(suggestedReason('NO_ACTION', 'HARASSMENT')).toBe('NOT_A_VIOLATION');
    expect(suggestedReason('SUSPENDED', 'SCAM_OR_FRAUD')).toBe('FRAUD');
    expect(suggestedReason('SUSPENDED', 'HOOKUP_OR_PAID')).toBeNull();
    for (const cat of ['HARASSMENT', 'INAPPROPRIATE_CONTENT', 'SCAM_OR_FRAUD', 'FAKE_PROFILE', 'UNDERAGE', 'SAFETY_CONCERN'] as const) {
      expect(reasonsForDecision('MATCHING_RESTRICTED')).toContain(suggestedReason('MATCHING_RESTRICTED', cat));
    }
  });
  it('turns a step-up refusal into a sign-in hint', () => {
    expect(actionErrorMessage(new ApiError(403, 'REAUTH_REQUIRED', 'x', {}))).toMatch(/sign in again/);
    expect(actionErrorMessage(new ApiError(403, 'SELF_REVIEW', 'You cannot review a case you are part of.', {}))).toMatch(/part of/);
  });
});
