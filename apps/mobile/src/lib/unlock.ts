import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';
import { prefs } from './storage';

const KEY = 'unlock.biometric';

export interface Biometry {
  available: boolean;
  /** What the phone calls it: "Face ID", "Touch ID", "Fingerprint" or "Face unlock". */
  label: string;
  face: boolean;
}

/** Whether this phone has Face ID / a fingerprint set up. The web build never does. */
export async function biometry(): Promise<Biometry> {
  if (Platform.OS === 'web') return { available: false, label: '', face: false };
  const [hardware, enrolled, types] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
    LocalAuthentication.supportedAuthenticationTypesAsync(),
  ]).catch((): [boolean, boolean, LocalAuthentication.AuthenticationType[]] => [false, false, []]);
  const face = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
  const label = Platform.OS === 'ios' ? (face ? 'Face ID' : 'Touch ID') : face ? 'Face unlock' : 'Fingerprint';
  return { available: hardware && enrolled, label, face };
}

/** On unless the person turned it off. */
export async function unlockOn(): Promise<boolean> {
  return (await prefs.get(KEY).catch(() => null)) !== '0';
}

export async function setUnlockOn(on: boolean): Promise<void> {
  await prefs.set(KEY, on ? '1' : '0');
}

/** Asks for the face or finger; the phone's passcode is the fallback. True when it matched. */
export async function authenticate(): Promise<boolean> {
  const r = await LocalAuthentication.authenticateAsync({
    promptMessage: 'Unlock MyAlárinà',
    cancelLabel: 'Cancel',
    fallbackLabel: 'Use passcode',
    disableDeviceFallback: false,
  }).catch(() => ({ success: false }));
  return r.success;
}
