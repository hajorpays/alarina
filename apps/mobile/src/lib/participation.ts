import { useEffect, useSyncExternalStore } from 'react';
import type { ParticipantView } from '@alarina/shared';
import { api } from './api';

/**
 * Matchmaker mode (ADR 0030): someone not taking part in matchmaking themselves (often married
 * friends) sees no Introductions or Messages tabs, only what helps their friends.
 *
 * A tiny shared store: the tabs layout reads it, and any screen that loads the participant
 * (Home does on every focus) updates it, so joining or leaving shows up without a restart.
 */
let helper = false;
const listeners = new Set<() => void>();

export function isHelperStatus(status: ParticipantView['status']): boolean {
  return status === 'NOT_STARTED' || status === 'WITHDRAWN';
}

export function setParticipation(p: Pick<ParticipantView, 'status'>) {
  const next = isHelperStatus(p.status);
  if (next === helper) return;
  helper = next;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** True in matchmaker mode. Loads once when first used; later updates come via setParticipation. */
export function useMatchmakerMode(): boolean {
  useEffect(() => {
    api<ParticipantView>('/participants/me')
      .then(setParticipation)
      .catch(() => {
        // Offline: keep the full navigation.
      });
  }, []);
  return useSyncExternalStore(subscribe, () => helper);
}
