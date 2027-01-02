'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { toast } from 'sonner';
import type { MeResponse, Role } from '@alarina/shared';
import { api, ApiError } from './api';

interface TwoFactorStatus {
  required: boolean;
  enrolled: boolean;
  verified: boolean;
}

export type StaffSession =
  | { state: 'loading' }
  | { state: 'signed-out' }
  /** Signed in, but the account has no staff role: this app offers nothing to members. */
  | { state: 'not-staff' }
  | { state: 'needs-2fa'; me: MeResponse; twoFactor: TwoFactorStatus }
  | { state: 'ready'; me: MeResponse };

const KEY = ['__session'];

async function loadSession(): Promise<StaffSession> {
  try {
    const me = await api<MeResponse>('/auth/me');
    if (!me.roles.length) return { state: 'not-staff' };
    const twoFactor = await api<TwoFactorStatus>('/auth/staff-2fa');
    if (twoFactor.required && !twoFactor.verified) return { state: 'needs-2fa', me, twoFactor };
    return { state: 'ready', me };
  } catch (e) {
    if (e instanceof ApiError && e.status === 403) return { state: 'not-staff' };
    return { state: 'signed-out' };
  }
}

/**
 * Who is using the dashboard. Staff need a session (email code) and, outside dev/test, an
 * authenticator code once per session (ADR 0050). The API enforces both on every route; this
 * only decides which screen to show.
 */
export function useSession() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: loadSession, staleTime: 5 * 60_000, retry: false });
  const session: StaffSession = q.data ?? { state: 'loading' };

  const refresh = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: KEY });
  }, [qc]);

  const signOut = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch (e) {
      // Already signed out is fine. Anything else means the session is still open: say so.
      if (!(e instanceof ApiError && e.status === 401)) {
        toast.error(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
        return;
      }
    }
    await qc.cancelQueries();
    // Show sign-in, then drop every cached staff response. The session entry itself must stay:
    // the gate is watching it, and removing it (qc.clear()) left the old screen up.
    qc.setQueryData<StaffSession>(KEY, { state: 'signed-out' });
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== KEY[0] });
    qc.getMutationCache().clear();
  }, [qc]);

  return { session, refresh, signOut };
}

/** The signed-in staff member (only inside the ready shell). */
export function useStaff(): { me: MeResponse; roles: readonly Role[]; has: (...r: Role[]) => boolean } {
  const { session } = useSession();
  if (session.state !== 'ready') throw new Error('useStaff outside the ready shell');
  const roles = session.me.roles;
  return { me: session.me, roles, has: (...r) => r.some((x) => roles.includes(x)) };
}
