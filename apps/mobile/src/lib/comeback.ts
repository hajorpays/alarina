import * as Notifications from 'expo-notifications';
import { SchedulableTriggerInputTypes } from 'expo-notifications';
import { Platform } from 'react-native';
import { prefs } from './storage';

/**
 * "Come back" reminders (ADR 0035): local notifications the phone schedules for itself, so no
 * server or push token is involved. Every time the app opens, the old ones are cancelled and new
 * ones set for later, so they only ever fire after a few days away.
 *
 * Discreet like every MyAlárinà notification (ADR 0019, 0026): no names, nothing about matches.
 * At 7pm local time, outside quiet hours. Only with notification permission, and never after the
 * person turned notifications off in the app.
 */
const IDS_KEY = 'alarina.comeback.ids';
const OFF_KEY = 'alarina.push.off';
const HOUR = 19;

const REMINDERS: { days: number; body: string }[] = [
  { days: 3, body: 'It’s been a few days. Take a look.' },
  { days: 7, body: 'Still here when you’re ready.' },
];

function at(daysFromNow: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(HOUR, 0, 0, 0);
  return d;
}

export async function cancelComeback(): Promise<void> {
  if (Platform.OS === 'web') return;
  const raw = await prefs.get(IDS_KEY).catch(() => null);
  const ids = raw ? (JSON.parse(raw) as string[]) : [];
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)));
  await prefs.remove(IDS_KEY).catch(() => undefined);
}

/** Pushes the reminders back: call when the app opens or comes to the front. */
export async function scheduleComeback(): Promise<void> {
  if (Platform.OS === 'web') return;
  await cancelComeback();
  if ((await prefs.get(OFF_KEY).catch(() => null)) === '1') return;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  const ids: string[] = [];
  for (const r of REMINDERS) {
    ids.push(
      await Notifications.scheduleNotificationAsync({
        content: { title: 'MyAlárinà', body: r.body, data: { url: '/discover' } },
        trigger: { type: SchedulableTriggerInputTypes.DATE, date: at(r.days), channelId: 'updates' },
      }),
    );
  }
  await prefs.set(IDS_KEY, JSON.stringify(ids));
}
