/** Relationship intentions (CLAUDE.md §4, ADR 0003). Never inferred — only explicitly selected. */
export const RELATIONSHIP_INTENTIONS = [
  'MARRIAGE_ORIENTED',
  'SERIOUS_RELATIONSHIP',
  'OPEN_TO_EXPLORING',
] as const;

export type RelationshipIntention = (typeof RELATIONSHIP_INTENTIONS)[number];

export interface IntentionSelection {
  intention: RelationshipIntention;
  /** Explicit opt-in, meaningful when intention is SERIOUS_RELATIONSHIP. */
  openToMarriage?: boolean;
  /** Explicit opt-in, meaningful when intention is OPEN_TO_EXPLORING. */
  openToSerious?: boolean;
}

/**
 * Hard eligibility rule from ADR 0003. Symmetric.
 *
 *              Marriage   Serious              Exploring
 * Marriage     yes        if S.openToMarriage  no
 * Serious                 yes                  if E.openToSerious
 * Exploring                                    yes
 */
export function areIntentionsCompatible(a: IntentionSelection, b: IntentionSelection): boolean {
  if (a.intention === b.intention) return true;

  const pair = new Set([a.intention, b.intention]);
  const find = (i: RelationshipIntention) => (a.intention === i ? a : b);

  if (pair.has('MARRIAGE_ORIENTED') && pair.has('SERIOUS_RELATIONSHIP')) {
    return find('SERIOUS_RELATIONSHIP').openToMarriage === true;
  }
  if (pair.has('SERIOUS_RELATIONSHIP') && pair.has('OPEN_TO_EXPLORING')) {
    return find('OPEN_TO_EXPLORING').openToSerious === true;
  }
  // MARRIAGE_ORIENTED with OPEN_TO_EXPLORING is never compatible.
  return false;
}
