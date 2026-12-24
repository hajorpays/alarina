import { failureLabel } from './failure-log.service';
import { toIssue } from './external-monitors.service';
import { lagosDayStart, summariseFailures, uptimeDays } from './system-view.service';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('System health helpers (ADR 0076)', () => {
  it('starts Lagos days at 23:00 UTC', () => {
    const t = Date.parse('2026-12-24T22:30:00Z'); // 23:30 in Lagos
    expect(new Date(lagosDayStart(t)).toISOString()).toBe('2026-12-23T23:00:00.000Z');
    expect(new Date(lagosDayStart(Date.parse('2026-12-24T23:10:00Z'))).toISOString()).toBe('2026-12-24T23:00:00.000Z');
  });

  it('counts down minutes per day only from when tracking began', () => {
    const now = Date.parse('2026-12-24T12:00:00Z');
    const since = new Date(now - 2 * DAY);
    const r = uptimeDays(
      [
        { severity: 'DOWN', startedAt: new Date(now - 3 * DAY), endedAt: new Date(now - 2 * DAY + 30 * MIN) }, // 30 tracked minutes
        { severity: 'SLOW', startedAt: new Date(now - HOUR), endedAt: null },
      ],
      since,
      now,
    );
    expect(r.days).toHaveLength(30);
    expect(r.days.filter((d) => d.tracked).length).toBe(3);
    expect(r.days.reduce((s, d) => s + d.downMinutes, 0)).toBe(30);
    expect(r.days.at(-1)!.slowMinutes).toBe(60);
    expect(r.uptime30d!).toBeCloseTo(1 - 30 / (2 * 24 * 60), 5);
    expect(uptimeDays([], null, now).uptime30d).toBeNull();
  });

  it('sums failures into 24 hours, 7-day totals and top groups', () => {
    const now = Date.parse('2026-12-24T12:20:00Z');
    const h = (ago: number) => new Date(Math.floor(now / HOUR) * HOUR - ago * HOUR);
    const r = summariseFailures(
      [
        { hour: h(0), source: 'api', name: 'GET /a', type: 'TypeError', count: 3 },
        { hour: h(5), source: 'api', name: 'GET /a', type: 'TypeError', count: 2 },
        { hour: h(30), source: 'email', name: 'brevo', type: 'code 421', count: 9 },
        { hour: h(1), source: 'nonsense', name: 'x', type: 'y', count: 4 },
      ],
      now,
    );
    expect(r.hours).toHaveLength(24);
    expect(r.hours[23]!.api).toBe(3);
    expect(r.hours[18]!.api).toBe(2);
    expect(r.last24h).toEqual({ api: 5, job: 0, email: 0, push: 0 });
    expect(r.last7d).toEqual({ api: 5, job: 0, email: 9, push: 0 });
    expect(r.top).toEqual([{ source: 'api', name: 'GET /a', type: 'TypeError', count: 5, lastAt: h(0).toISOString() }]);
  });

  it('strips ids, addresses, tokens and long numbers from failure labels', () => {
    expect(failureLabel('GET /x/2b1f9a3e-5c4d-4e6f-8a9b-0c1d2e3f4a5b for ada@example.org', 120)).toBe('GET /x/:id for [email]');
    expect(failureLabel('token abcdefghijklmnopqrstuvwxyz0123 code 12345', 120)).toBe('token [token] code :n');
    expect(failureLabel(undefined, 10)).toBe('unknown');
  });

  it('keeps only what the page shows from a Sentry issue', () => {
    const i = toIssue({ id: 9, title: 'Bearer abc.def leaked', permalink: 'javascript:alert(1)', count: 'x', stats: { '24h': [[0, 1]] } });
    expect(i).toMatchObject({ id: '', title: 'Bearer [redacted] leaked', permalink: '', count: 0, events24h: 1, level: 'error' });
  });
});
