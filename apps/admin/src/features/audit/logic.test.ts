import { describe, expect, it } from 'vitest';
import { actionLabel, auditPath, categoryOf, metadataText, nextBefore } from './logic';

describe('auditPath', () => {
  it('sends only the filters the API supports', () => {
    expect(auditPath(undefined, null, 50)).toBe('/admin/audit-logs?limit=50');
    expect(auditPath('  admin.role_granted ', 120, 50)).toBe('/admin/audit-logs?limit=50&action=admin.role_granted&before=120');
  });
  it('drops an empty action', () => {
    expect(auditPath('   ', null, 10)).toBe('/admin/audit-logs?limit=10');
  });
});

describe('nextBefore', () => {
  it('stops on a short page', () => {
    expect(nextBefore([{ id: 9 }, { id: 8 }], 3)).toBeUndefined();
  });
  it('continues from the last (lowest) id of a full page', () => {
    expect(nextBefore([{ id: 9 }, { id: 8 }, { id: 7 }], 3)).toBe(7);
  });
  it('stops when the last id is 1 (nothing lower exists)', () => {
    expect(nextBefore([{ id: 2 }, { id: 1 }], 2)).toBeUndefined();
  });
});

describe('categoryOf / actionLabel', () => {
  it('groups by prefix', () => {
    expect(categoryOf('admin.role_granted')).toBe('staff');
    expect(categoryOf('operations.paused')).toBe('staff');
    expect(categoryOf('report.created')).toBe('safety');
    expect(categoryOf('auth.sign_in')).toBe('access');
    expect(categoryOf('something')).toBe('other');
  });
  it('reads naturally', () => {
    expect(actionLabel('admin.role_granted')).toBe('Role granted');
    expect(actionLabel('staff_2fa.reset')).toBe('Reset');
    expect(actionLabel('plain')).toBe('Plain');
  });
});

describe('metadataText', () => {
  it('shows a dash for nothing and pretty JSON otherwise', () => {
    expect(metadataText(null)).toBe('—');
    expect(metadataText({ role: 'ANALYST' })).toBe('{\n  "role": "ANALYST"\n}');
  });
});
