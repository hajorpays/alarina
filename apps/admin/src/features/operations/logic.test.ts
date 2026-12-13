import { describe, expect, it } from 'vitest';
import { PAUSABLE_SURFACE_KEYS } from '@alarina/shared';
import { countBy, PAUSE_EFFECTS, pauseSummary, partySummary, runHeadline, type MatchingRunResult } from './logic';

const base: MatchingRunResult = { ran: true, expired: 0, activated: 0, evaluated: 0, eligible: 0, proposed: 0 };

describe('pauseSummary', () => {
  it('shows a dash while loading, never "all running"', () => {
    expect(pauseSummary(undefined)).toEqual({ label: '—', tone: 'neutral' });
  });
  it('says all running when nothing is paused', () => {
    expect(pauseSummary([{ paused: false }, { paused: false }])).toEqual({ label: 'All running', tone: 'ok' });
  });
  it('counts paused surfaces', () => {
    expect(pauseSummary([{ paused: true }, { paused: false }, { paused: true }])).toEqual({ label: '2 paused', tone: 'bad' });
  });
});

describe('PAUSE_EFFECTS', () => {
  it('describes every pausable surface', () => {
    for (const s of PAUSABLE_SURFACE_KEYS) expect(PAUSE_EFFECTS[s]?.stops).toBeTruthy();
  });
});

describe('runHeadline', () => {
  it('reports new pairs', () => {
    expect(runHeadline({ ...base, proposed: 1 })).toContain('1 new pair ');
    expect(runHeadline({ ...base, proposed: 3 })).toContain('3 new pairs');
  });
  it('explains a run that did not discover', () => {
    expect(runHeadline({ ...base, ran: false, reason: 'PAUSED' })).toMatch(/paused/i);
    expect(runHeadline({ ...base, ran: false, reason: 'PROPOSALS_OFF' })).toMatch(/off/i);
    expect(runHeadline({ ...base, ran: false, reason: 'PAIRINGS_NOT_CONFIGURED' })).toMatch(/pairings/i);
  });
});

describe('partySummary', () => {
  it('counts answers without saying which way anyone answered', () => {
    const s = partySummary([
      { joined: true, response: 'APPROVED' },
      { joined: true, response: 'DECLINED' },
    ]);
    expect(s).toBe('2 of 2 joined · 2 answered');
    expect(s).not.toMatch(/declin|approv/i);
  });
  it('counts people not yet joined', () => {
    expect(partySummary([{ joined: false, response: 'PENDING' }, { joined: true, response: 'PENDING' }])).toBe('1 of 2 joined · 0 answered');
  });
});

describe('countBy', () => {
  it('counts listed keys and ignores others', () => {
    const rows = [{ s: 'A' }, { s: 'B' }, { s: 'A' }, { s: 'C' }];
    expect(countBy(rows, ['A', 'B'] as const, (r) => r.s as 'A')).toEqual({ A: 2, B: 1 });
  });
});
