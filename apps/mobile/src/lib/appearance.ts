import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';
import { prefs } from './storage';

/** Light, Dark, or follow the phone. Kept on this device only. */
export type AppearanceChoice = 'system' | 'light' | 'dark';

const KEY = 'alarina.appearance';
let current: AppearanceChoice = 'system';
const listeners = new Set<() => void>();

function apply(choice: AppearanceChoice) {
  // The browser build has no setColorScheme; the theme hook reads the choice itself there.
  if (Platform.OS !== 'web') Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
}

/** Restore the saved choice at launch. */
export async function loadAppearance(): Promise<void> {
  try {
    const saved = (await prefs.get(KEY)) as AppearanceChoice | null;
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      current = saved;
      apply(saved);
      listeners.forEach((l) => l());
    }
  } catch {
    // Following the phone is a fine fallback.
  }
}

export function setAppearance(choice: AppearanceChoice): void {
  current = choice;
  apply(choice);
  listeners.forEach((l) => l());
  void prefs.set(KEY, choice).catch(() => undefined);
}

export function useAppearance(): AppearanceChoice {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
