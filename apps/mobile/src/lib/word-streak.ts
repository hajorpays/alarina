import { prefs } from '@/lib/storage';

/**
 * The kind word streak (ADR 0072): days in a row the word for the day was opened, kept on this
 * device only. Just for you, and for a card you may choose to share.
 */
const KEY = 'word.days';
const DAY = 86_400_000;

/** Lagos calendar day (UTC+1, no DST). */
const dayOf = (t: number) => new Date(t + 3_600_000).toISOString().slice(0, 10);

async function read(): Promise<string[]> {
  try {
    const v: unknown = JSON.parse((await prefs.get(KEY)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function markWordDay(now = Date.now()): Promise<void> {
  const days = await read();
  const today = dayOf(now);
  if (days.includes(today)) return;
  await prefs.set(KEY, JSON.stringify([...days, today].slice(-60))).catch(() => undefined);
}

/** Days in a row up to today (or up to yesterday, until today's word is opened). */
export async function wordStreak(now = Date.now()): Promise<number> {
  const days = new Set(await read());
  let t = days.has(dayOf(now)) ? now : now - DAY;
  let n = 0;
  while (days.has(dayOf(t))) {
    n++;
    t -= DAY;
  }
  return n;
}
