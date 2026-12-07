/** Greetings in Yoruba, Hausa and Igbo, rotating daily so no one region is the default. */
const GREETINGS = [
  { morning: 'Ẹ káàárọ̀', afternoon: 'Ẹ káàsán', evening: 'Ẹ kúùrọ̀lẹ́' },
  { morning: 'Ina kwana', afternoon: 'Barka da rana', evening: 'Barka da yamma' },
  { morning: 'Ụtụtụ ọma', afternoon: 'Ehihie ọma', evening: 'Mgbede ọma' },
] as const;

export function greeting(now = new Date()): { local: string; en: string } {
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
  const g = GREETINGS[day % GREETINGS.length]!;
  const h = now.getHours();
  if (h < 12) return { local: g.morning, en: 'Good Morning' };
  if (h < 16) return { local: g.afternoon, en: 'Good Afternoon' };
  return { local: g.evening, en: 'Good Evening' };
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
}

/** "Now", "5m", "3h", "Yesterday", then a short date — as in Messages. */
export function relativeTime(iso: string, now = Date.now()): string {
  const diff = now - new Date(iso).getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'Now';
  if (min < 60) return `${min}m`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h`;
  if (h < 48) return 'Yesterday';
  return shortDate(iso);
}

/** "3:45 PM": always 12-hour, whatever the phone's locale data defaults to. */
export function timeOfDay(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Days between two dates, by calendar day. */
function daysApart(iso: string, now = new Date()): number {
  return Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86_400_000);
}

/** Chat list time, as in WhatsApp: "14:05", "Yesterday", "Tuesday", then "12/11/2026". */
export function chatListTime(iso: string, now = new Date()): string {
  const d = daysApart(iso, now);
  if (d <= 0) return timeOfDay(iso);
  if (d === 1) return 'Yesterday';
  if (d < 7) return new Date(iso).toLocaleDateString('en-NG', { weekday: 'long' });
  return new Date(iso).toLocaleDateString('en-NG', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Day divider in a chat: "Today", "Yesterday", "Tuesday", then "12 November 2026". */
export function chatDay(iso: string, now = new Date()): string {
  const d = daysApart(iso, now);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 7) return new Date(iso).toLocaleDateString('en-NG', { weekday: 'long' });
  return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function sameDay(a: string, b: string): boolean {
  return startOfDay(new Date(a)) === startOfDay(new Date(b));
}
