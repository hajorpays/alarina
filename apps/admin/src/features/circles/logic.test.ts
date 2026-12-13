import type { AdminCircleRow } from '@alarina/shared';
import { describe, expect, it } from 'vitest';
import { circleName, listPath, openingLabel, openingProgress, parseState, share, summarise } from './logic';

const row = (o: Partial<AdminCircleRow>): AdminCircleRow => ({
  id: 'c1', name: null, state: 'OPEN', createdAt: '2026-12-01T00:00:00Z', memberCount: 3, coordinatorId: 'u1',
  sisterCircleActive: false, openJoinRequests: 0, activePasses: 0, ...o,
});

describe('summarise', () => {
  it('totals the loaded circles', () => {
    const s = summarise([
      row({ state: 'FORMING', memberCount: 1 }),
      row({ state: 'OPEN', openJoinRequests: 2, activePasses: 1, sisterCircleActive: true }),
      row({ state: 'LISTED', memberCount: 6, openJoinRequests: 1 }),
    ]);
    expect(s).toEqual({ total: 3, byState: { FORMING: 1, OPEN: 1, LISTED: 1 }, members: 10, sisterActive: 1, openJoinRequests: 3, activePasses: 1, waiting: 2 });
    expect(share(s, 'LISTED')).toBeCloseTo(1 / 3);
  });
  it('is zero, not NaN, when empty', () => {
    const s = summarise([]);
    expect(s.total).toBe(0);
    expect(share(s, 'OPEN')).toBe(0);
  });
});

describe('helpers', () => {
  it('builds list paths and parses state', () => {
    expect(listPath('ALL')).toBe('/admin/circles?limit=50');
    expect(listPath('FORMING')).toBe('/admin/circles?state=FORMING&limit=50');
    expect(parseState('LISTED')).toBe('LISTED');
    expect(parseState('CLOSED')).toBe('ALL');
  });
  it('measures progress toward opening', () => {
    expect(openingProgress(1)).toBe(0.5);
    expect(openingProgress(5)).toBe(1);
    expect(openingLabel(1)).toBe('1 more to open');
    expect(openingLabel(2)).toBe('Open');
  });
  it('names circles', () => {
    expect(circleName({ name: ' Lagos Ladies ' })).toBe('Lagos Ladies');
    expect(circleName({ name: null }, 'Tolu')).toBe('Tolu’s circle');
    expect(circleName({ name: null })).toBeNull();
  });
});
