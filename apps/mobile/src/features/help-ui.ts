import { HELP_TOPICS, type HelpTopic } from '@alarina/shared';
import { ID_CHECK } from '@/lib/config';
import type { IconName } from '@/ui/icon';

export const TOPIC_ICONS: Record<HelpTopic, IconName> = {
  ACCOUNT: 'person',
  SAFETY: 'shield',
  CIRCLES: 'people',
  MATCHES_CHATS: 'bubble',
  VERIFICATION: 'checkCircle',
  PRIVACY: 'lock',
  BUG: 'warning',
  IDEA: 'sparkles',
  OTHER: 'info',
};

/** Short tile labels; the full wording is in HELP_TOPICS. */
export const TOPIC_SHORT: Record<HelpTopic, string> = {
  ACCOUNT: 'Account',
  SAFETY: 'Safety',
  CIRCLES: 'Circles',
  MATCHES_CHATS: 'Matches & chats',
  VERIFICATION: 'ID check',
  PRIVACY: 'Privacy',
  BUG: 'Not working',
  IDEA: 'An idea',
  OTHER: 'Other',
};

export const topicLabel = (t: HelpTopic) => HELP_TOPICS[t];

/** Quick answers, searchable on the Help screen. Short on purpose. */
export const FAQS: { q: string; a: string; topic: HelpTopic }[] = [
  ...(ID_CHECK ? [{ topic: 'VERIFICATION' as HelpTopic, q: 'Why verify my ID?', a: 'Everyone verifies before chatting, so you know who you’re talking to. It confirms identity, not character.' }] : []),
  { topic: 'CIRCLES', q: 'Who can see my profile?', a: 'Only members of circles you’re in, if you chose to be shown, and people with a pass to that circle. Never the public.' },
  { topic: 'CIRCLES', q: 'What’s a pass?', a: 'A coordinator lets a friend browse their circle for a few days. You only appear if you chose to be shown to visitors.' },
  { topic: 'MATCHES_CHATS', q: 'Does anyone see my “Not now”?', a: 'Never. Nobody is told who passed on them.' },
  { topic: 'SAFETY', q: 'How do I report someone?', a: 'Open their profile or your chat, tap ··· and choose Report. They’re never told who reported them.' },
  { topic: 'MATCHES_CHATS', q: 'What happens to photos I send?', a: 'They stay in the chat, like any message. To send one that opens a single time, switch on View once before sending.' },
  { topic: 'PRIVACY', q: 'Can I download or delete my data?', a: 'Yes. You › Privacy and data has a copy of your data and account deletion.' },
  { topic: 'ACCOUNT', q: 'How do I sign in on a new phone?', a: 'Use the same email, Google or Apple. We send a code to your email.' },
];

/** The topics offered when writing to the team (the ID check is hidden for now, see ID_CHECK). */
export const OFFERED_TOPICS = (keys: readonly HelpTopic[]) => keys.filter((t) => ID_CHECK || t !== 'VERIFICATION');
