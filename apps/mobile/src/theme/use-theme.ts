import { createContext, createElement, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useAppearance } from '@/lib/appearance';
import { palette, type Palette } from './tokens';

/** A part of the app that always shows one scheme (the sign-in flow is always dark). */
const SchemeOverride = createContext<'light' | 'dark' | null>(null);

export function ForceScheme({ scheme, children }: { scheme: 'light' | 'dark'; children: ReactNode }) {
  return createElement(SchemeOverride.Provider, { value: scheme }, children);
}

/**
 * Light or Dark: your choice in You → Appearance, otherwise the device setting (Apple HIG).
 * Reading the choice here (not only through Appearance.setColorScheme) also makes it work in
 * the web build, where the browser decides the system scheme.
 */
export function useScheme(): 'light' | 'dark' {
  const forced = useContext(SchemeOverride);
  const system = useColorScheme();
  const choice = useAppearance();
  if (forced) return forced;
  if (choice !== 'system') return choice;
  return system === 'dark' ? 'dark' : 'light';
}

export function useColors(): Palette {
  return useScheme() === 'dark' ? palette.dark : palette.light;
}

export function useIsDark(): boolean {
  return useScheme() === 'dark';
}
