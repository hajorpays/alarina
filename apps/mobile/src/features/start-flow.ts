import type { RelationshipIntention } from '@alarina/shared';
import { ID_CHECK } from '@/lib/config';
import { prefs } from '@/lib/storage';
import type { IconName } from '@/ui/icon';

/**
 * Questions before sign-up (ADR 0082): the goal first, then everything that gets them there. Each
 * has a short reply. Answers stay on this phone; after sign-up only the goal pre-fills setup.
 *
 * Every line must be true for the person reading it. A `plus` line shows only while Plus is on
 * offer; the one beside it is what everyone gets, free.
 */

export interface Choice {
  key: string;
  label: string;
  /** A quiet second line, on answers shown as rows. */
  detail?: string;
  /** The reply shown once this is picked (the first pick with one wins). */
  reply?: string;
  /** A small icon on the answer. */
  icon?: IconName;
}

export interface Question {
  key: string;
  title: string;
  hint?: string;
  /** How they're reminded of it at the end, before their own words: "Done with". */
  recap: string;
  icon: IconName;
  multi?: number;
  choices: Choice[];
  /** Shown when nothing more specific applies. */
  reply?: string;
  /** The same, while Plus is on offer. */
  plus?: string;
  /** Who's asked: someone looking for themselves, or for a friend. Neither: everyone. */
  only?: 'me' | 'friend';
}

export const QUESTIONS: Question[] = [
  {
    key: 'for',
    title: 'Who are you here for?',
    recap: 'Here for',
    icon: 'personLine',
    choices: [
      { key: 'me', label: 'Myself', icon: 'person', reply: 'Good. Let’s start with your goal, and work back from there.' },
      { key: 'friend', label: 'A friend. I’m taken', icon: 'people', reply: 'Lovely. Matchmakers are the heart of this place.' },
    ],
  },
  {
    key: 'looking',
    title: 'This time next year, where do you want to be?',
    recap: 'Your goal',
    icon: 'flagLine',
    only: 'me',
    choices: [
      { key: 'MARRIAGE_ORIENTED', label: 'Married, or planning it', icon: 'heartLine', reply: 'That’s a goal worth being clear about. You’ll only meet people who want it too.' },
      { key: 'SERIOUS_RELATIONSHIP', label: 'With my person, for real', icon: 'starOutline', reply: 'Then no more almosts. You’ll meet people who want the real thing too.' },
      { key: 'OPEN_TO_EXPLORING', label: 'Open, but intentional', icon: 'leafLine', reply: 'A good place to start. Everyone here is intentional too.' },
    ],
  },
  {
    key: 'lately',
    title: 'What are you so done with?',
    hint: 'The things that keep getting in the way.',
    recap: 'Done with',
    icon: 'block',
    multi: 6,
    only: 'me',
    reply: 'We hear you. Your goal deserves better than that.',
    choices: [
      { key: 'talking', label: 'Talking stages', reply: 'No more of that. People here say what they want before you even say hello.' },
      { key: 'situationship', label: 'Situationships', reply: 'No more of that. People here say what they want before you even say hello.' },
      { key: 'fake', label: 'Catfish', reply: 'No more wondering. Everyone here comes through someone who knows them.' },
      { key: 'notSerious', label: '“Serious” but not', reply: 'No more guessing. Everyone says what they want up front.' },
      { key: 'money', label: 'Money talk too soon', reply: 'Asking for money is against our rules here. Report it, and our team steps in.' },
      { key: 'none', label: 'I’m starting fresh', reply: 'Then you’re starting the right way, through people you trust.' },
    ],
  },
  {
    key: 'likes',
    title: 'If someone liked you right now, would you want to know who?',
    recap: 'When someone likes you',
    icon: 'heartLine',
    only: 'me',
    reply: 'You’ll meet people who like you first, right at the top of Discover.',
    plus: 'With Plus, you see everyone who likes you, photos and all.',
    choices: [
      { key: 'now', label: 'Immediately!', icon: 'sparklesLine' },
      { key: 'serious', label: 'Only if they’re serious', icon: 'heartLine' },
      { key: 'surprise', label: 'Surprise me', icon: 'sun' },
    ],
  },
  {
    key: 'fit',
    title: 'A hundred faces to scroll, or one who really fits?',
    recap: 'You’d rather have',
    icon: 'starOutline',
    only: 'me',
    reply: 'Everyone you’re shown already fits what you both asked for. No endless scrolling.',
    plus: 'With Plus, you get your best fit each morning, and why they fit you.',
    choices: [
      { key: 'one', label: 'The one who fits', icon: 'starOutline' },
      { key: 'few', label: 'A few good ones', icon: 'peopleLine' },
      { key: 'look', label: 'I like to look around', icon: 'globe' },
    ],
  },
  {
    key: 'hide',
    title: 'Who would you rather didn’t know you’re looking?',
    recap: 'Keeping it from',
    icon: 'lockLine',
    multi: 4,
    only: 'me',
    reply: 'Your goal is your business. There’s no public profile, and nobody can search for you.',
    plus: 'With Private Mode on Plus, only your circles and people you like can see you.',
    choices: [
      { key: 'work', label: 'People at work', icon: 'bubbleLine' },
      { key: 'family', label: 'My family', icon: 'people' },
      { key: 'ex', label: 'My ex', icon: 'eyeSlash' },
      { key: 'none', label: 'I don’t mind', icon: 'sun', reply: 'Love the confidence. There’s still no public profile, and nobody can search for you.' },
    ],
  },
  {
    key: 'trust',
    title: 'What would make you trust someone before you meet?',
    recap: 'You’d trust',
    icon: 'shieldLine',
    only: 'me',
    reply: 'That’s how it works here. A real person stands behind everyone you’re shown.',
    plus: 'With Plus, you can choose to see only people like that.',
    choices: [
      { key: 'two', label: 'Friends who recommend them', icon: 'peopleLine' },
      { key: 'circle', label: 'Someone I know vouches', icon: 'heartHand' },
      ...(ID_CHECK ? [{ key: 'id', label: 'A verified ID', icon: 'faceId' } as const] : []),
    ],
  },
  {
    key: 'city',
    title: 'What if your person is in another city?',
    recap: 'If they’re far',
    icon: 'pinLine',
    only: 'me',
    reply: 'You choose how far we look: your state, a few, or anywhere in Nigeria.',
    plus: 'Travel Mode on Plus lets you meet people there before you land.',
    choices: [
      { key: 'travel', label: 'I’d travel for love', icon: 'globe' },
      { key: 'often', label: 'I’m there often anyway', icon: 'location' },
      { key: 'home', label: 'My city or nothing', icon: 'pinLine', reply: 'Noted. You choose how far we look, and close to home is fine.' },
    ],
  },
  {
    key: 'scream',
    title: 'Who’ll scream the loudest when you bring them home?',
    recap: 'Screaming loudest',
    icon: 'peopleLine',
    only: 'me',
    choices: [
      { key: 'mum', label: 'My mum', icon: 'heartLine', reply: 'She’s going to need a new wrapper. Let’s get you there.' },
      { key: 'best', label: 'My best friend', icon: 'bubbleLine', reply: 'They’ll say they knew all along. They could even be the one to vouch for you.' },
      { key: 'siblings', label: 'My siblings', icon: 'people', reply: 'The group chat won’t survive it. Let’s get you there.' },
      { key: 'aunties', label: 'The aunties', icon: 'sparklesLine', reply: 'They’ll have the aso ebi picked by evening. Let’s get you there.' },
    ],
  },
  {
    key: 'story',
    title: 'Which friend deserves a love story?',
    recap: 'You’re rooting for',
    icon: 'heartLine',
    only: 'friend',
    reply: 'You could be the reason they meet someone.',
    choices: [
      { key: 'best', label: 'My best friend', icon: 'heartLine' },
      { key: 'sibling', label: 'A sibling or cousin', icon: 'people' },
      { key: 'work', label: 'A friend from school or work', icon: 'bubbleLine' },
      { key: 'many', label: 'More than one!', icon: 'sparklesLine', reply: 'You could be the reason for more than one wedding.' },
    ],
  },
];

export type Answers = Record<string, string[]>;

const isFriend = (a: Answers) => a.for?.[0] === 'friend';

/** The questions this person sees. */
export function questionsFor(a: Answers): Question[] {
  const who = isFriend(a) ? 'friend' : 'me';
  return QUESTIONS.filter((q) => !q.only || q.only === who);
}

/** The reply for what's picked: the first picked choice with its own reply, else the question's. */
export function replyFor(q: Question, picked: string[], plus: boolean): string {
  const order = q.choices.filter((c) => picked.includes(c.key));
  return order.find((c) => c.reply)?.reply ?? (plus && q.plus ? q.plus : (q.reply ?? ''));
}

/** Their goal in their own words, once they've said it. */
export function goalFor(a: Answers): string | null {
  if (isFriend(a)) return a.story ? 'A love story for a friend' : null;
  return QUESTIONS.find((q) => q.key === 'looking')?.choices.find((c) => c.key === a.looking?.[0])?.label ?? null;
}

export interface Said {
  key: string;
  icon: IconName;
  label: string;
  words: string;
}

/** Everything they told us, in their own words. */
export function saidBy(a: Answers): Said[] {
  return questionsFor(a)
    .filter((q) => q.key !== 'for' && a[q.key]?.length)
    .map((q) => ({ key: q.key, icon: q.icon, label: q.recap, words: q.choices.filter((c) => a[q.key]!.includes(c.key)).map((c) => c.label).join(', ') }));
}

export interface PlanLine {
  /** What they said, that this answers. Only ever their own words. */
  said?: string;
  title: string;
  detail: string;
  /** Part of Plus. */
  plus?: boolean;
}

const LATELY: Record<string, Omit<PlanLine, 'said'>> = {
  talking: { title: 'Intentions first, hello second', detail: 'You know what they want before you chat' },
  situationship: { title: 'Intentions first, hello second', detail: 'You know what they want before you chat' },
  notSerious: { title: 'Everyone says what they want', detail: 'And you only meet those who want the same' },
  fake: { title: 'Someone real behind everyone', detail: 'They come through a person who knows them' },
  money: { title: 'No money talk', detail: 'It’s against the rules, and you can report it' },
  none: { title: 'A fresh start, done right', detail: 'Through people, not a crowd of strangers' },
};

/** What they asked for, and our answer to it: only lines that follow from what they said. */
export function planFor(a: Answers, plus: boolean): PlanLine[] {
  const words = (key: string) => saidBy(a).find((x) => x.key === key)?.words ?? '';
  if (isFriend(a)) {
    return [
      { title: 'Vouch for them', detail: 'Your word is what makes this place trusted' },
      { title: 'Start a circle of your friends', detail: 'They meet people who fit, privately' },
      { title: 'Match two friends', detail: 'They each say yes first. A no stays private' },
    ];
  }
  const lines: PlanLine[] = [
    {
      said: goalFor(a) ?? '',
      title: a.looking?.[0] === 'OPEN_TO_EXPLORING' ? 'People who are intentional too' : 'People who want the same thing',
      detail: 'Checked both ways before you see each other',
    },
  ];
  const lately = QUESTIONS.find((q) => q.key === 'lately')?.choices.find((c) => a.lately?.includes(c.key));
  if (lately) lines.push({ said: lately.label, ...LATELY[lately.key]! });
  if (a.likes) lines.push(plus ? { said: words('likes'), title: 'See everyone who likes you', detail: 'Photos and all, in any order', plus } : { said: words('likes'), title: 'People who like you come first', detail: 'Right at the top of Discover' });
  if (a.fit && plus) lines.push({ said: words('fit'), title: 'Your best fit, every morning', detail: 'With the reasons they fit you', plus });
  if (a.hide)
    lines.push(
      plus && !a.hide.includes('none')
        ? { said: words('hide'), title: 'Private Mode', detail: 'Seen only by your circles and people you like', plus }
        : { said: words('hide'), title: 'Private by default', detail: 'No public profile, and nobody can search for you' },
    );
  return lines;
}

export interface PathStep {
  title: string;
  detail: string;
}

/** From today to their goal. The first step is the one they've just done. */
export function pathFor(a: Answers): PathStep[] {
  return isFriend(a)
    ? [
        { title: 'You showed up for them', detail: 'Done, just now' },
        { title: 'Bring your friends in', detail: 'One link, and they say yes themselves' },
        { title: 'They meet people who fit', detail: 'In a circle you look after' },
      ]
    : [
        { title: 'You know what you want', detail: 'Done, just now' },
        { title: 'Someone who knows you vouches', detail: 'That’s how everyone here is trusted' },
        { title: 'You meet people who fit', detail: 'They want what you want' },
        { title: 'You both say yes', detail: 'Then you talk, in private' },
      ];
}

const KEY = 'startAnswers';

export async function saveAnswers(a: Answers): Promise<void> {
  await prefs.set(KEY, JSON.stringify(a)).catch(() => undefined);
}

/** What they said they're looking for, to pre-fill setup (they still confirm it there). */
export async function startIntention(): Promise<RelationshipIntention | null> {
  try {
    const raw = await prefs.get(KEY);
    const a = raw ? (JSON.parse(raw) as Answers) : null;
    const v = a?.looking?.[0];
    return v === 'MARRIAGE_ORIENTED' || v === 'SERIOUS_RELATIONSHIP' || v === 'OPEN_TO_EXPLORING' ? v : null;
  } catch {
    return null;
  }
}
