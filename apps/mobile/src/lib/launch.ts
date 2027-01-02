import { useEffect, useState } from 'react';
import type { LaunchView } from '@alarina/shared';
import { api } from '@/lib/api';

/**
 * Founding Circles (ADR 0083): whether circles come first right now. The server enforces it; this
 * only picks the words and screens. Kept for a minute so several screens share one request.
 */
const OFF: LaunchView = { founding: false, peopleIn: null };
let last: { view: LaunchView; at: number } | null = null;

export async function loadLaunch(): Promise<LaunchView> {
  if (last && Date.now() - last.at < 60_000) return last.view;
  const view = await api<LaunchView>('/launch');
  last = { view, at: Date.now() };
  return view;
}

/** What was last heard, for text shown outside a component. */
export const launchNow = (): LaunchView => last?.view ?? OFF;

export function useLaunch(): LaunchView {
  const [view, setView] = useState<LaunchView>(launchNow);
  useEffect(() => {
    let live = true;
    loadLaunch()
      .then((v) => live && setView(v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return view;
}
