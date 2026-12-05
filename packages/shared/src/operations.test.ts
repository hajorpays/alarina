import { describe, expect, it } from 'vitest';
import {
  APPEAL_STATUS_LABELS,
  FEEDBACK_RATING_LABELS,
  FEEDBACK_RATINGS,
  FEEDBACK_TOPIC_KEYS,
  MAX_APPEAL_DETAILS,
  MIN_APPEAL_DETAILS,
  PAUSABLE_SURFACE_KEYS,
} from './operations';
import { NOTIFICATION_CATEGORY, NOTIFICATION_KINDS } from './notifications';

describe('operations constants (ADR 0020)', () => {
  it('never lists safety or privacy routes as pausable', () => {
    for (const forbidden of ['REPORTS', 'BLOCKS', 'EXPORT', 'DELETION', 'SIGN_OUT', 'AUTH']) {
      expect(PAUSABLE_SURFACE_KEYS).not.toContain(forbidden);
    }
  });

  it('labels every rating and appeal status', () => {
    for (const r of FEEDBACK_RATINGS) expect(FEEDBACK_RATING_LABELS[String(r)]).toBeTruthy();
    expect(Object.keys(APPEAL_STATUS_LABELS).sort()).toEqual(
      ['DECISION_KEPT', 'DECISION_REVERSED', 'RECEIVED'].sort(),
    );
    expect(FEEDBACK_TOPIC_KEYS).toContain('OVERALL');
  });

  it('keeps appeal length bounds sensible', () => {
    expect(MIN_APPEAL_DETAILS).toBeGreaterThan(0);
    expect(MAX_APPEAL_DETAILS).toBeGreaterThan(MIN_APPEAL_DETAILS);
  });

  it('puts the new nudges under the account switch', () => {
    expect(NOTIFICATION_KINDS).toContain('VERIFICATION_EXPIRING');
    expect(NOTIFICATION_CATEGORY.VERIFICATION_EXPIRING).toBe('account');
    expect(NOTIFICATION_CATEGORY.APPEAL_DECIDED).toBe('account');
  });
});
