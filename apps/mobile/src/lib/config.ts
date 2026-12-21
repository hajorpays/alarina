import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the API lives.
 *
 * - `EXPO_PUBLIC_API_URL` wins when set (staging, production, or a tunnel).
 * - In development it falls back to the machine running the Expo dev server, port 4000, so a
 *   phone on the same Wi-Fi reaches the local API. The Android emulator reaches the host as
 *   10.0.2.2.
 */
function devHost(): string {
  const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.20:8081"
  const host = hostUri?.split(':')[0];
  if (host && host !== 'localhost' && host !== '127.0.0.1') return host;
  return Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
}

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost()}:4000`).replace(
  /\/$/,
  '',
);

/** The web app, for legal pages and the features still served there. */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? `http://${devHost()}:3000`).replace(
  /\/$/,
  '',
);

// A release build only ever talks to the API over HTTPS. Plain http is for a dev machine on the
// local Wi-Fi; shipping it would expose sign-in tokens and messages on the network.
if (!__DEV__ && !API_URL.startsWith('https://')) {
  throw new Error('Release builds need an https EXPO_PUBLIC_API_URL.');
}
// The same for the web pages the app opens (legal pages, links it shares).
if (!__DEV__ && !WEB_URL.startsWith('https://')) {
  throw new Error('Release builds need an https EXPO_PUBLIC_WEB_URL.');
}

/**
 * The ID check is hidden for now (owner, 2026-12-21): no "Verify your ID", no "ID verified" chips,
 * no ID filter or help topic. It returns later, likely as a paid verified tick. The server keeps its
 * own rules (VOUCHED_LAUNCH); flip this to bring the screens back.
 */
export const ID_CHECK = false;
