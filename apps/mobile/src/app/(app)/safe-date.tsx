import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { EMERGENCY_NUMBER, type SafeDateHome, type SafeDateLocation, type WatchView } from '@alarina/shared';
import { callEmergency, planWhen } from '@/features/safe-date';
import { api, errorMessage } from '@/lib/api';
import { timeOfDay } from '@/lib/format';
import { track } from '@/lib/telemetry';
import { useLoad } from '@/lib/use-load';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import { DUR, EASE_IN, stagger } from '@/ui/motion';
import { Banner, Button, ErrorState, haptic, Loading, Screen, Text } from '@/ui/primitives';
import { Display, Em } from '@/ui/vibe';

/**
 * Safe Date (ADR 0078): "Home safe?" for your own plans, and the plans friends shared with you.
 * Push and email both land here; neither names the date, the place or anyone's match.
 */
export default function SafeDate() {
  const { data, error, setError, reload, refreshing, refresh } = useLoad(() =>
    api<SafeDateHome>('/date-plans/home'),
  );
  const reduce = useReducedMotion();
  // A friend sharing their location (ADR 0080): keep it fresh while this screen is open.
  const live = !!data?.watching.some((w) => w.location);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void reload(), 60_000);
    return () => clearInterval(t);
  }, [live, reload]);
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const quiet = !data.checkIns.length && !data.watching.length;
  let i = 0;
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <View style={{ paddingHorizontal: space.lg, gap: space.lg, paddingBottom: space.xxxl }}>
        {error ? <Banner message={error} inline /> : null}
        {data.checkIns.map((p) => (
          <Animated.View
            key={p.planId}
            entering={
              reduce ? undefined : FadeInDown.duration(DUR.base).delay(stagger(i++)).easing(EASE_IN)
            }
            layout={reduce ? undefined : LinearTransition.duration(DUR.base)}
          >
            <CheckInCard plan={p} onDone={reload} onError={setError} />
          </Animated.View>
        ))}
        {data.watching.map((w) => (
          <Animated.View
            key={w.id}
            entering={
              reduce ? undefined : FadeInDown.duration(DUR.base).delay(stagger(i++)).easing(EASE_IN)
            }
          >
            <WatchCard watch={w} />
          </Animated.View>
        ))}
        {quiet ? (
          <View style={{ gap: space.sm, paddingTop: space.xl }}>
            <Display variant="title">
              {'Dates, with a friend '}
              <Em>in the loop</Em>
            </Display>
            <Text variant="callout" color="secondaryLabel">
              Plan a date from a match chat, then share it with one friend. We’ll ask how it went,
              and tell your friend only if you don’t answer.
            </Text>
          </View>
        ) : null}
        <EmergencyLine />
      </View>
    </Screen>
  );
}

/** Two big answers. "Still out" asks again an hour later. */
function CheckInCard({
  plan,
  onDone,
  onError,
}: {
  plan: SafeDateHome['checkIns'][number];
  onDone: () => void;
  onError: (m?: string) => void;
}) {
  const c = useColors();
  const [busy, setBusy] = useState<'safe' | 'out'>();
  const asked = plan.state === 'ASKED';
  async function answer(safe: boolean) {
    setBusy(safe ? 'safe' : 'out');
    onError(undefined);
    try {
      await api(`/date-plans/${plan.planId}/check-in`, { method: 'POST', body: { safe } });
      if (safe) {
        haptic.success();
        track('safe_check_in');
      } else haptic.tap();
      onDone();
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }
  return (
    <Glass
      style={{ borderRadius: 28, borderCurve: 'continuous', padding: space.xl, gap: space.lg }}
    >
      <View style={{ gap: space.xs }}>
        <Display variant="display">
          {'Home '}
          <Em>safe?</Em>
        </Display>
        <Text variant="callout" color="secondaryLabel">
          {asked
            ? `${plan.sharedWith} hears from us only if you don’t answer.`
            : `${plan.sharedWith} has your back tonight.`}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="calendarLine" size={14} color={c.secondaryLabel} />
        <Text variant="subheadline" color="secondaryLabel" numberOfLines={1} style={{ flex: 1 }}>
          {`${plan.dateName} · ${planWhen(plan.startsAt)}`}
        </Text>
      </View>
      <View style={{ gap: space.xs }}>
        <Button
          title="I’m home safe"
          icon="checkCircle"
          busy={busy === 'safe'}
          disabled={!!busy}
          onPress={() => void answer(true)}
        />
        <Button
          title="Still out"
          kind="plain"
          busy={busy === 'out'}
          disabled={!!busy}
          onPress={() => void answer(false)}
        />
      </View>
    </Glass>
  );
}

const STEP: Record<WatchView['step'], string> = {
  PLANNED: 'Plans ahead',
  OUT: 'Out now',
  SAFE: 'Home safe',
  CHANGED: 'Plans changed',
};

/** A friend's shared plan: who, when, where. Never their chat. */
function WatchCard({ watch }: { watch: WatchView }) {
  const c = useColors();
  const first = watch.sharer.name.split(' ')[0]!;
  const safe = watch.step === 'SAFE';
  const d = watch.details;
  return (
    <Glass
      style={{ borderRadius: 28, borderCurve: 'continuous', padding: space.xl, gap: space.lg }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <PersonPhoto
          userId={watch.sharer.userId}
          style={{ width: 44, height: 44, borderRadius: 22 }}
        />
        <View style={{ flex: 1 }}>
          <Text variant="headline" numberOfLines={1}>
            {first}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            {safe ? <Icon name="check" size={11} color={c.green} weight="bold" /> : null}
            <Text
              variant="footnote"
              weight="700"
              style={{ color: safe ? c.green : watch.step === 'OUT' ? c.tint : c.secondaryLabel }}
            >
              {STEP[watch.step]}
            </Text>
          </View>
        </View>
      </View>
      {d ? (
        <View style={{ gap: space.md }}>
          <Display variant="small">{planWhen(d.startsAt)}</Display>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="location" size={14} color={c.secondaryLabel} />
            <Text variant="subheadline" color="secondaryLabel" style={{ flex: 1 }}>
              {d.place}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <PersonPhoto
              userId={d.date.userId}
              style={{ width: 56, height: 56, borderRadius: 28 }}
            />
            <View style={{ flex: 1 }}>
              <Text variant="caption1" color="tertiaryLabel">
                Meeting
              </Text>
              <Text variant="title3" weight="700">
                {d.date.firstName}
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <Text variant="callout" color="secondaryLabel">
          {safe ? `${first} is home. Thanks for having their back.` : 'The details are gone now.'}
        </Text>
      )}
      {watch.location && !safe ? <LiveLocation name={first} at={watch.location} /> : null}
      {watch.conversationId && !safe ? (
        <Button
          title={`Message ${first}`}
          kind="tinted"
          icon="chatsOutline"
          onPress={() => router.push(`/chats/${watch.conversationId}`)}
        />
      ) : null}
    </Glass>
  );
}

/** Opens the phone's maps at the point (never stored or sent anywhere else). */
function openMaps(p: SafeDateLocation) {
  const url = Platform.OS === 'ios' ? `https://maps.apple.com/?q=${p.lat},${p.lng}` : `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  void import('expo-linking').then((L) => L.openURL(url)).catch(() => undefined);
}

/** Where your friend is, while they share it with you (ADR 0080). */
function LiveLocation({ name, at }: { name: string; at: SafeDateLocation }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ height: 0.5, backgroundColor: c.separator }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="location" size={18} color={c.green} />
        <View style={{ flex: 1 }}>
          <Text variant="headline">{`${name}’s location`}</Text>
          <Text variant="footnote" color="secondaryLabel">{`Updated ${timeOfDay(at.at)}${at.accuracy ? ` · within ${at.accuracy < 1000 ? `${Math.round(at.accuracy)} m` : `${(at.accuracy / 1000).toFixed(1)} km`}` : ''}`}</Text>
        </View>
      </View>
      <Button title="Open in Maps" kind="gray" icon="location" onPress={() => openMaps(at)} />
    </View>
  );
}

function EmergencyLine() {
  const c = useColors();
  return (
    <Pressable
      onPress={callEmergency}
      accessibilityRole="button"
      accessibilityLabel={`In danger? Call ${EMERGENCY_NUMBER}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.sm,
        minHeight: 48,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon name="phone" size={15} color={c.red} />
      <Text variant="subheadline" weight="700" style={{ color: c.red }}>
        {`In danger? Call ${EMERGENCY_NUMBER}`}
      </Text>
    </Pressable>
  );
}
