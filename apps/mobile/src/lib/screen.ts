import { Platform, useWindowDimensions } from 'react-native';

/**
 * The web build shows the app as a phone-width column on wide screens (see the root layout), so
 * screens size themselves to that column instead of the whole browser window.
 */
export const WEB_FRAME_WIDTH = 440;

/** The window, capped to the web column's width on the web. Use instead of useWindowDimensions. */
export function useScreen() {
  const d = useWindowDimensions();
  if (Platform.OS !== 'web') return d;
  return { ...d, width: Math.min(d.width, WEB_FRAME_WIDTH) };
}
