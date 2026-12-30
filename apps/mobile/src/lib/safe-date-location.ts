import * as Location from 'expo-location';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { SAFE_DATE_LOCATION_EVERY_MS, type DatePlanView } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { prefs } from '@/lib/storage';

/**
 * Location for your Safe Date friend (ADR 0080). Only while the app is open: no background
 * tracking. The plans you turned it on for are remembered on this device, and a fresh point goes
 * out when the app opens and every 2 minutes while it's open, until the server says the window has
 * closed (home safe, plan over, sharing stopped).
 */
const KEY = 'safeDateLocation';

async function sharingIds(): Promise<string[]> {
  try {
    const raw = await prefs.get(KEY);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

async function saveIds(ids: string[]) {
  if (ids.length) await prefs.set(KEY, JSON.stringify([...new Set(ids)]));
  else await prefs.remove(KEY);
}

async function here(): Promise<{ lat: number; lng: number; accuracy?: number }> {
  const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return {
    lat: p.coords.latitude,
    lng: p.coords.longitude,
    ...(p.coords.accuracy != null ? { accuracy: Math.min(100_000, Math.max(0, p.coords.accuracy)) } : {}),
  };
}

/** Thrown when the phone won't give a location; the message is ready to show. */
export class LocationRefused extends Error {}

/** Turn it on: asks for "While using the app" the first time, then sends the first point. */
export async function startSharingLocation(planId: string): Promise<DatePlanView> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) {
    throw new LocationRefused(
      perm.canAskAgain ? 'Allow location to share it with your safety friend.' : 'Location is off for MyAlárinà. Turn it on in Settings to share it.',
    );
  }
  let point;
  try {
    point = await here();
  } catch {
    throw new LocationRefused('We couldn’t find your location. Try again in a moment.');
  }
  const next = await api<DatePlanView>(`/date-plans/${planId}/location`, { method: 'POST', body: point });
  await saveIds([...(await sharingIds()), planId]);
  return next;
}

/** Turn it off: the server deletes the point at once. */
export async function stopSharingLocation(planId: string): Promise<void> {
  await saveIds((await sharingIds()).filter((id) => id !== planId));
  await api(`/date-plans/${planId}/location`, { method: 'DELETE' });
}

async function refresh() {
  const ids = await sharingIds();
  if (!ids.length) return;
  const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
  if (!perm?.granted) return;
  let point;
  try {
    point = await here();
  } catch {
    return;
  }
  const keep: string[] = [];
  for (const id of ids) {
    try {
      await api(`/date-plans/${id}/location`, { method: 'POST', body: point });
      keep.push(id);
    } catch (e) {
      // Closed (home safe, over, changed) or gone: stop. Anything else (offline): try next time.
      if (!(e instanceof ApiError && (e.status === 404 || e.status === 409))) keep.push(id);
    }
  }
  if (keep.length !== ids.length) await saveIds(keep);
}

/** Mounted once while signed in. */
export function useSafeDateLocation() {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      void refresh();
      clearInterval(timer);
      timer = setInterval(() => void refresh(), SAFE_DATE_LOCATION_EVERY_MS);
    };
    if (AppState.currentState === 'active' || AppState.currentState == null) start();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') start();
      else clearInterval(timer);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
}
