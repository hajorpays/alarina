import type { ParticipantView } from '@alarina/shared';

/**
 * The short mobile flow (ADR 0031, 0034): contact is already verified at sign-in and ID checks
 * are optional for now. A photo is required. The last step asks how you want to meet people.
 */
export const STEPS = [
  { key: 'about', label: 'About You' },
  { key: 'intention', label: 'Intentions' },
  { key: 'partner', label: 'Age and Area' },
  { key: 'values', label: 'Lifestyle' },
  { key: 'interests', label: 'Interests' },
  { key: 'photos', label: 'Photos' },
  { key: 'review', label: 'How to Meet' },
] as const;

export type StepKey = (typeof STEPS)[number]['key'];

export const SECTION_STEP: Record<ParticipantView['missing'][number], StepKey> = {
  basics: 'about',
  matchingDetails: 'about',
  intention: 'intention',
  partner: 'partner',
  lifestyle: 'values',
  photos: 'photos',
};

export const SECTION_LABELS: Record<ParticipantView['missing'][number], string> = {
  basics: 'About you',
  matchingDetails: 'Who you would like to be introduced to',
  intention: 'What you are looking for',
  partner: 'Age range',
  lifestyle: 'Values and lifestyle',
  photos: 'Your photo',
};

/** Remembered on the device once the guided setup is done, so it isn't pushed again (ADR 0039). */
export const JOURNEY_DONE = 'journey.done';

export function isStep(s: string | undefined): s is StepKey {
  return STEPS.some((x) => x.key === s);
}
