import type { AdminMemberDetail } from '@alarina/shared';
import { describe, expect, it } from 'vitest';
import { actionFor, checkQuery, consentLabel, countTiles, isUuid, parseStaffRole, parseStatus, roleChips, searchPath, sessionsEnded } from './logic';

const ID = '3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f';

describe('checkQuery', () => {
  it('accepts a whole email', () => {
    expect(checkQuery('  Ada@Example.com ')).toEqual({ ok: true, kind: 'email', q: 'Ada@Example.com' });
  });
  it('refuses part of an email', () => {
    expect(checkQuery('ada@')).toMatchObject({ ok: false });
    expect(checkQuery('@gmail.com')).toMatchObject({ ok: false });
    expect(checkQuery('ada@gmail')).toMatchObject({ ok: false });
  });
  it('refuses names', () => {
    const r = checkQuery('Adaeze');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/Names can’t be searched/);
  });
  it('needs 8 hex characters of an id, ignoring dashes', () => {
    expect(checkQuery('3f2a9c1')).toEqual({ ok: false, message: 'Add 1 more ID character.' });
    expect(checkQuery('3F2A9C1E')).toEqual({ ok: true, kind: 'id', q: '3f2a9c1e' });
    expect(checkQuery('3f2a-9c1')).toMatchObject({ ok: false });
    expect(checkQuery(ID)).toMatchObject({ ok: true, kind: 'id' });
  });
  it('says nothing for an empty box', () => {
    expect(checkQuery('   ')).toEqual({ ok: false, message: null });
  });
});

describe('searchPath', () => {
  it('builds a path for a valid query with filters', () => {
    expect(searchPath('ada@example.com', { status: 'SUSPENDED', role: null })).toBe('/admin/users?q=ada%40example.com&status=SUSPENDED&limit=25');
  });
  it('lists staff only with an empty query and a staff role', () => {
    expect(searchPath('', { status: null, role: 'SUPPORT_AGENT' })).toBe('/admin/users?role=SUPPORT_AGENT&limit=25');
    expect(searchPath('', { status: null, role: 'PARTICIPANT' })).toBeNull();
    expect(searchPath('', { status: 'ACTIVE', role: null })).toBeNull();
    expect(searchPath('Ada', { status: null, role: null })).toBeNull();
  });
});

describe('parsing and labels', () => {
  it('ignores unknown URL filters', () => {
    expect(parseStatus('SUSPENDED')).toBe('SUSPENDED');
    expect(parseStatus('nope')).toBeNull();
    expect(parseStaffRole('SAFETY_REVIEWER')).toBe('SAFETY_REVIEWER');
    expect(parseStaffRole('PARTICIPANT')).toBeNull();
  });
  it('checks full uuids', () => {
    expect(isUuid(ID)).toBe(true);
    expect(isUuid('3f2a9c1e')).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
  it('puts staff roles first', () => {
    expect(roleChips(['PARTICIPANT', 'SUPPORT_AGENT']).map((r) => r.label)).toEqual(['Support', 'Single']);
  });
  it('labels consents, including unknown ones', () => {
    expect(consentLabel('MESSAGING')).toBe('Messaging');
    expect(consentLabel('SOMETHING_NEW')).toBe('Something new');
  });
  it('words sessions ended', () => {
    expect(sessionsEnded(0)).toBe('They had no active sessions.');
    expect(sessionsEnded(1)).toBe('Signed out of 1 device.');
    expect(sessionsEnded(3)).toBe('Signed out of 3 devices.');
  });
});

describe('actionFor', () => {
  const member = (o: Partial<Pick<AdminMemberDetail, 'id' | 'status' | 'roles'>> & { suspended?: boolean } = {}) => ({
    id: o.id ?? ID,
    status: o.status ?? 'ACTIVE',
    roles: o.roles ?? [],
    suspension: { suspended: o.suspended ?? false, matchingRestricted: null, history: [] },
  });
  const ops = { id: 'me', roles: ['OPERATIONS_ADMIN'] as const };
  it('offers nothing to support agents', () => {
    expect(actionFor(member(), { id: 'me', roles: ['SUPPORT_AGENT'] })).toEqual({ kind: 'none', why: null });
  });
  it('offers suspend, or restore when suspended', () => {
    expect(actionFor(member(), ops)).toEqual({ kind: 'suspend' });
    expect(actionFor(member({ status: 'SUSPENDED', suspended: true }), ops)).toEqual({ kind: 'restore' });
  });
  it('never on yourself', () => {
    expect(actionFor(member({ id: 'me' }), ops)).toMatchObject({ kind: 'none' });
  });
  it('staff accounts only for super admins', () => {
    expect(actionFor(member({ roles: ['SUPPORT_AGENT'] }), ops)).toMatchObject({ kind: 'none' });
    expect(actionFor(member({ roles: ['SUPPORT_AGENT'] }), { id: 'me', roles: ['SUPER_ADMIN'] })).toEqual({ kind: 'suspend' });
  });
  it('not on closing accounts', () => {
    expect(actionFor(member({ status: 'PENDING_DELETION' }), ops)).toMatchObject({ kind: 'none' });
  });
});

describe('countTiles', () => {
  const counts: AdminMemberDetail['counts'] = {
    reportsMade: 1, reportsAgainst: null, blocksMade: 0, blockedBy: null, activeSessions: 2,
    friends: 4, circlesCoordinated: 1, circlesJoined: 2, openHelpRequests: 1,
  };
  it('leaves out counts withheld for the role', () => {
    const keys = countTiles(counts).map((t) => t.key);
    expect(keys).not.toContain('reportsAgainst');
    expect(keys).not.toContain('blockedBy');
    expect(keys).toHaveLength(7);
  });
  it('shows them, flagged, when returned', () => {
    const t = countTiles({ ...counts, reportsAgainst: 2, blockedBy: 0 });
    expect(t.find((x) => x.key === 'reportsAgainst')).toMatchObject({ value: 2, attention: true });
    expect(t.find((x) => x.key === 'blockedBy')).toMatchObject({ value: 0, attention: false });
    expect(t.find((x) => x.key === 'openHelpRequests')?.attention).toBe(true);
  });
});
