/**
 * The Love profile (ADR 0072): five optional, playful questions right after setup. The answers make
 * the app feel personal (your love type, your companion's tips) and give you a card you may share.
 * Yours only: never shown to anyone else, never used to hide or rank anyone.
 */
export const LOVE_QUESTIONS = {
  showLove: {
    q: 'How do you show love?',
    options: { WORDS: 'Kind words', TIME: 'Quality time', ACTS: 'Doing things for them', SURPRISES: 'Thoughtful surprises' },
  },
  weekend: {
    q: 'Your ideal weekend?',
    options: { FRIENDS: 'Out with friends', HOME: 'Cosy at home', EXPLORE: 'Somewhere new', FAMILY: 'Family time' },
  },
  texting: {
    q: 'How do you like to keep in touch?',
    options: { RIGHT_AWAY: 'Reply right away', FEW_TIMES: 'A few times a day', WHEN_IT_MATTERS: 'When there’s something to say', CALLS: 'I’d rather call' },
  },
  firstDate: {
    q: 'The perfect first date?',
    options: { BRUNCH: 'Brunch', DINNER: 'Dinner', WALK: 'A walk and a chat', ACTIVE: 'Something fun to do' },
  },
  hardest: {
    q: 'What’s been hardest about meeting someone?',
    options: { NO_TIME: 'Finding the time', FRIENDS_DONT_KNOW: 'Friends don’t know I’m looking', STRANGERS: 'Tired of strangers online', WHERE_TO_START: 'Not sure where to start' },
  },
} as const;

type Q = typeof LOVE_QUESTIONS;
export type LoveQuestion = keyof Q;
export const LOVE_QUESTION_ORDER: LoveQuestion[] = ['showLove', 'weekend', 'texting', 'firstDate', 'hardest'];
export type LoveAnswers = { [K in LoveQuestion]?: keyof Q[K]['options'] };

export interface LoveType {
  /** "The Romantic" */
  title: string;
  /** "with a travel bug" */
  flavour: string | null;
  /** Short lines for the card: "Brunch first date", "Calls over texts". */
  traits: string[];
}

const TITLES: Record<string, string> = { WORDS: 'The Encourager', TIME: 'The Present One', ACTS: 'The Steady One', SURPRISES: 'The Romantic' };
const FLAVOURS: Record<string, string> = { FRIENDS: 'who loves a full table', HOME: 'with a cosy heart', EXPLORE: 'with a travel bug', FAMILY: 'rooted in family' };
const DATE_TRAIT: Record<string, string> = { BRUNCH: 'Brunch first date', DINNER: 'Dinner first date', WALK: 'Walk-and-talk first date', ACTIVE: 'Fun-first first date' };
const TEXT_TRAIT: Record<string, string> = { RIGHT_AWAY: 'Quick to reply', FEW_TIMES: 'Steady texter', WHEN_IT_MATTERS: 'Says it when it matters', CALLS: 'Calls over texts' };

/** Your love type, from the answers you gave; null until the first question is answered. */
export function loveType(a: LoveAnswers): LoveType | null {
  if (!a.showLove) return null;
  const traits = [a.firstDate && DATE_TRAIT[a.firstDate], a.texting && TEXT_TRAIT[a.texting]].filter((t): t is string => !!t);
  return { title: TITLES[a.showLove] ?? 'The Romantic', flavour: (a.weekend && FLAVOURS[a.weekend]) || null, traits };
}

/** A companion tip for what's been hardest, said kindly. */
export function loveTip(a: LoveAnswers): string | null {
  switch (a.hardest) {
    case 'NO_TIME':
      return 'Five minutes a day is enough here. Your friends do the finding.';
    case 'FRIENDS_DONT_KNOW':
      return 'Join a friend’s circle quietly. Only singles there can see you, and only if they fit.';
    case 'STRANGERS':
      return 'Everyone you meet here is known by a friend. No strangers, no public profiles.';
    case 'WHERE_TO_START':
      return 'Start small: add one friend you trust. They can bring you into their circle.';
    default:
      return null;
  }
}
