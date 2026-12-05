'use client';

import { useEffect, useState } from 'react';
import type { ParticipantView } from '@alarina/shared';
import { api } from './api';

const KEY = 'alarina.matchmakerMode';

/**
 * True when the signed-in person isn't taking part in matchmaking themselves (ADR 0030), so the
 * navigation shows only what helps their friends. Rechecked on navigation, so joining or leaving
 * matchmaking updates it; the last answer is remembered per device to avoid a flash on load.
 */
export function useMatchmakerMode(path: string): boolean {
  const [helper, setHelper] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === '1') setHelper(true);
    } catch {
      // Storage can be unavailable (private mode); the API answer below still applies.
    }
  }, []);

  useEffect(() => {
    let live = true;
    api<ParticipantView>('/participants/me')
      .then((p) => {
        const value = p.status === 'NOT_STARTED' || p.status === 'WITHDRAWN';
        if (!live) return;
        setHelper(value);
        try {
          localStorage.setItem(KEY, value ? '1' : '0');
        } catch {
          // ignore
        }
      })
      .catch(() => {
        // Not signed in, or offline: keep the current navigation.
      });
    return () => {
      live = false;
    };
  }, [path]);

  return helper;
}
