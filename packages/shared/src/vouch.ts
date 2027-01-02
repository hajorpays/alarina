/**
 * What a vouch says (ADR 0084): a recommender ticks the things they personally know. A friend's
 * word, never a guarantee (CLAUDE.md §3.4). The person sees every tick before they say yes, and
 * only then do others see them, without the recommender's name.
 */
export const VOUCH_CONFIRMS = {
  SINGLE: { ask: 'They’re single', shown: 'Knows they’re single', you: 'You’re single', required: true },
  SERIOUS: { ask: 'They’re ready for something serious', shown: 'Says they’re ready for something serious', you: 'You’re ready for something serious', required: true },
  KNOWS_WORK: { ask: 'I know what they do for work', shown: 'Knows what they do for work', you: 'They know what you do for work', required: false },
  WOULD_INTRODUCE: { ask: 'I’d introduce them to my own family', shown: 'Would introduce them to family', you: 'They’d introduce you to their family', required: false },
} as const;
export type VouchConfirm = keyof typeof VOUCH_CONFIRMS;
export const VOUCH_CONFIRM_KEYS = Object.keys(VOUCH_CONFIRMS) as VouchConfirm[];

/** In their fixed order, once each. */
export const sortConfirms = (list: readonly string[]): VouchConfirm[] => VOUCH_CONFIRM_KEYS.filter((k) => list.includes(k));

/** The two every vouch needs. */
export const confirmsComplete = (list: readonly string[]): boolean => VOUCH_CONFIRM_KEYS.every((k) => !VOUCH_CONFIRMS[k].required || list.includes(k));
