import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import type { ConversationSummary, DiscoverView, LikesSummary } from '@alarina/shared';
import { api, apiImageBase64 } from './api';
import { scheduleComeback } from './comeback';
import { syncPassActivity } from './pass-activity';
import { writeWidget } from './widget';
import { wordStreak } from './word-streak';

const EVERY_MS = 60_000;

/**
 * While signed in: each time the app comes to the front, push the comeback reminders back and
 * refresh the home-screen widget's counts (ADR 0035). At most once a minute.
 */
export function useAppLife() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let last = 0;
    const run = () => {
      if (Date.now() - last < EVERY_MS) return;
      last = Date.now();
      void scheduleComeback().catch(() => undefined);
      if (Platform.OS === 'ios') void refreshWidget();
    };
    run();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') run();
    });
    // A reminder tapped: straight to Discover.
    const tap = Notifications.addNotificationResponseReceivedListener((r) => {
      if (r.notification.request.content.data?.url === '/discover') router.navigate('/discover');
    });
    return () => {
      sub.remove();
      tap.remove();
    };
  }, []);
}

async function refreshWidget() {
  try {
    const [discover, chats, likes, streak] = await Promise.all([
      api<DiscoverView>('/discover').catch(() => null),
      api<ConversationSummary[]>('/conversations').catch(() => []),
      api<LikesSummary>('/interests/summary').catch(() => null),
      wordStreak().catch(() => 0),
    ]);
    const teaser = likes && likes.count > 0 ? await apiImageBase64('/interests/teaser') : null;
    // The soonest-ending pass (your own circles have no end), for the widget's live countdown.
    const ends = (discover?.passes ?? []).map((p) => p.expiresAt).filter((e): e is string => !!e && Date.parse(e) > Date.now()).sort();
    writeWidget({
      signedIn: true,
      fresh: discover?.cards.length ?? 0,
      unread: chats.filter((c) => c.unread > 0).length,
      open: discover?.open ?? false,
      waiting: likes?.count ?? 0,
      newInCircles: discover?.cards.filter((c) => c.newcomer).length ?? 0,
      interestsLeft: discover?.interestsLeft ?? 0,
      streak,
      passEndsAt: ends[0] ?? null,
      teaser,
    });
    if (discover) syncPassActivity(discover.passes);
  } catch {
    // Best effort.
  }
}
