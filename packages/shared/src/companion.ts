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
  return gender === 'WOMAN' ? { name: 'Obi', meaning: '“Heart” in Igbo' } : { name: 'Phebe', meaning: '“Bright one”, a helper of many' };
}

/** Who a word is mostly for. */
export type WordAudience = 'ALL' | 'WOMEN' | 'MEN';

export interface LoveWord {
  /** Every word has a reference of its own: no two words share a chapter or a verse number. */
  chapter: number;
  verse: number;
  theme: WordTheme;
  text: string;
  audience: WordAudience;
}

export type WordTheme = 'WORTHY' | 'LOVED' | 'CONFIDENT' | 'PATIENT' | 'OPEN' | 'AT_PEACE' | 'HOPEFUL';

export const WORD_THEMES: Record<WordTheme, string> = {
  WORTHY: 'I am worthy',
  LOVED: 'I am loved',
  CONFIDENT: 'I am confident',
  PATIENT: 'I am patient',
  OPEN: 'I am open',
  AT_PEACE: 'I am at peace',
  HOPEFUL: 'I am hopeful',
};

/**
 * Affirmations written for MyAlárinà: short, first-person, loving and reassuring. Some are for
 * everyone, some for women, some for men. Cited like verses, each with its own reference
 * ("MyAlárinà 3:4"): a new word gets an unused chapter and an unused verse number.
 */
export const LOVE_WORDS: LoveWord[] = [
  // I am worthy
  { chapter: 1, verse: 7, theme: 'WORTHY', audience: 'ALL', text: 'I am worthy of a love that is kind, patient and true.' },
  { chapter: 2, verse: 12, theme: 'WORTHY', audience: 'ALL', text: 'I am enough, exactly as I am today.' },
  { chapter: 3, verse: 4, theme: 'WORTHY', audience: 'WOMEN', text: 'I am beautiful, inside and out.' },
  { chapter: 4, verse: 19, theme: 'WORTHY', audience: 'WOMEN', text: 'I am special, and the right man will see it without being told.' },
  { chapter: 5, verse: 23, theme: 'WORTHY', audience: 'MEN', text: 'I am a good man, and I have so much love to give.' },
  { chapter: 6, verse: 2, theme: 'WORTHY', audience: 'MEN', text: 'I am worthy of a woman who sees the best in me.' },
  // I am loved
  { chapter: 7, verse: 15, theme: 'LOVED', audience: 'ALL', text: 'I am loved by the people around me, and more love is on its way.' },
  { chapter: 8, verse: 9, theme: 'LOVED', audience: 'ALL', text: 'I am already part of a love story. Today is just a new page.' },
  { chapter: 9, verse: 27, theme: 'LOVED', audience: 'WOMEN', text: 'I am a gift, and I will be cherished.' },
  { chapter: 10, verse: 5, theme: 'LOVED', audience: 'MEN', text: 'I am valued for my heart, not only for what I can provide.' },
  // I am confident
  { chapter: 11, verse: 18, theme: 'CONFIDENT', audience: 'ALL', text: 'I show up as myself, and that is more than enough.' },
  { chapter: 12, verse: 11, theme: 'CONFIDENT', audience: 'ALL', text: 'I can say hello first. Kindness is never too much.' },
  { chapter: 13, verse: 3, theme: 'CONFIDENT', audience: 'WOMEN', text: 'I am confident. Reaching out first doesn’t make me less; it shows I know my worth.' },
  { chapter: 14, verse: 21, theme: 'CONFIDENT', audience: 'WOMEN', text: 'I am strong, soft and wonderful, all at once.' },
  { chapter: 15, verse: 8, theme: 'CONFIDENT', audience: 'MEN', text: 'I am confident, and I lead with kindness.' },
  { chapter: 16, verse: 14, theme: 'CONFIDENT', audience: 'MEN', text: 'I am strong, and I am gentle. Both make me who I am.' },
  // I am patient
  { chapter: 17, verse: 26, theme: 'PATIENT', audience: 'ALL', text: 'I trust the timing of my life. What is meant for me will not pass me by.' },
  { chapter: 18, verse: 1, theme: 'PATIENT', audience: 'ALL', text: 'I am not behind. I am on my own path, at my own pace.' },
  { chapter: 19, verse: 10, theme: 'PATIENT', audience: 'ALL', text: 'I release worry. The right person is finding their way to me.' },
  // I am open
  { chapter: 20, verse: 17, theme: 'OPEN', audience: 'ALL', text: 'My heart is open, and I welcome love in.' },
  { chapter: 21, verse: 6, theme: 'OPEN', audience: 'ALL', text: 'I let go of past hurt. I deserve a fresh start.' },
  { chapter: 22, verse: 24, theme: 'OPEN', audience: 'ALL', text: 'I am ready to give love and to receive it.' },
  // I am at peace
  { chapter: 23, verse: 13, theme: 'AT_PEACE', audience: 'ALL', text: 'I am whole on my own, and love will add to my joy.' },
  { chapter: 24, verse: 20, theme: 'AT_PEACE', audience: 'ALL', text: 'I am calm. I don’t need to rush or prove anything.' },
  { chapter: 25, verse: 16, theme: 'AT_PEACE', audience: 'WOMEN', text: 'I am at peace with who I am, and I glow because of it.' },
  { chapter: 26, verse: 29, theme: 'AT_PEACE', audience: 'MEN', text: 'I am at peace with who I am, and that steadiness draws people in.' },
  // I am hopeful
  { chapter: 27, verse: 22, theme: 'HOPEFUL', audience: 'ALL', text: 'Love is coming to me, and I am ready for it.' },
  { chapter: 28, verse: 25, theme: 'HOPEFUL', audience: 'ALL', text: 'Good things are happening for me, and my person is one of them.' },
  { chapter: 29, verse: 28, theme: 'HOPEFUL', audience: 'ALL', text: 'I am grateful for the love I have, and hopeful for the love to come.' },
  { chapter: 30, verse: 31, theme: 'HOPEFUL', audience: 'ALL', text: 'Someone out there will be glad they met me.' },
];

export const wordRef = (w: Pick<LoveWord, 'chapter' | 'verse'>) => `MyAlárinà ${w.chapter}:${w.verse}`;

/** Words for this member: everyone's, plus those written for them. */
export function wordsFor(gender: Gender | null | undefined): LoveWord[] {
  const mine: WordAudience | null = gender === 'WOMAN' ? 'WOMEN' : gender === 'MAN' ? 'MEN' : null;
  return LOVE_WORDS.filter((w) => w.audience === 'ALL' || w.audience === mine);
}

/**
 * The words in a fixed shuffled order, so neighbouring days differ in theme. The app, the server
 * and the Home Screen widget all use this order, so they show the same word on the same day.
 */
export function wordDeck(gender: Gender | null | undefined): LoveWord[] {
  const words = [...wordsFor(gender)];
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = words.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [words[i], words[j]] = [words[j]!, words[i]!];
  }
  return words;
}

/** Days since 1 January 1970 on a clock `offsetMinutes` ahead of UTC (Lagos: 60). */
export function wordDayNumber(date: Date, offsetMinutes: number): number {
  return Math.floor((date.getTime() + offsetMinutes * 60_000) / 86_400_000);
}

/** The word for a day: the same for everyone with the same companion, all day. */
export function wordForDay(gender: Gender | null | undefined, day: number): LoveWord {
  const deck = wordDeck(gender);
  return deck[((day % deck.length) + deck.length) % deck.length]!;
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
/**
 * SPOTLIGHT_TIP and PASS_TIP introduce a coordinator's tools when they first become useful: once
 * their circle opens, until they've tried each one (at most once a week). The tools themselves
 * stay out of sight until then (UX review 2026-12-08).
 */
export type CompanionCheckInKind = 'NEW_IN_YOUR_CIRCLE' | 'SPOTLIGHT_TIP' | 'PASS_TIP' | 'NEW_IN_A_CIRCLE' | 'INTERESTS_WAITING' | 'MATCH_FOLLOW_UP' | 'FRIEND_CIRCLE_NEW' | 'FINISH_SETUP' | 'ADD_FRIENDS' | 'FIND_A_CIRCLE' | 'CARE' | 'INVITE_MILESTONE' | 'INVITE_MATCHMAKER' | 'LOVE_PROFILE';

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
