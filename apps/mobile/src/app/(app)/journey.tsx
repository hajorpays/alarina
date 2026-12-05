import JourneyChat from '@/features/journey-chat';
import JourneyClassic from '@/features/journey-classic';

/**
 * The guided setup (ADR 0039). Two styles; change this one word to switch:
 * 'chat' — a conversation with your companion, with your card filling in at the top;
 * 'classic' — one question per screen with a progress bar.
 */
const SETUP_STYLE: 'chat' | 'classic' = 'chat';

export default function Journey() {
  return SETUP_STYLE === 'chat' ? <JourneyChat /> : <JourneyClassic />;
}
