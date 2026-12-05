import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import type { ConversationSummary, DiscoverView } from '@alarina/shared';
import { api } from './api';
import { scheduleComeback } from './comeback';
import { syncPassActivity } from './pass-activity';
import { writeWidget } from './widget';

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
    const [discover, chats] = await Promise.all([
      api<DiscoverView>('/discover').catch(() => null),
      api<ConversationSummary[]>('/conversations').catch(() => []),
    ]);
    writeWidget({
      signedIn: true,
      fresh: discover?.cards.length ?? 0,
      unread: chats.filter((c) => c.unread > 0).length,
      open: discover?.open ?? false,
    });
    if (discover) syncPassActivity(discover.passes);
  } catch {
    // Best effort.
  }
}
