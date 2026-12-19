import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CIRCLE_OPENS_AT, SISTER_CIRCLE_DAYS, type CircleCoverKey, type MyCircleView, type SisterOption } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { minePath } from '@/features/active-circle';
import { untilDate } from '@/features/circle-cards';
import { CircleCover } from '@/features/circle-ui';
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
 * The page leads with the pair itself: your circle, a link, and theirs (or a space to fill).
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

  // Theirs: the linked circle, the one you picked, or a dashed space.
  const other = sister ? { id: sister.circleId, cover: sister.cover } : pick ? { id: pick.circleId, cover: pick.cover } : null;
  const linked = sister?.status === 'ACTIVE' || !!pick;
  const status = !sister
    ? null
    : sister.status === 'ACTIVE'
      ? { label: `Linked · until ${untilDate(sister.expiresAt)}`, act: false }
      : sister.status === 'WAITING'
        ? { label: `Waiting for ${first(sister.ownerName)}`, act: false }
        : { label: `${first(sister.ownerName)} asked you`, act: true };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: '' }} />
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: insets.bottom + 120, gap: space.xl }}>
        <View style={{ alignItems: 'center', paddingTop: space.md, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Disc id={circle?.circle.id} cover={circle?.circle.cover ?? null} />
            <View style={{ width: 40, height: 40, marginHorizontal: -14, zIndex: 2, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.background }}>
              <Icon name="link" size={18} color={linked ? c.tint : c.tertiaryLabel} />
            </View>
            <Disc id={other?.id} cover={other?.cover ?? null} />
          </View>
          <Text variant="largeTitle" weight="800" align="center" style={{ fontFamily: rounded }}>
            Sister Circle
          </Text>
          {sister ? (
            <Text variant="headline" weight="700" align="center" numberOfLines={1} style={{ marginHorizontal: space.xl, marginTop: -space.sm }}>
              {`${circle?.circle.name ?? 'Your circle'} + ${sister.circleName}`}
            </Text>
          ) : (
            <Text variant="body" color="secondaryLabel" align="center" style={{ marginHorizontal: space.xxl, marginTop: -space.sm }}>
              {`Your singles meet a friend’s for ${SISTER_CIRCLE_DAYS} days.`}
            </Text>
          )}
          {status ? (
            <View style={{ height: 30, paddingHorizontal: 14, borderRadius: 15, justifyContent: 'center', backgroundColor: status.act ? c.tint : c.fill }}>
              <Text variant="subheadline" weight="700" style={{ color: status.act ? '#FFFFFF' : c.label }}>
                {status.label}
              </Text>
            </View>
          ) : null}
        </View>

        {error ? <Banner message={error} /> : null}

        {!circle ? (
          <EmptyState icon="people" title="Start your circle first" message="Then link it with a friend’s." />
        ) : sister ? (
          <Animated.View entering={reduce ? undefined : FadeInDown.duration(240)} style={{ marginHorizontal: space.lg }}>
            {sister.status === 'INCOMING' ? (
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button label="Not Now" onPress={() => answer(false)} disabled={busy} />
                <Button label="Link Circles" primary onPress={() => answer(true)} disabled={busy} />
              </View>
            ) : (
              <Pressable onPress={end} disabled={busy} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'center', padding: space.sm }}>
                <Text variant="subheadline" weight="700" style={{ color: c.red }}>
                  {sister.status === 'ACTIVE' ? 'End Link' : 'Take Back'}
                </Text>
              </Pressable>
            )}
          </Animated.View>
        ) : !open ? (
          <EmptyState icon="personAdd" title="Almost there" message="Two singles in your circle, then you can link." />
        ) : !data.options.length ? (
          <EmptyState icon="people" title="Your friends’ circles show up here" message="Link with one once it has two singles." />
        ) : (
          <View style={{ gap: space.md }}>
            <Text variant="title3" weight="800" style={{ marginHorizontal: space.xl, fontFamily: rounded }}>
              Pick a circle
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginHorizontal: space.lg }}>
              {data.options.map((o) => {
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
                    accessibilityLabel={`${o.circleName}, ${first(o.ownerName)}’s circle`}
                    style={({ pressed }) => ({
                      width: '47.6%',
                      borderRadius: radius.card - 4,
                      borderCurve: 'continuous',
                      overflow: 'hidden',
                      backgroundColor: c.surface,
                      borderWidth: 2.5,
                      borderColor: on ? c.tint : 'transparent',
                      transform: [{ scale: pressed ? 0.97 : 1 }],
                    })}
                  >
                    <CircleCover id={o.circleId} cover={o.cover} ringScale={0.4} style={{ height: 96 }} />
                    {on ? (
                      <View style={{ position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
                        <Icon name="check" size={13} color="#FFFFFF" />
                      </View>
                    ) : null}
                    <View style={{ padding: space.md, gap: 1 }}>
                      <Text variant="subheadline" weight="800" numberOfLines={1}>
                        {o.circleName}
                      </Text>
                      <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
                        {o.membersBand ? `${first(o.ownerName)} · ${o.membersBand}` : first(o.ownerName)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* The promises, at a glance. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.lg, rowGap: space.sm, marginHorizontal: space.lg }}>
          {(
            [
              ['eyeLine', 'Singles opt in'],
              ['shieldLine', 'Match rules kept'],
              ['lockLine', 'Private'],
            ] as const
          ).map(([icon, label]) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Icon name={icon} size={13} color={c.secondaryLabel} />
              <Text variant="caption1" weight="600" color="secondaryLabel">
                {label}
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
            accessibilityLabel={pick ? `Ask ${pick.ownerName} to link circles` : 'Pick a circle'}
            style={({ pressed }) => ({ height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: c.tint, opacity: !pick ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}
          >
            <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
              {busy ? 'Sending…' : pick ? `Ask ${first(pick.ownerName)} to Link` : 'Pick a circle'}
            </Text>
          </Pressable>
        </Glass>
      ) : null}
    </View>
  );
}

/** One circle of the pair: its cover in a round frame, or a dashed space still to fill. */
function Disc({ id, cover }: { id?: string; cover: CircleCoverKey | null }) {
  const c = useColors();
  return id ? (
    <View style={{ width: 96, height: 96, borderRadius: 48, borderWidth: 3, borderColor: c.background, overflow: 'hidden' }}>
      <CircleCover id={id} cover={cover} ringScale={0.35} style={{ width: '100%', height: '100%' }} />
    </View>
  ) : (
    <View style={{ width: 96, height: 96, borderRadius: 48, borderWidth: 2, borderStyle: 'dashed', borderColor: c.tertiaryLabel, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="plus" size={22} color={c.tertiaryLabel} />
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
      style={({ pressed }) => ({ flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? c.tint : c.fill, opacity: pressed || disabled ? 0.7 : 1 })}
    >
      <Text variant="headline" weight="800" style={{ color: primary ? '#FFFFFF' : c.label }}>
        {label}
      </Text>
    </Pressable>
  );
}
