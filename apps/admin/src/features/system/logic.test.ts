import { describe, expect, it } from 'vitest';
import type { SystemView } from '@alarina/shared';
import { dayTone, duration, overall, reasonText, uptimeText } from './logic';

const view = (statuses: string[], monitoring = true) =>
  ({ monitoring, components: statuses.map((status) => ({ status })) }) as unknown as SystemView;

describe('System page logic', () => {
  it('sums up what needs attention, worst first', () => {
    expect(overall(undefined).label).toBe('Checking…');
    expect(overall(view(['ok', 'ok', 'off']))).toEqual({ tone: 'ok', label: 'All systems working' });
    expect(overall(view(['ok', 'slow']))).toEqual({ tone: 'warn', label: '1 part slow' });
    expect(overall(view(['down', 'slow', 'down']))).toEqual({ tone: 'bad', label: '2 parts down' });
    expect(overall(view(['ok'], false)).label).toBe('Monitoring is off');
  });

  it('formats uptime without rounding up to 100%', () => {
    expect(uptimeText(null)).toBe('—');
    expect(uptimeText(1)).toBe('100%');
    expect(uptimeText(0.99989)).toBe('99.98%');
  });

  it('reads durations and reasons', () => {
    const t = '2026-12-24T10:00:00Z';
    expect(duration(t, '2026-12-24T10:00:20Z')).toBe('under a minute');
    expect(duration(t, '2026-12-24T12:05:00Z')).toBe('2 h 5 min');
    expect(duration(t, '2026-12-27T14:00:00Z')).toBe('3 d 4 h');
    expect(reasonText('timeout')).toBe('Not answering in time');
    expect(reasonText('some_code')).toBe('some code');
  });

  it('colours days by how long things were down', () => {
    expect(dayTone({ day: 'd', downMinutes: 0, slowMinutes: 0, tracked: false })).toBe('none');
    expect(dayTone({ day: 'd', downMinutes: 0, slowMinutes: 0, tracked: true })).toBe('ok');
    expect(dayTone({ day: 'd', downMinutes: 0, slowMinutes: 5, tracked: true })).toBe('slow');
    expect(dayTone({ day: 'd', downMinutes: 4, slowMinutes: 0, tracked: true })).toBe('minor');
    expect(dayTone({ day: 'd', downMinutes: 45, slowMinutes: 0, tracked: true })).toBe('major');
  });
});
