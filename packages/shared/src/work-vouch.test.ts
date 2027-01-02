import { describe, expect, it } from 'vitest';
import { confirmsComplete, sortConfirms } from './vouch';
import { cleanWorkTitle, isWorkTitle, workComplete, workLine } from './work';

describe('work (ADR 0084)', () => {
  it('reads as one line', () => {
    expect(workLine({ status: 'EMPLOYED', title: ' Product   designer ' })).toBe('Product designer');
    expect(workLine({ status: 'BUSINESS_OWNER', title: 'Catering' })).toBe('Runs a business · Catering');
    expect(workLine({ status: 'STUDENT', title: null })).toBe('Student');
    expect(workLine({ status: 'BETWEEN_JOBS', title: null })).toBe('Between jobs');
    expect(workLine(null)).toBeNull();
  });
  it('takes job titles and refuses contact details', () => {
    for (const ok of ['Nurse', 'Lawyer (M&A)', 'Ọ̀nà engineer', 'Level 3 teacher', "Chef's assistant", 'R&D lead, oil/gas']) expect(isWorkTitle(ok), ok).toBe(true);
    for (const no of ['', 'x', '0803 123 4567', 'Call 08031234567', 'me@x.ng', '@handle', 'www.shop', 'shop.com', 'a'.repeat(61), '12345']) expect(isWorkTitle(no), no).toBe(false);
  });
  it('needs a title only where it helps', () => {
    expect(workComplete('EMPLOYED', '  ')).toBe(false);
    expect(workComplete('EMPLOYED', 'Nurse')).toBe(true);
    expect(workComplete('STUDENT', null)).toBe(true);
    expect(workComplete('BETWEEN_JOBS', null)).toBe(true);
    expect(workComplete(null, 'Nurse')).toBe(false);
    expect(cleanWorkTitle('  ')).toBeNull();
  });
});

describe('vouch confirmations (ADR 0084)', () => {
  it('needs single and serious; the rest are optional', () => {
    expect(confirmsComplete(['SINGLE', 'SERIOUS'])).toBe(true);
    expect(confirmsComplete(['SINGLE', 'KNOWS_WORK', 'WOULD_INTRODUCE'])).toBe(false);
    expect(confirmsComplete([])).toBe(false);
  });
  it('keeps a fixed order, once each, known ones only', () => {
    expect(sortConfirms(['WOULD_INTRODUCE', 'SINGLE', 'SINGLE', 'RICH'])).toEqual(['SINGLE', 'WOULD_INTRODUCE']);
  });
});
