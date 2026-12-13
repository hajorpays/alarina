'use client';

import { useSyncExternalStore } from 'react';

/** Phones (below Tailwind's `md`): the iOS-style layout applies only here. */
export const PHONE_QUERY = '(max-width: 767.98px)';

function subscribe(cb: () => void) {
  const m = window.matchMedia(PHONE_QUERY);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}

/** True on phone-sized screens. False during server render. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}
