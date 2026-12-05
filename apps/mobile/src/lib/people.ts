import type { PersonCard } from '@alarina/shared';
import { clearLater } from './deck';
import { endPassActivity } from './pass-activity';

/**
 * Cards the app has already been given (Discover, Likes), kept in memory only so the profile
 * screen opens instantly. Never persisted.
 */
const cards = new Map<string, PersonCard>();

export function rememberPeople(list: PersonCard[]) {
  for (const p of list) cards.set(p.userId, p);
}

export function personById(userId: string): PersonCard | undefined {
  return cards.get(userId);
}

export function forgetPeople() {
  cards.clear();
  clearLater();
  endPassActivity();
}

/** "Emeka, 31". */
export function nameAge(p: Pick<PersonCard, 'firstName' | 'age'>): string {
  return p.age ? `${p.firstName}, ${p.age}` : p.firstName;
}
