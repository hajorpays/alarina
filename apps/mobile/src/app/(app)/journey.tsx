import JourneySteps from '@/features/journey-steps';
import JourneyClassic from '@/features/journey-classic';
import SetupQuick from '@/features/setup-quick';

/**
 * The guided setup (ADR 0039). Three styles; change this one word to switch:
 * 'quick' — four short pages, nothing asked twice (owner, 2027-01-01);
 * 'steps' — one list of steps that open and fold under the coral glow, with your companion speaking from it;
 * 'classic' — one question per screen with a progress bar.
 */
const SETUP_STYLE: 'quick' | 'steps' | 'classic' = 'quick';

export default function Journey() {
  if (SETUP_STYLE === 'quick') return <SetupQuick />;
  return SETUP_STYLE === 'steps' ? <JourneySteps /> : <JourneyClassic />;
}
