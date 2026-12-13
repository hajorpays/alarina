import { describe, expect, it } from 'vitest';
import { ADMIN_ROLES, type AdminMemberRow, type Role } from '@alarina/shared';
import { adminRolesOf, blockedReason, changeEffect, lookupProblem, mergeRoster, ROLE_ACCESS } from './logic';

const row = (id: string, firstName: string | null, roles: Role[]): AdminMemberRow => ({
  id,
  firstName,
  emailMasked: null,
  status: 'ACTIVE',
  createdAt: '2026-12-01T00:00:00.000Z',
  roles,
  verificationStatus: 'NOT_STARTED',
  matchmakingStatus: 'NOT_STARTED',
});

describe('ROLE_ACCESS', () => {
  it('explains every staff role', () => {
    for (const r of ADMIN_ROLES) expect(ROLE_ACCESS[r].can).toBeTruthy();
  });
});

describe('adminRolesOf', () => {
  it('drops member roles', () => {
    expect(adminRolesOf(['MATCHMAKER', 'ANALYST', 'SUPER_ADMIN'])).toEqual(['SUPER_ADMIN', 'ANALYST']);
  });
});

describe('mergeRoster', () => {
  it('lists each person once, super admins first, then by name', () => {
    const a = row('a', 'Zainab', ['SUPER_ADMIN', 'ANALYST']);
    const b = row('b', 'Bola', ['ANALYST']);
    const c = row('c', 'Ade', ['ANALYST']);
    const out = mergeRoster([[a], undefined, [b, a, c]]);
    expect(out.map((r) => r.id)).toEqual(['a', 'c', 'b']);
  });
});

describe('lookupProblem', () => {
  it('accepts a whole email or a long id prefix', () => {
    expect(lookupProblem('ada@example.com')).toBeNull();
    expect(lookupProblem('a1b2c3d4')).toBeNull();
    expect(lookupProblem('a1b2c3d4-e5f6')).toBeNull();
  });
  it('refuses names, short ids and partial emails', () => {
    expect(lookupProblem('Tunde')).toMatch(/never by name/);
    expect(lookupProblem('a1b2')).toMatch(/first 8/);
    expect(lookupProblem('ada@')).toMatch(/whole email/);
    expect(lookupProblem('  ')).toBeTruthy();
  });
});

describe('blockedReason', () => {
  it('stops removing your own super-admin role, like the API', () => {
    expect(blockedReason({ kind: 'revoke', role: 'SUPER_ADMIN' }, 'me', 'me')).toBeTruthy();
    expect(blockedReason({ kind: 'revoke', role: 'ANALYST' }, 'me', 'me')).toBeNull();
    expect(blockedReason({ kind: 'revoke', role: 'SUPER_ADMIN' }, 'other', 'me')).toBeNull();
  });
});

describe('changeEffect', () => {
  it('warns that a first staff role makes the account staff-only', () => {
    expect(changeEffect({ kind: 'grant', role: 'ANALYST' }, ['MATCHMAKER'], 'Ada')).toMatch(/staff-only/);
    expect(changeEffect({ kind: 'grant', role: 'ANALYST' }, ['SUPPORT_AGENT'], 'Ada')).not.toMatch(/staff-only/);
  });
  it('says when removing the last staff role ends staff access', () => {
    expect(changeEffect({ kind: 'revoke', role: 'ANALYST' }, ['ANALYST'], 'Ada')).toMatch(/no longer be staff/);
    expect(changeEffect({ kind: 'revoke', role: 'ANALYST' }, ['ANALYST', 'SUPPORT_AGENT'], 'Ada')).not.toMatch(/no longer/);
  });
});
