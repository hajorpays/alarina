import { useSyncExternalStore } from 'react';

/**
 * The web build as an installable app. Registers the service worker (production builds only, so
 * the dev server is never cached), and keeps the browser's install prompt for the You tab.
 */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

// iPhone and iPad Safari have no install prompt: Share, then Add to Home Screen.
const appleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

if (typeof window !== 'undefined') {
  if (!__DEV__ && 'serviceWorker' in navigator) {
    const register = () => void navigator.serviceWorker.register('/sw.js').catch(() => {});
    // This module can arrive in a later chunk, after the page's load event has already fired.
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // shown from the You tab instead of the browser's own bar
    deferred = e as InstallPrompt;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

export type InstallKind = 'prompt' | 'apple' | null;

function current(): InstallKind {
  if (typeof window === 'undefined' || standalone()) return null;
  if (deferred) return 'prompt';
  return appleMobile() ? 'apple' : null;
}

/** How this browser can install the app, if it isn't installed already. */
export function useInstallKind(): InstallKind {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    current,
    () => null,
  );
}

/** Opens the browser's install prompt. */
export async function promptInstall(): Promise<void> {
  const p = deferred;
  if (!p) return;
  await p.prompt();
  await p.userChoice.catch(() => undefined);
  deferred = null;
  notify();
}
