import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { api } from './api';
import { cancelComeback, scheduleComeback } from './comeback';
import { prefs } from './storage';

/**
 * Discreet push nudges (ADR 0026). The server only ever sends "MyAlárinà — You have an update.";
 * this module asks for permission in context (never at launch), registers the phone's token for
 * the current session, and lets the person turn it off again.
 */
type Status = 'checking' | 'unavailable' | 'denied' | 'off' | 'on';

interface PushValue {
  status: Status;
  reason?: string;
  busy: boolean;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

const OFF_KEY = 'alarina.push.off';
const PushContext = createContext<PushValue | undefined>(undefined);

if (Platform.OS !== 'web') Notifications.setNotificationHandler({
  // In the app already: no banner; the screens show updates themselves.
  handleNotification: () =>
    Promise.resolve({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

function unavailableReason(): string | undefined {
  if (Platform.OS === 'web') return 'Notifications come with the phone app.';
  if (!Device.isDevice) return 'Push notifications need a real phone.';
  if (!projectId()) return "Not set up for this build yet (the app's EAS project is missing).";
  return undefined;
}

async function register(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('updates', {
      name: 'Updates',
      importance: AndroidImportance.DEFAULT,
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    });
  }
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
  await api('/notifications/push-devices', {
    method: 'POST',
    body: { token, platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID' },
  });
}

/** Mounted inside the signed-in app only, so registration always has a session. */
export function PushProvider({ children }: { children: ReactNode }) {
  const reason = unavailableReason();
  // Where push can't work (the web, a simulator) that's known up front, with nothing to check.
  const [status, setStatus] = useState<Status>(reason ? 'unavailable' : 'checking');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (reason) return;
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return setStatus(perm.canAskAgain ? 'off' : 'denied');
    if ((await prefs.get(OFF_KEY)) === '1') return setStatus('off');
    try {
      await register();
      setStatus('on');
    } catch {
      setStatus('off');
    }
  }, [reason]);

  // Checked after the first render; everything it sets comes after the permission lookup.
  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);

  const value = useMemo<PushValue>(
    () => ({
      status,
      reason,
      busy,
      enable: async () => {
        setBusy(true);
        try {
          await prefs.remove(OFF_KEY);
          const perm = await Notifications.requestPermissionsAsync({
            ios: { allowAlert: true, allowBadge: false, allowSound: true },
          });
          if (!perm.granted) return setStatus(perm.canAskAgain ? 'off' : 'denied');
          await register();
          setStatus('on');
        } catch {
          setStatus('off');
        } finally {
          void scheduleComeback().catch(() => undefined);
          setBusy(false);
        }
      },
      disable: async () => {
        setBusy(true);
        try {
          await prefs.set(OFF_KEY, '1');
          await cancelComeback().catch(() => undefined);
          await api('/notifications/push-devices/current', { method: 'DELETE' });
          setStatus('off');
        } finally {
          setBusy(false);
        }
      },
    }),
    [status, reason, busy],
  );

  return <PushContext.Provider value={value}>{children}</PushContext.Provider>;
}

export function usePush(): PushValue {
  const v = useContext(PushContext);
  if (!v) throw new Error('usePush must be used inside PushProvider');
  return v;
}
