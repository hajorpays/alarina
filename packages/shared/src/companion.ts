// The companion (ADR 0039): a friend in the app with a Nigerian name of the opposite gender to
// the member, who shares a "word for the day", gentle nudges and how you're doing. Nudges never
// name or describe a member: only counts, and the name of a friend who coordinates a circle.

import type { Gender } from './participant';

export interface Companion {
  name: string;
  /** What the name means, shown once when they introduce themselves. */
  meaning: string;
}

/** Opposite gender to the member. Before gender is known (and for matchmakers, who aren't asked), Phebe says hello. */
export function companionFor(gender: Gender | null | undefined): Companion {
  return gender === 'WOMAN' ? { name: 'Obi', meaning: '“Heart” in Igbo' } : { name: 'Phebe', meaning: '“Bright one”, a helper of many (Romans 16:1–2)' };
}

/** Who a word is mostly for. */
export type WordAudience = 'ALL' | 'WOMEN' | 'MEN';

export interface LoveWord {
  chapter: number;
  verse: number;
  text: string;
  audience: WordAudience;
}

export const WORD_CHAPTERS: Record<number, string> = {
  1: 'I am worthy',
  2: 'I am loved',
  3: 'I am confident',
  4: 'I am patient',
  5: 'I am open',
  6: 'I am at peace',
  7: 'I am hopeful',
};

/**
 * Affirmations written for Alárinà: short, first-person, loving and reassuring. Some are for
 * everyone, some for women, some for men. Cited like verses: "Alárinà 1:3".
 */
export const LOVE_WORDS: LoveWord[] = [
  // 1 · I am worthy
  { chapter: 1, verse: 1, audience: 'ALL', text: 'I am worthy of a love that is kind, patient and true.' },
  { chapter: 1, verse: 2, audience: 'ALL', text: 'I am enough, exactly as I am today.' },
  { chapter: 1, verse: 3, audience: 'WOMEN', text: 'I am beautiful, inside and out.' },
  { chapter: 1, verse: 4, audience: 'WOMEN', text: 'I am special, and the right man will see it without being told.' },
  { chapter: 1, verse: 5, audience: 'MEN', text: 'I am a good man, and I have so much love to give.' },
  { chapter: 1, verse: 6, audience: 'MEN', text: 'I am worthy of a woman who sees the best in me.' },
  // 2 · I am loved
  { chapter: 2, verse: 1, audience: 'ALL', text: 'I am loved by the people around me, and more love is on its way.' },
  { chapter: 2, verse: 2, audience: 'ALL', text: 'I am already part of a love story. Today is just a new page.' },
  { chapter: 2, verse: 3, audience: 'WOMEN', text: 'I am a gift, and I will be cherished.' },
  { chapter: 2, verse: 4, audience: 'MEN', text: 'I am valued for my heart, not only for what I can provide.' },
  // 3 · I am confident
  { chapter: 3, verse: 1, audience: 'ALL', text: 'I show up as myself, and that is more than enough.' },
  { chapter: 3, verse: 2, audience: 'ALL', text: 'I can say hello first. Kindness is never too much.' },
  { chapter: 3, verse: 3, audience: 'WOMEN', text: 'I am confident. Reaching out first doesn’t make me less; it shows I know my worth.' },
  { chapter: 3, verse: 4, audience: 'WOMEN', text: 'I am strong, soft and wonderful, all at once.' },
  { chapter: 3, verse: 5, audience: 'MEN', text: 'I am confident, and I lead with kindness.' },
  { chapter: 3, verse: 6, audience: 'MEN', text: 'I am strong, and I am gentle. Both make me who I am.' },
  // 4 · I am patient
  { chapter: 4, verse: 1, audience: 'ALL', text: 'I trust the timing of my life. What is meant for me will not pass me by.' },
  { chapter: 4, verse: 2, audience: 'ALL', text: 'I am not behind. I am on my own path, at my own pace.' },
  { chapter: 4, verse: 3, audience: 'ALL', text: 'I release worry. The right person is finding their way to me.' },
  // 5 · I am open
  { chapter: 5, verse: 1, audience: 'ALL', text: 'My heart is open, and I welcome love in.' },
  { chapter: 5, verse: 2, audience: 'ALL', text: 'I let go of past hurt. I deserve a fresh start.' },
  { chapter: 5, verse: 3, audience: 'ALL', text: 'I am ready to give love and to receive it.' },
  // 6 · I am at peace
  { chapter: 6, verse: 1, audience: 'ALL', text: 'I am whole on my own, and love will add to my joy.' },
  { chapter: 6, verse: 2, audience: 'ALL', text: 'I am calm. I don’t need to rush or prove anything.' },
  { chapter: 6, verse: 3, audience: 'WOMEN', text: 'I am at peace with who I am, and I glow because of it.' },
  { chapter: 6, verse: 4, audience: 'MEN', text: 'I am at peace with who I am, and that steadiness draws people in.' },
  // 7 · I am hopeful
  { chapter: 7, verse: 1, audience: 'ALL', text: 'Love is coming to me, and I am ready for it.' },
  { chapter: 7, verse: 2, audience: 'ALL', text: 'Good things are happening for me, and my person is one of them.' },
  { chapter: 7, verse: 3, audience: 'ALL', text: 'I am grateful for the love I have, and hopeful for the love to come.' },
  { chapter: 7, verse: 4, audience: 'ALL', text: 'Someone out there will be glad they met me.' },
];

export const wordRef = (w: Pick<LoveWord, 'chapter' | 'verse'>) => `Alárinà ${w.chapter}:${w.verse}`;

/** Words for this member: everyone's, plus those written for them. */
export function wordsFor(gender: Gender | null | undefined): LoveWord[] {
  const mine: WordAudience | null = gender === 'WOMAN' ? 'WOMEN' : gender === 'MAN' ? 'MEN' : null;
  return LOVE_WORDS.filter((w) => w.audience === 'ALL' || w.audience === mine);
}

export type NudgeKind = 'FRIEND_CIRCLE_NEW' | 'OWN_CIRCLE_NEW' | 'INTERESTS_WAITING' | 'FINISH_SETUP' | 'FIND_A_CIRCLE' | 'ADD_FRIENDS';

export interface CompanionNudge {
  kind: NudgeKind;
  text: string;
  action: string;
  /** Where the button goes, in app terms. */
  target: { screen: 'circle'; circleId: string } | { screen: 'discover' } | { screen: 'setup' } | { screen: 'circles' } | { screen: 'friends' };
}

export interface CompanionToday {
  companion: Companion;
  word: LoveWord;
  /** One line on how you're doing, from your own activity only. */
  status: string;
}

/**
 * The companion checking in (ADR 0044): a small, occasional message from Obi or Phebe. The server
 * sends only what is about the member's own app (someone new in a circle they're in, people
 * Interested in them, setup to finish); the app adds the friendly questions ("How have you
 * been?", "Met anyone yet?") and decides how often. Members can turn check-ins off.
 */
export type CompanionCheckInKind = 'NEW_IN_YOUR_CIRCLE' | 'NEW_IN_A_CIRCLE' | 'INTERESTS_WAITING' | 'MATCH_FOLLOW_UP' | 'FRIEND_CIRCLE_NEW' | 'FINISH_SETUP' | 'ADD_FRIENDS' | 'FIND_A_CIRCLE' | 'CARE';

export interface CompanionCheckIn {
  /** Shown once per key on a device. */
  key: string;
  kind: CompanionCheckInKind;
  text: string;
  /** A button to open somewhere. A MATCH_FOLLOW_UP has none: it asks for a quick rating instead. */
  action: { label: string; href: string } | null;
}

/** Whether the member is set up and matchable, for the app's own questions. */
export interface CompanionCheckInResponse {
  companion: Companion;
  checkIn: CompanionCheckIn | null;
  /** Set up and active: "Met anyone yet?" makes sense. */
  active: boolean;
}
