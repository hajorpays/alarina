import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import {
  canSend,
  DAY_MS,
  deadlineLabel,
  deadlineOf,
  isUnread,
  REAUTH_MESSAGE,
  remaining,
  soonestDue,
  staffMessage,
  validContact,
  waitTone,
} from './logic';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW - d * DAY_MS).toISOString();

describe('deadlineOf', () => {
  it('is ok with plenty of time', () => {
    const d = deadlineOf(daysAgo(1), NOW);
    expect(d.tone).toBe('ok');
    expect(d.daysLeft).toBe(29);
    expect(deadlineLabel(d)).toBe('29 days left');
  });
  it('turns soon within a week', () => {
    const d = deadlineOf(daysAgo(25), NOW);
    expect(d.tone).toBe('soon');
    expect(deadlineLabel(d)).toBe('5 days left');
  });
  it('is due today on the day', () => {
    const d = deadlineOf(daysAgo(30), NOW);
    expect(d.daysLeft).toBe(0);
    expect(deadlineLabel(d)).toBe('Due today');
    expect(d.tone).toBe('soon');
  });
  it('is over once past', () => {
    const d = deadlineOf(daysAgo(32), NOW);
    expect(d.tone).toBe('over');
    expect(deadlineLabel(d)).toBe('2 days over');
  });
});

describe('soonestDue', () => {
  it('ignores closed requests and picks the oldest open one', () => {
    const d = soonestDue(
      [
        { status: 'COMPLETED', createdAt: daysAgo(40) },
        { status: 'RECEIVED', createdAt: daysAgo(3) },
        { status: 'IN_PROGRESS', createdAt: daysAgo(20) },
      ],
      NOW,
    );
    expect(d?.daysLeft).toBe(10);
  });
  it('is null with nothing open', () => {
    expect(soonestDue([], NOW)).toBeNull();
    expect(soonestDue(undefined, NOW)).toBeNull();
  });
});

describe('waitTone', () => {
  it('only colours threads waiting on the team', () => {
    expect(waitTone('ANSWERED', daysAgo(5), NOW)).toBe('neutral');
    expect(waitTone('OPEN', daysAgo(0.5), NOW)).toBe('neutral');
    expect(waitTone('OPEN', daysAgo(2), NOW)).toBe('warn');
    expect(waitTone('OPEN', daysAgo(4), NOW)).toBe('bad');
  });
});

describe('isUnread', () => {
  const t = { id: 'a', status: 'OPEN' as const, lastMessageAt: daysAgo(1) };
  it('is unread until opened at this message', () => {
    expect(isUnread(t, {})).toBe(true);
    expect(isUnread(t, { a: t.lastMessageAt })).toBe(false);
    expect(isUnread(t, { a: daysAgo(2) })).toBe(true);
  });
  it('is never unread once answered', () => {
    expect(isUnread({ ...t, status: 'ANSWERED' }, {})).toBe(false);
  });
});

describe('composer limits', () => {
  it('counts remaining characters and refuses blank or long replies', () => {
    expect(remaining('hello', 10)).toBe(5);
    expect(canSend('   ', 10)).toBe(false);
    expect(canSend('hi', 10)).toBe(true);
    expect(canSend('x'.repeat(11), 10)).toBe(false);
  });
});

describe('validContact', () => {
  it('accepts a Nigerian mobile or an email', () => {
    expect(validContact('0803 123 4567')).toBe(true);
    expect(validContact('+234 803 123 4567')).toBe(true);
    expect(validContact('ada@example.com')).toBe(true);
    expect(validContact('12345')).toBe(false);
    expect(validContact('  ')).toBe(false);
  });
});

describe('staffMessage', () => {
  it('asks for a fresh sign-in on REAUTH_REQUIRED', () => {
    expect(staffMessage(new ApiError(403, 'REAUTH_REQUIRED', 'x', {}))).toBe(REAUTH_MESSAGE);
  });
  it('passes other API messages through', () => {
    expect(staffMessage(new ApiError(403, 'SELF_REVIEW', 'Another agent must handle your own request.', {}))).toBe(
      'Another agent must handle your own request.',
    );
    expect(staffMessage('nope')).toMatch(/Something went wrong/);
  });
});
