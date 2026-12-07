import type { CircleMemberEntry } from '@alarina/shared';

/** Where you stand with fellow members, by user id, so a profile opened from a circle knows. Memory only. */
const entries = new Map<string, CircleMemberEntry>();
export function rememberMembers(list: CircleMemberEntry[]) {
  for (const e of list) entries.set(e.card.userId, e);
}
export function memberEntry(userId: string | undefined): CircleMemberEntry | undefined {
  return userId ? entries.get(userId) : undefined;
}
