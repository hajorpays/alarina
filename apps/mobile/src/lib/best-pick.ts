import type { IconName } from '@/ui/icon';

/** An icon for each reason, from its wording (the reasons are plain sentences). */
export function reasonIcon(r: string): IconName {
  const t = r.toLowerCase();
  if (/looking for|goals|relationship/.test(t)) return 'heartLine';
  if (/you're both in|you’re both in|lagos|state|city|area/.test(t)) return 'pinLine';
  if (/interest/.test(t)) return 'sparklesLine';
  if (/faith/.test(t)) return 'leafLine';
  if (/marriage|timing/.test(t)) return 'calendar';
  if (/family|children|kids/.test(t)) return 'peopleLine';
  if (/smoke|drink/.test(t)) return 'leafLine';
  return 'check';
}
