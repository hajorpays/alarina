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
    choices: [
      { key: 'me', label: 'Myself', icon: 'person', reply: 'Good. Let’s start with your goal, and work back from there.' },
      { key: 'friend', label: 'A friend. I’m taken', icon: 'people', reply: 'Lovely. Matchmakers are the heart of this place.' },
    ],
  },
  {
    key: 'looking',
    title: 'This time next year, where do you want to be?',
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

/** One thing that's true of everyone they're shown. */
export interface Fact {
  text: string;
  /** Part of Plus. */
  plus?: boolean;
}

export function factsFor(a: Answers, plus: boolean): Fact[] {
  return [{ text: a.looking?.[0] === 'MARRIAGE_ORIENTED' ? 'Open to marriage too' : a.looking?.[0] === 'SERIOUS_RELATIONSHIP' ? 'Open to the real thing' : 'Intentional, like you' }, { text: 'Vouched for' }, { text: a.city?.[0] === 'home' ? 'Close to home' : 'In the places you pick' }, ...(plus ? [{ text: 'See who likes you', plus }] : [])];
}

/** One line of their plan: what they told us, and what we do about it. */
export interface Help {
  icon: IconName;
  /** Their own words. */
  said: string;
  /** They're done with it: it gets crossed out. */
  over?: boolean;
  help: string;
  /** Part of Plus. */
  plus?: boolean;
}

/** How we help them get to their goal, answer by answer, the most useful first. */
export function planFor(a: Answers, plus: boolean): Help[] {
  if (isFriend(a))
    return [
      { icon: 'heartHand', said: 'You know them best', help: 'Your word gets them seen' },
      { icon: 'peopleLine', said: 'You know good people', help: 'Your circle is where they meet' },
      { icon: 'heartLine', said: 'You see a match', help: 'You suggest it, they decide' },
      { icon: 'eyeSlashLine', said: 'You want it kept quiet', help: 'No public profiles, no search' },
    ];
  const said = (key: string) => QUESTIONS.find((q) => q.key === key)?.choices.find((c) => c.key === a[key]?.[0])?.label ?? '';
  const done = (QUESTIONS.find((q) => q.key === 'lately')?.choices ?? []).filter((c) => c.key !== 'none' && a.lately?.includes(c.key));
  // The ones a shared goal answers, then the ones a vouch does, then money.
  const games = done.filter((c) => c.key === 'talking' || c.key === 'situationship' || c.key === 'notSerious');
  const fake = done.find((c) => c.key === 'fake');
  const money = done.find((c) => c.key === 'money');
  const goal = a.looking?.[0];
  const rows: Help[] = [
    {
      icon: 'heartLine',
      said: games.length ? games.slice(0, 2).map((c) => c.label).join(', ') : (goalFor(a) ?? ''),
      over: games.length > 0,
      help: goal === 'MARRIAGE_ORIENTED' ? 'Only people open to marriage' : goal === 'SERIOUS_RELATIONSHIP' ? 'Only people open to serious' : 'Only intentional people',
    },
    { icon: 'heartHand', said: fake ? fake.label : said('trust'), over: !!fake, help: 'Everyone is vouched for' },
    ...(a.hide?.[0] && a.hide[0] !== 'none' ? [{ icon: 'eyeSlashLine', said: `${said('hide')} finding out`, over: true, help: 'No public profile, no search' } as const] : []),
    plus ? { icon: 'sparklesLine', said: 'Someone likes you', help: 'See who it is', plus } : { icon: 'sparklesLine', said: said('fit'), help: 'Everyone shown fits you both' },
    ...(money ? [{ icon: 'flagLine', said: money.label, over: true, help: 'Report it, and we step in' } as const] : []),
    { icon: 'pinLine', said: said('city'), help: 'You choose how far we look' },
  ];
  return rows.filter((r) => r.said);
}

/** How it goes from here, one line for each beat of the ending; the last is their plan. */
export const stepsFor = (a: Answers): string[] =>
  isFriend(a)
    ? ['You vouch for a friend you love.', 'You bring your friends together.', 'They both say yes, thanks to you.', 'Here’s how we help you get them there.']
    : ['Someone you know vouches for you.', 'You meet someone who fits.', 'You both say yes, and say hello.', 'Here’s how we help you get there.'];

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
