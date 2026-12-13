/**
 * The coordinator's full-screen view hands a member back to the Members screen, which opens that
 * member's options (pass, Spotlight, remove…) where they already live. Memory only.
 */
let pending: string | null = null;

export function askMemberOptions(userId: string) {
  pending = userId;
}

/** The member to open options for, once: reading it clears it. */
export function takeMemberOptions(): string | null {
  const id = pending;
  pending = null;
  return id;
}
