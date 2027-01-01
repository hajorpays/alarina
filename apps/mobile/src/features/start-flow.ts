import { RELATIONSHIP_STATUS_KEYS, type RelationshipIntention, type RelationshipStatus } from '@alarina/shared';
import { prefs } from '@/lib/storage';
import type { IconName } from '@/ui/icon';

/**
 * Questions before sign-up (ADR 0082): the goal first, then everything that gets them there. Each
 * has a short reply. Answers stay on this phone; after sign-up, setup reuses who
 * they're here for, their status and their goal, so nothing is asked twice.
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
      { key: 'me', label: 'Myself. I’m single', icon: 'person', reply: 'Good. Let’s start with your goal, and work back from there.' },
      { key: 'friend', label: 'My friends', icon: 'people', reply: 'So you’re the one who sees it before they do. We need more of you.' },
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
    choices: [
      { key: 'best', label: 'My best friend', icon: 'heartLine', reply: 'Nobody knows them like you do. That’s exactly what’s been missing.' },
      { key: 'sibling', label: 'A sibling or cousin', icon: 'people', reply: 'Family business, then. You already know who’d never work.' },
      { key: 'work', label: 'A friend from school or work', icon: 'bubbleLine', reply: 'You’ve seen them on good days and bad ones. That counts for a lot here.' },
      { key: 'many', label: 'More than one!', icon: 'sparklesLine', reply: 'A whole circle, then. You’re going to be good at this.' },
    ],
  },
  {
    key: 'seen',
    title: 'What have you watched them go through?',
    hint: 'You’ve heard all the voice notes.',
    multi: 6,
    only: 'friend',
    reply: 'They deserve better than that. So do your voice notes.',
    choices: [
      { key: 'talking', label: 'Talking stages', reply: 'No more of that. People here say what they want before they even say hello.' },
      { key: 'situationship', label: 'Situationships', reply: 'No more of that. People here say what they want before they even say hello.' },
      { key: 'fake', label: 'Catfish', reply: 'No more strangers. Everyone here comes through someone who knows them.' },
      { key: 'pressure', label: '“When will you marry?”', reply: 'They can look in peace here. There’s no public profile, and nobody can search for them.' },
      { key: 'fine', label: '“I’m fine on my own”', reply: 'Of course they are. You open the door, and they decide, in private.' },
      { key: 'none', label: 'Nothing yet', reply: 'Then they’re starting the right way, with you beside them.' },
    ],
  },
  {
    key: 'word',
    title: 'What would you tell someone about them?',
    only: 'friend',
    reply: 'See? No profile could say it like you. Here, your word is what opens doors.',
    choices: [
      { key: 'heart', label: 'Heart of gold', icon: 'heartLine' },
      { key: 'funny', label: 'Funniest person I know', icon: 'smiley' },
      { key: 'loyal', label: 'Loyal to the end', icon: 'shieldLine' },
      { key: 'together', label: 'Has their life together', icon: 'starOutline' },
    ],
  },
  {
    key: 'own',
    title: 'And your own love story?',
    hint: 'Only for us. It’s never shown to anyone.',
    only: 'friend',
    choices: [
      { key: 'MARRIED', label: 'Married', icon: 'heart', reply: 'Then you know what good looks like. Time to pass it on.' },
      { key: 'ENGAGED', label: 'Engaged', icon: 'sparklesLine', reply: 'Congratulations! Save your friend a good seat.' },
      { key: 'IN_RELATIONSHIP', label: 'In a relationship', icon: 'people', reply: 'Lovely. You found yours, so help them find theirs.' },
      { key: 'SINGLE', label: 'Single, but here for them', icon: 'sun', reply: 'That’s a real friend. And whenever you’re ready, there’s room for you too.' },
    ],
  },
  {
    key: 'role',
    title: 'On their big day, where do we find you?',
    only: 'friend',
    choices: [
      { key: 'side', label: 'Right by their side', icon: 'people', reply: 'Of course. You were there from the start. Let’s begin.' },
      { key: 'speech', label: 'Giving the speech', icon: 'mic', reply: '“So, I was the one who…” Start writing. Let’s begin.' },
      { key: 'dance', label: 'First on the dance floor', icon: 'sparklesLine', reply: 'Keep your shoes close. Let’s begin.' },
      { key: 'tears', label: 'Crying in the front row', icon: 'heartLine', reply: 'We’ll bring the tissues. Let’s begin.' },
    ],
  },
];

export type Answers = Record<string, string[]>;

const isFriend = (a: Answers) => a.for?.[0] === 'friend';

/** The friend they're doing this for, the way they'd say it. */
const friendOf = (a: Answers) => ({ best: 'my best friend', sibling: 'my family', many: 'my friends' })[a.story?.[0] ?? ''] ?? 'my friend';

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
  if (isFriend(a)) return a.story ? `A love story for ${friendOf(a)}` : null;
  return QUESTIONS.find((q) => q.key === 'looking')?.choices.find((c) => c.key === a.looking?.[0])?.label ?? null;
}

/** One thing that's true of everyone they're shown. */
export interface Fact {
  text: string;
  /** Part of Plus. */
  plus?: boolean;
}

export function factsFor(a: Answers, plus: boolean): Fact[] {
  return [{ text: a.looking?.[0] === 'MARRIAGE_ORIENTED' ? 'Open to marriage too' : a.looking?.[0] === 'SERIOUS_RELATIONSHIP' ? 'Open to the real thing' : 'Intentional, like you' }, { text: 'Vouched for' }, { text: 'In the places you pick' }, ...(plus ? [{ text: 'See who likes you', plus }] : [])];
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
  const said = (key: string) => QUESTIONS.find((q) => q.key === key)?.choices.find((c) => c.key === a[key]?.[0])?.label ?? '';
  if (isFriend(a)) {
    const seen = (...keys: string[]) => (QUESTIONS.find((q) => q.key === 'seen')?.choices ?? []).filter((c) => keys.includes(c.key) && a.seen?.includes(c.key)).map((c) => c.label).join(', ');
    const games = seen('talking', 'situationship');
    const fake = seen('fake');
    const asked = seen('pressure');
    const rows: (Help | null)[] = [
      { icon: 'heartHand', said: said('word'), help: 'Your word gets them seen' },
      games ? { icon: 'heartLine', said: games, over: true, help: 'People say what they want first' } : null,
      fake ? { icon: 'shieldLine', said: fake, over: true, help: 'Everyone is vouched for' } : null,
      asked ? { icon: 'eyeSlashLine', said: asked, over: true, help: 'No public profile, no search' } : null,
      { icon: 'sparklesLine', said: 'You see a match', help: 'You suggest it, they decide' },
      { icon: 'peopleLine', said: 'You know good people', help: 'Your circle is where they meet' },
    ];
    return rows.filter((r): r is Help => !!r?.said);
  }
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
    { icon: 'heartHand', said: fake ? fake.label : 'Someone you can trust', over: !!fake, help: 'Everyone is vouched for' },
    ...(a.hide?.[0] && a.hide[0] !== 'none' ? [{ icon: 'eyeSlashLine', said: `${said('hide')} finding out`, over: true, help: 'No public profile, no search' } as const] : []),
    plus ? { icon: 'sparklesLine', said: 'Someone likes you', help: 'See who it is', plus } : { icon: 'sparklesLine', said: 'Someone likes you', help: 'You meet them first' },
    ...(money ? [{ icon: 'flagLine', said: money.label, over: true, help: 'Report it, and we step in' } as const] : []),
  ];
  return rows.filter((r) => r.said);
}

/** How it goes from here, one line for each beat of the ending; the last is their plan. */
export const stepsFor = (a: Answers): string[] =>
  isFriend(a)
    ? [`You vouch for ${friendOf(a).replace('my', 'your')}.`, 'You bring your friends together.', 'They both say yes, thanks to you.', 'Here’s how we help you get them there.']
    : ['Someone you know vouches for you.', 'You meet someone who fits.', 'You both say yes, and say hello.', 'Here’s how we help you get there.'];

/** Changed when "Myself" began to say "I'm single", so older answers are never read as saying it. */
const KEY = 'startAnswers.2';

export async function saveAnswers(a: Answers): Promise<void> {
  await prefs.set(KEY, JSON.stringify(a)).catch(() => undefined);
}

async function readAnswers(): Promise<Answers | null> {
  try {
    const raw = await prefs.get(KEY);
    return raw ? (JSON.parse(raw) as Answers) : null;
  } catch {
    return null;
  }
}

/** Who they said they're here for, so setup doesn't ask again. */
export async function startFor(): Promise<'me' | 'friend' | null> {
  const v = (await readAnswers())?.for?.[0];
  return v === 'me' || v === 'friend' ? v : null;
}

/** Their own status, if they told us: "Myself. I'm single", or a matchmaker's own answer. */
export async function startStatus(): Promise<RelationshipStatus | null> {
  const a = await readAnswers();
  if (a?.for?.[0] === 'me') return 'SINGLE';
  const v = a?.for?.[0] === 'friend' ? a.own?.[0] : undefined;
  return RELATIONSHIP_STATUS_KEYS.find((k) => k === v) ?? null;
}

/** What they said they're looking for, to pre-fill setup (they still confirm it there). */
export async function startIntention(): Promise<RelationshipIntention | null> {
  const v = (await readAnswers())?.looking?.[0];
  return v === 'MARRIAGE_ORIENTED' || v === 'SERIOUS_RELATIONSHIP' || v === 'OPEN_TO_EXPLORING' ? v : null;
}
