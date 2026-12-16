import { describe, expect, it } from 'vitest';
import { reasonLabel, standing, vouchedLine } from './logic';

describe('recommender helpers', () => {
  it('describes who they vouched for', () => {
    expect(vouchedLine({ vouchedFor: { circleMembers: 0, recommendations: 0 } })).toBe('Hasn’t vouched for anyone yet');
    expect(vouchedLine({ vouchedFor: { circleMembers: 3, recommendations: 0 } })).toBe('3 in their circles');
    expect(vouchedLine({ vouchedFor: { circleMembers: 2, recommendations: 1 } })).toBe('2 in their circles · 1 recommended');
  });

  it('flags a recommender whose people are suspended or reported', () => {
    expect(standing({ reportsAboutVouched: 0, suspendedVouched: 0 }).tone).toBe('ok');
    expect(standing({ reportsAboutVouched: 1, suspendedVouched: 0 })).toEqual({ tone: 'warn', text: '1 report about someone they vouched for' });
    expect(standing({ reportsAboutVouched: 4, suspendedVouched: 0 }).tone).toBe('warn');
    expect(standing({ reportsAboutVouched: 2, suspendedVouched: 1 })).toEqual({ tone: 'bad', text: '1 suspended · 2 reports' });
  });

  it('reads stored reason codes', () => {
    expect(reasonLabel(null)).toBeNull();
    expect(reasonLabel('UNDER_REVIEW')).toBe('Under review');
    expect(reasonLabel('NOT_ENOUGH_INFO')).toBe('Not enough to go on yet');
    expect(reasonLabel('EXISTING_COORDINATOR')).toBe('Ran a circle before approvals began');
  });
});
