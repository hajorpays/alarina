/* eslint-disable @typescript-eslint/no-require-imports */
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

/**
 * Native features added after a build (ADR 0052) may be missing from the app installed on a
 * phone until it is rebuilt. Importing such a module would throw and take the screen down, so
 * these are loaded only when the app actually has them; the feature is hidden otherwise.
 */
const has = (name: string) => Platform.OS === 'web' || !!requireOptionalNativeModule(name);

export const clipboard: typeof import('expo-clipboard') | null = has('ExpoClipboard') ? require('expo-clipboard') : null;

export const screenCapture: typeof import('expo-screen-capture') | null =
  Platform.OS !== 'web' && has('ExpoScreenCapture') ? require('expo-screen-capture') : null;

/** Voice notes need expo-audio (recording and playback). */
export const hasAudio = has('ExpoAudio');

/** Recent photos in the chat's + sheet need expo-media-library (added after earlier builds). */
export const mediaLibrary: typeof import('expo-media-library/legacy') | null =
  Platform.OS !== 'web' && has('ExpoMediaLibrary') ? require('expo-media-library/legacy') : null;

/** Scanning a friend's QR needs expo-camera (added after earlier builds). */
export const camera: typeof import('expo-camera') | null = Platform.OS !== 'web' && has('ExpoCamera') ? require('expo-camera') : null;

/** The Play Store install referrer (a shared link passed through an install) needs expo-application. */
export const application: typeof import('expo-application') | null =
  Platform.OS === 'android' && has('ExpoApplication') ? require('expo-application') : null;
