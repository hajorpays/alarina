import JourneySteps from '@/features/journey-steps';
import JourneyClassic from '@/features/journey-classic';

/**
 * The guided setup (ADR 0039). Two styles; change this one word to switch:
 * 'steps' — one list of steps that open and fold under the coral glow, with your companion speaking from it;
 * 'classic' — one question per screen with a progress bar.
 */
const SETUP_STYLE: 'steps' | 'classic' = 'steps';

export default function Journey() {
  return SETUP_STYLE === 'steps' ? <JourneySteps /> : <JourneyClassic />;
}
