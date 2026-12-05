import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import type { PausableSurface, PauseView } from '@alarina/shared';
import { useStaffAction, when } from '@/features/staff-ui';
import { api, errorMessage } from '@/lib/api';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Banner, ErrorState, haptic, Loading, Text } from '@/ui/primitives';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { toast } from '@/ui/toast-store';
import { Toggle } from '@/ui/toggle';

/** What each switch stops, in a line, and its icon. */
const ABOUT: Record<PausableSurface, { icon: IconName; title: string; stops: string }> = {
  NOMINATIONS: { icon: 'envelope', title: 'Invitations', stops: 'New nominations, invites and circle links' },
  INTRODUCTION_PROPOSALS: { icon: 'introductions', title: 'Introductions', stops: 'Friend introductions, referrals and Spotlights' },
  MATCHING_ENGINE: { icon: 'sparkles', title: 'Matching', stops: 'Platform matching runs' },
  MESSAGING: { icon: 'bubble', title: 'Messages', stops: 'Sending new messages. Chats stay readable' },
  TEXT_ALERTS: { icon: 'bell', title: 'Nudges', stops: 'Out-of-app nudges. They wait and send once resumed' },
};

/**
 * Incident switches (OPERATIONS_ADMIN / SUPER_ADMIN, ADR 0020). A change takes effect within
 * seconds and is logged. Pausing asks first and may ask for your password again.
 */
export default function PauseSwitches() {
  const c = useColors();
  const reduce = useReducedMotion();
  const [items, setItems] = useState<PauseView[]>();
  const [loadError, setLoadError] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const { busy, error, run, sheet } = useStaffAction();

  const load = useCallback(async () => {
    try {
      setItems(await api<PauseView[]>('/admin/pauses'));
      setLoadError(undefined);
    } catch (e) {
      setLoadError(errorMessage(e));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const set = (p: PauseView, paused: boolean) =>
    run(p.surface, async () => {
      setItems(await api<PauseView[]>(`/admin/pauses/${p.surface}`, { method: 'PUT', body: { paused } }));
      haptic.success();
      toast.success(`${ABOUT[p.surface].title} ${paused ? 'paused' : 'running again'}.`);
    });

  const flip = (p: PauseView) => {
    haptic.tap();
    const about = ABOUT[p.surface];
    if (p.paused) confirm(`Resume ${about.title.toLowerCase()}?`, 'It starts working again for everyone within seconds.', 'Resume', () => void set(p, false), false);
    else confirm(`Pause ${about.title.toLowerCase()}?`, `${about.stops} stop for everyone within seconds. Members see “paused for a short while”.`, 'Pause', () => void set(p, true));
  };

  if (!items) return loadError ? <ErrorState message={loadError} onRetry={load} /> : <Loading kind="list" />;
  const paused = items.filter((p) => p.paused);

  return (
    <RefreshScroll
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      refreshing={refreshing}
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.lg }}
    >
      <Stack.Screen options={{ title: 'Pause Switches' }} />

      {/* Where things stand */}
      <Animated.View
        layout={reduce ? undefined : LinearTransition.duration(200)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: '#111114' }}
      >
        <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: paused.length ? 'rgba(242,69,75,0.18)' : 'rgba(52,199,89,0.18)' }}>
          <Icon name={paused.length ? 'pause' : 'checkCircle'} size={22} color={paused.length ? '#FF4F55' : '#34C759'} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight="800" style={{ color: '#FFFFFF', fontSize: 20, lineHeight: 25, fontFamily: rounded }}>
            {paused.length ? `${paused.length} of ${items.length} paused` : 'Everything is running'}
          </Text>
          <Text variant="footnote" style={{ color: 'rgba(255,255,255,0.65)' }}>
            {paused.length ? paused.map((p) => ABOUT[p.surface].title).join(', ') : 'Switch something off only during an incident.'}
          </Text>
        </View>
      </Animated.View>

      {error ? <Banner message={error} /> : null}

      {/* The switches */}
      <View style={{ gap: space.sm }}>
        {items.map((p, i) => {
          const about = ABOUT[p.surface];
          const on = !p.paused;
          return (
            <Animated.View
              key={p.surface}
              entering={reduce ? undefined : FadeInDown.delay(i * 45).duration(300)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, paddingLeft: space.lg, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: p.paused ? c.tintedFill : c.surface, borderWidth: p.paused ? 1 : 0, borderColor: `${c.tint}55` }}
            >
              <Icon name={about.icon} size={20} color={p.paused ? c.tint : c.label} />
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text variant="headline" weight="700">
                    {about.title}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 20, paddingHorizontal: 7, borderRadius: 10, backgroundColor: p.paused ? `${c.tint}22` : `${c.green}1F` }}>
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: p.paused ? c.tint : c.green }} />
                    <Text variant="caption2" weight="700" style={{ color: p.paused ? c.tint : c.green }}>
                      {p.paused ? 'Paused' : 'Running'}
                    </Text>
                  </View>
                </View>
                <Text variant="footnote" color="secondaryLabel">
                  {about.stops}
                </Text>
                {p.updatedAt ? (
                  <Text variant="caption1" color="tertiaryLabel">
                    Changed {when(p.updatedAt)}
                  </Text>
                ) : null}
              </View>
              {/* On = running. */}
              <Toggle value={on} disabled={!!busy} onValueChange={() => flip(p)} accessibilityLabel={`${about.title}: ${p.paused ? 'paused' : 'running'}`} />
            </Animated.View>
          );
        })}
      </View>

      {/* What can never be paused */}
      <View style={{ flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface }}>
        <Icon name="shield" size={18} color={c.green} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="subheadline" weight="700">
            Always on
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            Reports, blocking, signing out, data copies and account deletion can never be paused.
          </Text>
        </View>
      </View>
      {sheet}
    </RefreshScroll>
  );
}
