import { describe, expect, it } from 'vitest';
import { median, rate, suppress } from './analytics';

const LABELS = { A: 'A', B: 'B', C: 'C', D: 'D' };

describe('suppress', () => {
  it('leaves cells at or above the threshold and zero cells visible', () => {
    const b = suppress({ A: 5, B: 12, C: 0 }, LABELS);
    expect(b.cells.map((c) => c.count)).toEqual([5, 12, 0, 0]);
    expect(b.suppressed).toBe(false);
  });

  it('hides every small cell', () => {
    const b = suppress({ A: 1, B: 4, C: 20, D: 9 }, LABELS);
    expect(b.cells.map((c) => c.count)).toEqual([null, null, 20, 9]);
    expect(b.suppressed).toBe(true);
  });

  it('hides a second cell when only one is small, so it cannot be derived', () => {
    const b = suppress({ A: 2, B: 30, C: 8, D: 11 }, LABELS);
    expect(b.cells.map((c) => c.count)).toEqual([null, 30, null, 11]);
  });

  it('respects a custom threshold', () => {
    expect(suppress({ A: 9, B: 10 }, { A: 'A', B: 'B' }, 10).cells[0]!.count).toBeNull();
  });
});

describe('rate', () => {
  it('distinguishes no data from zero', () => {
    expect(rate(0, 0)).toMatchObject({ status: 'NO_DATA', rate: null });
    expect(rate(0, 4)).toMatchObject({ status: 'OK', rate: 0 });
    expect(rate(1, 4).rate).toBe(0.25);
  });
});

describe('median', () => {
  it('handles odd, even and empty inputs', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});
