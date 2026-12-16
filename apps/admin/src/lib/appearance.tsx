'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Palette = 'alarina' | 'harbour' | 'grove' | 'ember' | 'slate';
export type Tint = 'neutral' | 'cool' | 'warm';

export interface Appearance {
  palette: Palette;
  tint: Tint;
  /** Corner roundness multiplier, 0.4–1.4. */
  round: number;
  /** Fewer, gentler animations (also honoured automatically from the OS setting). */
  calm: boolean;
}

export const PALETTES: { id: Palette; label: string; swatch: string }[] = [
  { id: 'alarina', label: 'MyAlárinà', swatch: '#e5484d' },
  { id: 'harbour', label: 'Harbour', swatch: '#2a97ab' },
  { id: 'grove', label: 'Grove', swatch: '#3f9a66' },
  { id: 'ember', label: 'Ember', swatch: '#d9722e' },
  { id: 'slate', label: 'Slate', swatch: '#6574e0' },
];

const DEFAULTS: Appearance = { palette: 'alarina', tint: 'neutral', round: 1, calm: false };
const KEY = 'alarina-admin-appearance';

interface Ctx {
  appearance: Appearance;
  set: (patch: Partial<Appearance>) => void;
  reset: () => void;
}

const AppearanceContext = createContext<Ctx | null>(null);

function load(): Appearance {
  if (typeof window === 'undefined') return DEFAULTS;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Appearance> | null;
    return saved ? { ...DEFAULTS, ...saved } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

function apply(a: Appearance) {
  const el = document.documentElement;
  el.dataset.palette = a.palette;
  el.dataset.tint = a.tint;
  el.dataset.calm = a.calm ? '1' : '0';
  el.style.setProperty('--round', String(a.round));
}

/** Palette, glass tint, roundness and calm motion, kept in this browser only (nothing secret). */
export function AppearanceProvider({ children }: { children: ReactNode }) {
  // Screens that show these values render only after sign-in, on the client, so reading
  // localStorage up front can't cause a hydration mismatch.
  const [appearance, setAppearance] = useState<Appearance>(load);

  useEffect(() => {
    apply(appearance);
    localStorage.setItem(KEY, JSON.stringify(appearance));
  }, [appearance]);

  return (
    <AppearanceContext.Provider
      value={{
        appearance,
        set: (patch) => setAppearance((a) => ({ ...a, ...patch })),
        reset: () => setAppearance(DEFAULTS),
      }}
    >
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance(): Ctx {
  const ctx = useContext(AppearanceContext);
  if (!ctx) throw new Error('useAppearance outside AppearanceProvider');
  return ctx;
}

/** True when animations should be minimal: the OS asks for it, or Settings › Calm motion. */
export function useCalm(): boolean {
  const { appearance } = useAppearance();
  const [os, setOs] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setOs(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return os || appearance.calm;
}
