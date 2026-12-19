import type { Prisma } from '@prisma/client';

/**
 * Has a face that shows (ADR 0069): a main photo and photo sharing on. Everyone needs one, and
 * people without one are never listed to anyone else (friends, chats, circles).
 */
export const HAS_FACE = {
  participantProfile: { photos: { some: { position: 0 } } },
  consents: { some: { type: 'PROFILE_PHOTO_DISCLOSURE', status: 'GRANTED', withdrawnAt: null } },
} satisfies Prisma.UserWhereInput;

/**
 * Whether someone has joined matchmaking. A profile that only holds a photo (ADR 0069: never
 * activated, no answers) doesn't count, and neither does a withdrawn one.
 */
export function joined(p: { status: string; preferences?: unknown } | null): boolean {
  return !!p && p.status !== 'WITHDRAWN' && !(p.status === 'ONBOARDING' && !p.preferences);
}

/** The fields `joined` reads. */
export const JOINED_SELECT = { status: true, preferences: { select: { userId: true } } } as const;
