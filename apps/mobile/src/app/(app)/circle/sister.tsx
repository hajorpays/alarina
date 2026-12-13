import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CIRCLE_OPENS_AT, SISTER_CIRCLE_DAYS, type MyCircleView, type SisterOption } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { minePath } from '@/features/active-circle';
import { untilDate } from '@/features/circle-cards';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { Icon } from '@/ui/icon';
import { Glass } from '@/ui/kit';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Banner, EmptyState, ErrorState, haptic, Loading, Text } from '@/ui/primitives';

const first = (n: string) => n.split(' ')[0];

/**
 * Sister circles (ADR 0061): link your circle with a friend's for a week. Both of you agree, either
 * can end it, and one at a time. You never see who browsed or who was interested.
 */
export default function SisterCircle() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { data, setData, error, setError, refreshing, refresh, reload } = useLoad(async () => {
    const circle = (await api<{ circle: MyCircleView | null }>(minePath())).circle;
    const options = circle && !circle.sister ? await api<SisterOption[]>(`/circles/mine/sister-options?circle=${circle.circle.id}`) : [];
    return { circle, options };
  });
  const [chosen, setChosen] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const circle = data.circle;
  const sister = circle?.sister ?? null;
  const pick = data.options.find((o) => o.circleId === chosen);
  const open = (circle?.members.length ?? 0) >= CIRCLE_OPENS_AT;

  async function run(path: string, method: 'POST' | 'DELETE', body?: object) {
    setBusy(true);
    setError(undefined);
    try {
      const next = await api<MyCircleView>(path, { method, body });
      haptic.success();
      setChosen(undefined);
      setData((d) => (d ? { ...d, circle: next } : d));
      if (!next.sister) void reload();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  const ask = () => pick && circle && void run('/circles/mine/sister', 'POST', { circleId: circle.circle.id, sisterCircleId: pick.circleId });
  const answer = (accept: boolean) => sister && void run(`/circles/mine/sister/${sister.id}/respond`, 'POST', { accept });
  const end = () =>
    sister &&
    confirm(
      sister.status === 'ACTIVE' ? `End the link with ${sister.circleName}?` : 'Take back your ask?',
      sister.status === 'ACTIVE' ? 'Members stop browsing each other’s circles now.' : `${first(sister.ownerName)} won’t see it any more.`,
      sister.status === 'ACTIVE' ? 'End' : 'Take Back',
      () => void run(`/circles/mine/sister/${sister.id}`, 'DELETE'),
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: 'Sister Circle' }} />
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: insets.bottom + 120, gap: space.lg }}>
        <Text variant="subheadline" color="secondaryLabel" align="center" style={{ marginHorizontal: space.xxl, marginTop: space.md }}>
          {`Link with a friend’s circle for ${SISTER_CIRCLE_DAYS} days. Your singles and theirs meet each other, with everyone’s usual choices kept.`}
        </Text>

        {error ? <Banner message={error} /> : null}

        {!circle ? (
          <EmptyState icon="people" title="Start your circle first" message="Then you can link it with a friend’s." />
        ) : sister ? (
          <Animated.View
            entering={reduce ? undefined : FadeInDown.duration(240)}
            style={{ marginHorizontal: space.lg, padding: space.lg, gap: space.md, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Icon name={sister.status === 'ACTIVE' ? 'peopleLine' : 'clockLine'} size={22} color={c.label} weight="regular" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="headline" weight="800" numberOfLines={1}>
                  {sister.circleName}
                </Text>
                <Text variant="footnote" color="secondaryLabel">
                  {sister.status === 'ACTIVE'
                    ? `Linked until ${untilDate(sister.expiresAt)}`
                    : sister.status === 'WAITING'
                      ? `Waiting for ${first(sister.ownerName)}`
                      : `${first(sister.ownerName)} would like to link for ${SISTER_CIRCLE_DAYS} days`}
                </Text>
              </View>
            </View>
            {sister.status === 'INCOMING' ? (
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button label="Not Now" onPress={() => answer(false)} disabled={busy} />
                <Button label="Say Yes" primary onPress={() => answer(true)} disabled={busy} />
              </View>
            ) : (
              <Pressable onPress={end} disabled={busy} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}>
                <Text variant="subheadline" weight="600" style={{ color: c.red }}>
                  {sister.status === 'ACTIVE' ? 'End Link' : 'Take Back'}
                </Text>
              </Pressable>
            )}
          </Animated.View>
        ) : !open ? (
          <EmptyState icon="personAdd" title="Almost there" message="Once two singles are in your circle, you can link it with a friend’s." />
        ) : !data.options.length ? (
          <EmptyState icon="people" title="Your friends’ circles show up here" message="When a friend runs a circle with two singles, you can link up with it." />
        ) : (
          <View style={{ gap: space.sm }}>
            <Text variant="title3" weight="800" style={{ marginHorizontal: space.xl, fontFamily: rounded }}>
              Which circle?
            </Text>
            <View style={{ marginHorizontal: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
              {data.options.map((o, i) => {
                const on = chosen === o.circleId;
                return (
                  <Pressable
                    key={o.circleId}
                    onPress={() => {
                      haptic.tap();
                      setChosen(on ? undefined : o.circleId);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${o.circleName}, run by ${o.ownerName}`}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12, borderTopWidth: i ? 0.5 : 0, borderTopColor: c.separator, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
                  >
                    <Icon name="peopleLine" size={20} color={c.label} weight="regular" />
                    <View style={{ flex: 1 }}>
                      <Text variant="body" weight="600" numberOfLines={1}>
                        {o.circleName}
                      </Text>
                      <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
                        {o.membersBand ? `${o.ownerName} · ${o.membersBand}` : o.ownerName}
                      </Text>
                    </View>
                    <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 1.5, borderColor: c.tertiaryLabel, backgroundColor: on ? c.tint : 'transparent' }}>
                      {on ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <View style={{ marginHorizontal: space.xl, gap: space.sm }}>
          {[
            'Only singles who chose to be shown to visitors take part. Anyone can step out.',
            'Every match rule still applies, and the daily limit too.',
            'You never see who browsed or who was interested.',
          ].map((line) => (
            <View key={line} style={{ flexDirection: 'row', gap: space.sm }}>
              <Icon name="check" size={13} color={c.secondaryLabel} />
              <Text variant="footnote" color="secondaryLabel" style={{ flex: 1 }}>
                {line}
              </Text>
            </View>
          ))}
        </View>
      </RefreshScroll>

      {circle && !sister && data.options.length ? (
        <Glass style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: insets.bottom + space.md, borderRadius: radius.capsule, padding: 6 }}>
          <Pressable
            onPress={() => {
              haptic.impact();
              ask();
            }}
            disabled={!pick || busy}
            accessibilityRole="button"
            accessibilityLabel={pick ? `Ask ${pick.ownerName} to link circles` : 'Choose a circle'}
            style={({ pressed }) => ({ height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: c.tint, opacity: !pick ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}
          >
            <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
              {busy ? 'Sending…' : pick ? `Ask ${first(pick.ownerName)}` : 'Choose a circle'}
            </Text>
          </Pressable>
        </Glass>
      ) : null}
    </View>
  );
}

function Button({ label, primary, disabled, onPress }: { label: string; primary?: boolean; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? c.tint : c.fill, opacity: pressed || disabled ? 0.7 : 1 })}
    >
      <Text variant="headline" weight="800" style={{ color: primary ? '#FFFFFF' : c.label }}>
        {label}
      </Text>
    </Pressable>
  );
}
