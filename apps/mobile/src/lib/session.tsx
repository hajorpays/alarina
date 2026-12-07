import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { isAdminRole, type MeResponse } from '@alarina/shared';
import { api, ApiError, IS_WEB, setUnauthorizedHandler, tokenStore } from './api';
import { cancelComeback } from './comeback';
import { closeRealtime } from './realtime';
import { authenticate, biometry, unlockOn } from './unlock';
import { writeWidget } from './widget';

/**
 * `locked`: signed in, but Face ID / fingerprint is needed before anything shows (the app sits
 * behind the lock screen). `offline`: a saved session exists but the server can't be reached.
 */
type Status = 'loading' | 'signedOut' | 'signedIn' | 'locked' | 'offline';

/**
 * Back after this long in the background: Face ID / fingerprint again. Short, because a phone
 * stays signed in (ADR 0051); the grace only covers a quick switch to copy a code or share a link.
 */
const RELOCK_MS = 30_000;

async function lockWanted(): Promise<boolean> {
  if (IS_WEB) return false;
  return (await unlockOn()) && (await biometry()).available;
}

interface SessionValue {
  status: Status;
  me: MeResponse | undefined;
  /** Stores the token from a successful sign-in and loads the account. */
  completeSignIn: (token: string | undefined, me: MeResponse) => Promise<void>;
  refreshMe: () => Promise<void>;
  /** Face ID / fingerprint (or the phone's passcode). True when it opened. */
  unlock: () => Promise<boolean>;
  /** Offline at launch: try the saved session again. */
  retry: () => Promise<void>;
  signOut: (everywhere?: boolean) => Promise<void>;
}

const SessionContext = createContext<SessionValue | undefined>(undefined);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<MeResponse>();

  const forget = useCallback(async () => {
    closeRealtime();
    // Signed out: no reminders, and the widget forgets the counts.
    writeWidget({ signedIn: false, fresh: 0, unread: 0, open: false });
    await cancelComeback().catch(() => undefined);
    await tokenStore.clear().catch(() => undefined);
    setMe(undefined);
    setStatus('signedOut');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void forget());
    return () => setUnauthorizedHandler(undefined);
  }, [forget]);

  const check = useCallback(async () => {
    const token = await tokenStore.get().catch(() => null);
    // The web build has no token to read: the cookie (if any) answers /auth/me.
    if (!token && !IS_WEB) return setStatus('signedOut');
    const lock = await lockWanted();
    try {
      setMe(await api<MeResponse>('/auth/me'));
      setStatus(lock ? 'locked' : 'signedIn');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return; // the 401 handler signs out
      // Phone: keep the saved session and offer to try again, never a fresh sign-in.
      setStatus(IS_WEB ? 'signedOut' : 'offline');
    }
  }, []);

  useEffect(() => {
    void check();
    if (!IS_WEB || typeof window === 'undefined') return;
    // Web: the cookie is still there, so look again as soon as the connection is back.
    const again = () => void check();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [check]);

  // Away for a while: lock again on the way back.
  const away = useRef(0);
  useEffect(() => {
    if (IS_WEB) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') away.current = Date.now();
      if (s === 'active' && away.current && Date.now() - away.current > RELOCK_MS) {
        away.current = 0;
        void lockWanted().then((lock) => {
          if (lock) setStatus((st) => (st === 'signedIn' ? 'locked' : st));
        });
      }
    });
    return () => sub.remove();
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      me,
      completeSignIn: async (token, account) => {
        // Staff use the admin dashboard on the web, never the app (ADR 0054). Using the token once
        // ends that session on the server; nothing is kept here.
        if (account.roles.some(isAdminRole)) {
          if (token) await tokenStore.set(token);
          await api('/auth/me').catch(() => undefined);
          await forget();
          throw new ApiError(403, 'STAFF_NOT_IN_APP', 'Staff accounts sign in on the admin dashboard, not the app.');
        }
        await tokenStore.set(token);
        setMe(account);
        setStatus('signedIn');
      },
      refreshMe: async () => setMe(await api<MeResponse>('/auth/me')),
      unlock: async () => {
        const ok = await authenticate();
        if (ok) setStatus((st) => (st === 'locked' ? 'signedIn' : st));
        return ok;
      },
      retry: check,
      signOut: async (everywhere = false) => {
        try {
          await api(everywhere ? '/auth/logout-all' : '/auth/logout', { method: 'POST' });
        } catch {
          // Signing out locally still matters if the network is down; the session expires server-side.
        }
        await forget();
      },
    }),
    [status, me, forget, check],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession must be used inside SessionProvider');
  return v;
}
