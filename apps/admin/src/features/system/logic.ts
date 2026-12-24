import type { ComponentStatus, SystemComponentView, SystemView } from '@alarina/shared';

/** The header chip: how many parts need attention right now. */
export function overall(view: SystemView | undefined): { tone: 'ok' | 'warn' | 'bad' | 'neutral'; label: string } {
  if (!view) return { tone: 'neutral', label: 'Checking…' };
  if (!view.monitoring) return { tone: 'warn', label: 'Monitoring is off' };
  const down = view.components.filter((c) => c.status === 'down').length;
  const slow = view.components.filter((c) => c.status === 'slow').length;
  if (down) return { tone: 'bad', label: down === 1 ? '1 part down' : `${down} parts down` };
  if (slow) return { tone: 'warn', label: slow === 1 ? '1 part slow' : `${slow} parts slow` };
  return { tone: 'ok', label: 'All systems working' };
}

export const STATUS_LABEL: Record<ComponentStatus, string> = {
  ok: 'Working',
  slow: 'Slow',
  down: 'Down',
  off: 'Not used here',
  unknown: 'First check soon',
};

export const STATUS_TONE: Record<ComponentStatus, 'ok' | 'warn' | 'bad' | 'neutral'> = {
  ok: 'ok',
  slow: 'warn',
  down: 'bad',
  off: 'neutral',
  unknown: 'neutral',
};

const REASONS: Record<string, string> = {
  timeout: 'Not answering in time',
  unreachable: 'Can’t be reached',
  auth: 'Credentials refused',
  stalled: 'No job finished in 5 minutes',
  redis_down: 'Waiting for Redis',
  slow_reply: 'Answering slowly',
  not_running: 'API wasn’t running',
  not_set_up: 'Not set up',
  not_run_here: 'Runs elsewhere',
  econnrefused: 'Connection refused',
  enotfound: 'Address not found',
  econnreset: 'Connection dropped',
  etimedout: 'Connection timed out',
};

export function reasonText(code: string | null | undefined): string {
  if (!code) return '';
  return REASONS[code] ?? code.replace(/_/g, ' ');
}

/** "99.98%", "100%". */
export function uptimeText(u: number | null): string {
  if (u == null) return '—';
  if (u >= 0.99995) return '100%';
  return `${(Math.floor(u * 10000) / 100).toFixed(2)}%`;
}

/** "4 min", "2 h 5 min", "3 d 4 h". */
export function duration(fromIso: string, toIso: string | null, now = Date.now()): string {
  const ms = Math.max(0, (toIso ? Date.parse(toIso) : now) - Date.parse(fromIso));
  const m = Math.round(ms / 60_000);
  if (m < 1) return 'under a minute';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

/** Colour of one day in the uptime strip. */
export function dayTone(d: SystemComponentView['days'][number]): 'none' | 'ok' | 'slow' | 'minor' | 'major' {
  if (!d.tracked) return 'none';
  if (d.downMinutes >= 30) return 'major';
  if (d.downMinutes > 0) return 'minor';
  if (d.slowMinutes > 0) return 'slow';
  return 'ok';
}

export const SOURCE_LABEL = { api: 'API errors', job: 'Background jobs', email: 'Email sends', push: 'Push sends' } as const;
