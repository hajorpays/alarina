import { REVIEW_DECISION_REASONS, REVIEW_REASONS, type ReviewDecision, type ReviewDecisionReason, type ReviewReason, type VerificationProviderName, type VerificationStatus } from '@alarina/shared';
import { ApiError } from '@/lib/api';

export const PROVIDER_LABEL: Record<VerificationProviderName, string> = {
  MOCK: 'Development mock',
  SMILE_ID: 'Smile ID',
  DOJAH: 'Dojah',
};

export const REASON_SHORT: Record<ReviewReason, string> = {
  DOB_MISMATCH: 'Date of birth differs',
  PROVIDER_INCONCLUSIVE: 'Provider unsure',
  DUPLICATE_IDENTITY: 'ID on another account',
  UNDER_18_ON_DOCUMENT: 'Under 18 on ID',
};

export function reasonShort(r: ReviewReason | null): string {
  return r ? REASON_SHORT[r] : 'Needs a look';
}

export function reasonLong(r: ReviewReason | null): string {
  return r ? REVIEW_REASONS[r] : 'The provider asked for a person to check this result.';
}

export const STATUS_LABEL: Record<VerificationStatus, string> = {
  NOT_STARTED: 'Not started',
  PENDING: 'Pending',
  VERIFIED: 'Verified',
  FAILED: 'Failed',
  EXPIRED: 'Expired',
  REQUIRES_REVIEW: 'Needs review',
};

export function decisionLabel(r: ReviewDecisionReason): string {
  return REVIEW_DECISION_REASONS[r].label;
}

/**
 * What each decision does for the member (verification.service `decide`, ADRs 0046/0053/0058).
 * Both decisions send the member a discreet "verification update" notification.
 */
export const DECISION_EFFECT: Record<ReviewDecision, string> = {
  APPROVED:
    'Their ID counts as verified for the usual validity period. Where a verified ID is required they can be seen and matched, and they can send messages in their chats. They get a discreet update.',
  REJECTED:
    'Their check is marked failed. They stay out of view where a verified ID is required and can’t send in chats. They get a discreet update and may try again if they have attempts left.',
};

export function boolLabel(v: boolean | null): string {
  return v == null ? '—' : v ? 'Yes' : 'No';
}

/** A plain message for a failed decision or load; REAUTH_REQUIRED asks the person to sign in again. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'REAUTH_REQUIRED') return 'Please sign out and sign in again to continue.';
    if (e.code === 'SELF_REVIEW') return 'This is your own case, so another reviewer needs to decide it.';
    if (e.status === 404) return 'This case was already decided, so we moved on.';
    if (e.status === 403) return 'Your role can’t do this. Ask a super admin if you need access.';
    return e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong. Please try again.';
}
