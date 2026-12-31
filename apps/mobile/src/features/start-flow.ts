import type { RelationshipIntention } from '@alarina/shared';
import { ID_CHECK } from '@/lib/config';
import { prefs } from '@/lib/storage';
import type { IconName } from '@/ui/icon';

/**
 * Questions before sign-up (ADR 0082). One step each in a list that opens and folds, with a short reply.
 * Answers stay on this phone; after sign-up only "what you're looking for" pre-fills setup.
 */

export interface Choice {
  key: string;
  label: string;
  /** A quiet second line, on answers shown as rows. */
  detail?: string;
  /** The reply shown once this is picked (the most specific pick wins on multi-choice). */
  reply?: string;
  /** A small icon on the answer. */
  icon?: IconName;
}

export interface Question {
  key: string;
  /** The step's name in the list, once it's answered or still to come. */
  name: string;
  icon: IconName;
  title: string;
  hint?: string;
  multi?: number;
  choices: Choice[];
  /** Shown when nothing more specific applies. */
  reply?: string;
  /** Only for people looking for themselves. */
  self?: boolean;
}

/** What's built in for everyone. The ID line only shows while the ID check is on. */
export const SAFETY: Choice[] = [
  { key: 'vouch', label: 'A friend vouches', detail: 'Everyone comes through someone', icon: 'peopleLine' },
  ...(ID_CHECK ? [{ key: 'id', label: 'Verified ID', detail: 'Checked before anyone sees you', icon: 'faceId' } as const] : []),
  { key: 'private', label: 'Staying private', detail: 'Nothing public, nothing searchable', icon: 'lockLine' },
  { key: 'date', label: 'Date check-ins', detail: 'A friend knows, and checks you’re home', icon: 'location' },
];

export const QUESTIONS: Question[] = [
  {
    key: 'for',
    name: 'You',
    icon: 'person',
    title: 'Who are you here for?',
    choices: [
      { key: 'me', label: 'Myself', icon: 'person', reply: 'Good. Let’s find your person, the private way.' },
      { key: 'friend', label: 'A friend. I’m taken', icon: 'people', reply: 'Lovely. Matchmakers are the heart of this place.' },
    ],
  },
  {
    key: 'looking',
    name: 'What you want',
    icon: 'heartLine',
    title: 'What are you looking for?',
    self: true,
    choices: [
      { key: 'MARRIAGE_ORIENTED', label: 'Marriage', icon: 'heartLine', reply: 'Then you’ll only meet people who want marriage too. No guessing.' },
      { key: 'SERIOUS_RELATIONSHIP', label: 'Something serious', icon: 'starOutline', reply: 'Serious, with room to grow. Same page from day one.' },
      { key: 'OPEN_TO_EXPLORING', label: 'Not sure yet, but intentional', icon: 'leafLine', reply: 'Fair. Clarity comes faster when everyone here is intentional.' },
    ],
  },
  {
    key: 'lately',
    name: 'Dating lately',
    icon: 'bubbleLine',
    title: 'Be honest. How’s dating been lately?',
    multi: 6,
    self: true,
    reply: 'We hear you. It doesn’t have to feel like that.',
    choices: [
      { key: 'talking', label: 'Talking stages', icon: 'bubbleLine', reply: 'Here, people say what they want before you even say hello.' },
      { key: 'situationship', label: 'Situationships', icon: 'circleDashed', reply: 'Here, people say what they want before you even say hello.' },
      { key: 'fake', label: 'Catfish', icon: 'eyeSlash', reply: 'Here, everyone is vouched for by someone who actually knows them.' },
      { key: 'money', label: 'Money talk too soon', icon: 'ticketOutline', reply: 'People come through friends, so they come with manners.' },
      { key: 'notSerious', label: '“Serious” but not', icon: 'hourglass', reply: 'Intentions are asked up front. We only match people who want the same thing.' },
      { key: 'none', label: 'Not dating', icon: 'sun', reply: 'Then you’re starting fresh, the right way.' },
    ],
  },
  {
    key: 'introduce',
    name: 'The family question',
    icon: 'people',
    title: '“When are you introducing someone to us?”',
    hint: 'How often do you hear it?',
    self: true,
    choices: [
      { key: 'family', label: 'Every family gathering', icon: 'people', reply: 'They just want to see you happy. You’ll know when it’s right.' },
      { key: 'mum', label: 'Mostly my mum', icon: 'heartLine', reply: 'She means well. And when you bring someone home, they’ll be worth it.' },
      { key: 'weddings', label: 'At every wedding', icon: 'calendar', reply: 'Your turn is coming, with someone worth the wait.' },
      { key: 'rarely', label: 'Thankfully, rarely', icon: 'sun', reply: 'Love that. No pressure here either. You set the pace.' },
    ],
  },
  {
    key: 'meet',
    name: 'Where you’d meet',
    icon: 'pinLine',
    title: 'Where would you rather meet your person?',
    self: true,
    reply: '4 in 10 Nigerians met their partner through friends or events. That’s exactly how this works.',
    choices: [
      { key: 'friend', label: 'Through a friend', icon: 'peopleLine' },
      { key: 'faith', label: 'Church or mosque', icon: 'sparklesLine' },
      { key: 'event', label: 'At an event', icon: 'ticket' },
      { key: 'anywhere', label: 'Anywhere, if they’re real', icon: 'globe' },
    ],
  },
  {
    key: 'safe',
    name: 'Feeling safe',
    icon: 'shieldLine',
    title: 'What would make you feel safe?',
    hint: 'When you’re meeting someone new.',
    multi: SAFETY.length,
    self: true,
    reply: 'All of it is built in. Nothing to pay, nothing to switch on.',
    choices: SAFETY,
  },
  {
    key: 'matters',
    name: 'What matters',
    icon: 'starOutline',
    title: 'What matters most in a partner?',
    multi: 3,
    self: true,
    reply: 'Noted. We’ll show you why each person fits.',
    choices: [
      { key: 'kind', label: 'Kindness' },
      { key: 'god', label: 'Fear of God' },
      { key: 'family', label: 'Family values' },
      { key: 'ambition', label: 'Ambition' },
      { key: 'mature', label: 'Emotional maturity' },
      { key: 'talk', label: 'Communication' },
      { key: 'humour', label: 'Humour' },
      { key: 'money', label: 'Good with money' },
    ],
  },
  {
    key: 'knows',
    name: 'Your people',
    icon: 'peopleLine',
    title: 'Who knows you best?',
    reply: 'They’re your best vouch. Once you’re in, they can bring you into their circle.',
    choices: [
      { key: 'best', label: 'My best friend', icon: 'heartLine' },
      { key: 'sibling', label: 'A sibling or cousin', icon: 'people' },
      { key: 'work', label: 'A school or work friend', icon: 'bubbleLine' },
      { key: 'faith', label: 'Someone from church or mosque', icon: 'sparklesLine' },
    ],
  },
];

export type Answers = Record<string, string[]>;

/** The questions this person sees: friends-of skip the dating ones. */
export function questionsFor(a: Answers): Question[] {
  const friend = a.for?.[0] === 'friend';
  return QUESTIONS.filter((q) => !friend || !q.self);
}

/** What was answered, short enough for the step's row. */
export function answerLabel(q: Question, picked: string[] | undefined): string | null {
  const labels = q.choices.filter((c) => picked?.includes(c.key)).map((c) => c.label);
  return labels.length ? (labels.length > 1 ? `${labels[0]} +${labels.length - 1}` : labels[0]!) : null;
}

/** The reply for what's picked: the first picked choice with its own reply, else the question's. */
export function replyFor(q: Question, picked: string[]): string | null {
  if (!picked.length) return null;
  const order = q.choices.filter((c) => picked.includes(c.key));
  // "I haven't been dating" only speaks when it's the one answer.
  const specific = order.find((c) => c.reply && (c.key !== 'none' || order.length === 1));
  return specific?.reply ?? q.reply ?? null;
}

export interface PlanLine {
  title: string;
  detail: string;
}

const MATTERS: Record<string, string> = {
  kind: 'Kind',
  god: 'God-fearing',
  family: 'Family-minded',
  ambition: 'Ambitious',
  mature: 'Emotionally mature',
  talk: 'Good at talking things through',
  humour: 'Funny',
  money: 'Financially responsible',
};

/** "Your plan": only lines that follow from what they said. */
export function planFor(a: Answers): PlanLine[] {
  if (a.for?.[0] === 'friend') {
    return [
      { title: 'Vouch for the singles you know', detail: 'Your word is what makes this place trusted' },
      { title: 'Start a circle of your friends', detail: 'They meet people who fit, privately' },
      { title: 'Match two friends', detail: 'They each say yes first. Nobody sees a no' },
    ];
  }
  const lines: PlanLine[] = [];
  const looking = a.looking?.[0];
  if (looking === 'MARRIAGE_ORIENTED') lines.push({ title: 'Only people who want marriage', detail: 'No guessing games' });
  else if (looking === 'SERIOUS_RELATIONSHIP') lines.push({ title: 'Only people who want something serious', detail: 'Same page from day one' });
  else lines.push({ title: 'Only people who are intentional', detail: 'Nobody here is just passing time' });
  const lately = a.lately ?? [];
  lines.push({
    title: 'Vouched for by people who know them',
    detail: lately.includes('fake') ? 'Someone real stands behind each of them' : lately.some((x) => x === 'talking' || x === 'situationship') ? 'No endless talking stages' : 'Real people, real friends behind them',
  });
  const matters = (a.matters ?? []).map((k) => MATTERS[k]).filter(Boolean);
  if (matters.length) {
    const words = matters.length > 1 ? `${matters.slice(0, -1).join(', ')} and ${matters.at(-1)!.toLowerCase()}` : matters[0]!;
    lines.push({ title: words, detail: 'We’ll show you why each person fits' });
  }
  const safe = a.safe ?? [];
  lines.push(
    safe.includes('date')
      ? { title: 'A friend has your back on dates', detail: 'Share your plan with one friend, for safety' }
      : { title: 'Completely private', detail: 'Nobody can search for you' },
  );
  return lines.slice(0, 4);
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
