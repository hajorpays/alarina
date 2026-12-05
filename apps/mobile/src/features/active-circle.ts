import { useSyncExternalStore } from 'react';

/**
 * Which of your circles you're looking at (ADR 0033: a coordinator can run several). Screens that
 * manage "your circle" pass it as `?circle=`; null means your first.
 */
let current: string | null = null;
const listeners = new Set<() => void>();

export function setActiveCircle(id: string | null): void {
  if (id === current) return;
  current = id;
  listeners.forEach((l) => l());
}

export function useActiveCircle(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => current,
  );
}

/** `/circles/mine…` for the circle you're looking at. */
export function minePath(sub = '', id: string | null = current): string {
  return `/circles/mine${sub}${id ? `?circle=${id}` : ''}`;
}

export function getActiveCircle(): string | null {
  return current;
}
