'use client';

import { useCallback, useSyncExternalStore } from 'react';

/** True while the media query matches (false during server render). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

const SEEN_KEY = 'alarina.admin.help.seen';
const EMPTY: Record<string, string> = {};
let cache: Record<string, string> | null = null;
const listeners = new Set<() => void>();

function readSeen(): Record<string, string> {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    cache = raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    // Private mode or a corrupt value: start fresh.
    cache = {};
  }
  return cache;
}

/**
 * Which help threads this browser has opened, and at which last message. Stores thread ids and
 * timestamps only (no names or text), so a new member message shows the unread dot again.
 */
export function useSeenThreads() {
  const seen = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readSeen,
    () => EMPTY,
  );
  const markSeen = useCallback((id: string, lastMessageAt: string) => {
    const prev = readSeen();
    if (prev[id] === lastMessageAt) return;
    // Keep the map small: the most recent 200 threads are plenty for the queue.
    const next = Object.fromEntries(Object.entries({ ...prev, [id]: lastMessageAt }).slice(-200));
    cache = next;
    try {
      window.localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures; the dot is a convenience.
    }
    listeners.forEach((l) => l());
  }, []);
  return { seen, markSeen };
}
