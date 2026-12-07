import type { IncomingInterest, PersonCard } from '@alarina/shared';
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

/** What someone liked of yours, by interest id (ADR 0046). Memory only. */
const likes = new Map<string, Pick<IncomingInterest, 'liked' | 'comment'>>();
export function rememberLikes(list: IncomingInterest[]) {
  for (const l of list) likes.set(l.id, { liked: l.liked, comment: l.comment });
}
export function likeById(interestId: string | undefined) {
  return interestId ? likes.get(interestId) : undefined;
}

export function forgetPeople() {
  cards.clear();
  likes.clear();
  clearLater();
  endPassActivity();
}

/** "Emeka, 31". */
export function nameAge(p: Pick<PersonCard, 'firstName' | 'age'>): string {
  return p.age ? `${p.firstName}, ${p.age}` : p.firstName;
}
