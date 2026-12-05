import { router, Stack, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useScreen } from '@/lib/screen';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MyCircleView, OwnerMemberView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { minePath } from '@/features/active-circle';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import { Banner, Button, EmptyState, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { daysLeft } from '@/features/circle-ui';

type Action = 'pass' | 'spotlight';

const THEME: Record<
  Action,
  { title: string; kicker: string; lead: string; button: string; icon: IconName; colors: [string, string, string]; done: (n: string) => string; doneTitle: string }
> = {
  pass: {
    title: 'Give a Pass',
    kicker: 'ALÁRINÀ PASS',
    lead: 'For 7 days, your friend browses the singles here who chose to be shown, and can say “Interested”. You can end it any time.',
    button: 'Hand over the pass',
    icon: 'ticket',
    colors: ['#FFB443', '#FF7A59', '#F2454B'],
    doneTitle: 'Pass delivered',
    done: (n) => `${n} can now see your circle in Discover for 7 days.`,
  },
  spotlight: {
    title: 'Spotlight a Member',
    kicker: 'SPOTLIGHT',
    lead: 'Up to 10 people in your circle see their card. We ask them first.',
    button: 'Ask to spotlight',
    icon: 'sparkles',
    colors: ['#B49BFF', '#7B5BEF', '#4B3BC4'],
    doneTitle: 'Asked',
    done: (n) => `Nothing is shown unless ${n} says yes.`,
  },
};

// Fixed confetti spots, so render stays pure.
const CONFETTI = Array.from({ length: 14 }, (_, i) => ({
  x: ((i * 53) % 100) / 100,
  y: ((i * 37) % 60) / 100,
  size: 6 + ((i * 7) % 6),
  round: i % 3 !== 0,
  color: ['#FFB443', '#F2454B', '#7B5BEF', '#3CCFB0', '#FF7A59'][i % 5],
  delay: i * 40,
}));

/** Choose who gets a pass or a Spotlight: pick a friend, watch the ticket fill in, send it. */
export default function PickMember() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { action: raw } = useLocalSearchParams<{ action?: string }>();
  const action: Action = raw === 'spotlight' ? 'spotlight' : 'pass';
  const t = THEME[action];
  const { data, error, setError, refreshing, refresh, reload } = useLoad(() => api<{ circle: MyCircleView | null }>(minePath()).then((r) => r.circle));
  const [chosen, setChosen] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<OwnerMemberView>();

  // The ticket floats gently, pops when someone is picked, and flies off when sent.
  const float = useSharedValue(0);
  const pop = useSharedValue(1);
  const fly = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    float.set(withRepeat(withSequence(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.sin) })), -1));
  }, [float, reduce]);
  const ticketStyle = useAnimatedStyle(() => ({
    opacity: 1 - fly.get(),
    transform: [
      { translateY: float.get() * -6 - fly.get() * 520 },
      { rotate: `${-2 + float.get() * 2 - fly.get() * 14}deg` },
      { scale: pop.get() * (1 - fly.get() * 0.3) },
    ],
  }));

  if (data === undefined) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;

  const members = data?.members ?? [];
  const why = (m: OwnerMemberView): string | null => {
    if (!m.ready) return 'Profile not finished';
    if (action === 'pass') return m.pass ? `Has one · ${daysLeft(m.pass.expiresAt)}` : null;
    if (m.spotlight) return m.spotlight.status === 'SENT' ? 'In the Spotlight' : 'Waiting for their yes';
    if (m.spotlightAvailableAt) return `In ${daysLeft(m.spotlightAvailableAt).replace(' left', '')}`;
    return null;
  };
  // One member in the Spotlight at a time.
  const current = action === 'spotlight' ? members.find((m) => m.spotlight) : undefined;
  const weekly = action === 'spotlight' && (!!current || !!data?.nextSpotlightAt);
  const sorted = [...members].sort((a, b) => Number(!!why(a)) - Number(!!why(b)));
  const pick = members.find((m) => m.memberId === chosen);

  function choose(m: OwnerMemberView) {
    haptic.tap();
    setChosen((cur) => (cur === m.memberId ? undefined : m.memberId));
    if (!reduce) pop.set(withSequence(withTiming(1.06, { duration: 120 }), withSpring(1, { damping: 9 })));
  }

  async function submit() {
    if (!pick) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(action === 'pass' ? '/circles/mine/passes' : '/circles/mine/spotlights', { method: 'POST', body: { memberId: pick.memberId } });
      haptic.success();
      const finish = () => setDone(pick);
      if (reduce) finish();
      else fly.set(withDelay(80, withTiming(1, { duration: 520, easing: Easing.in(Easing.cubic) }, (ok) => ok && scheduleOnRN(finish))));
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  if (done) return <Delivered action={action} who={done} />;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: t.title }} />
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}>
        <Text variant="subheadline" color="secondaryLabel" align="center" style={{ marginHorizontal: space.xxl, marginTop: space.md }}>
          {t.lead}
        </Text>

        <Animated.View style={[{ marginHorizontal: space.xl, marginTop: space.xl, marginBottom: space.lg }, ticketStyle]}>
          <Ticket action={action} who={pick} />
        </Animated.View>

        {error ? <Banner message={error} /> : null}
        {current ? (
          <NowInSpotlight
            m={current}
            ends={data?.nextSpotlightAt ?? null}
            onWithdraw={() =>
              confirm(
                `Withdraw ${current.name.split(' ')[0]}’s Spotlight?`,
                current.spotlight!.status === 'SENT' ? 'Members who haven’t answered stop seeing their card. Any match already made stays.' : 'The offer is taken back.',
                'Withdraw',
                () =>
                  void api(`/circles/mine/spotlights/${current.spotlight!.id}`, { method: 'DELETE' })
                    .then(() => reload())
                    .catch((e: unknown) => setError(errorMessage(e))),
              )
            }
          />
        ) : weekly ? (
          <Banner message={`Your next Spotlight is in ${daysLeft(data!.nextSpotlightAt!).replace(' left', '')}.`} />
        ) : null}

        {!data || !members.length ? (
          <EmptyState
            icon="people"
            title={!data ? 'Start your circle first' : 'No one in your circle yet'}
            message="Bring in a single friend, then come back here."
            action={<Button size="medium" title={!data ? 'Start a Circle' : 'Add Friends'} onPress={() => router.push(!data ? '/circle/mine' : '/circle/bring')} />}
          />
        ) : (
          <>
            <Text variant="title3" weight="800" style={{ marginHorizontal: space.xl, marginBottom: space.md, fontFamily: rounded }}>
              Who&apos;s it for?
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.md, rowGap: space.lg }}>
              {sorted.map((m, i) => (
                <Face key={m.memberId} m={m} index={i} on={chosen === m.memberId} note={why(m)} disabled={!!why(m) || weekly} colors={t.colors} onPress={() => choose(m)} />
              ))}
            </View>
          </>
        )}
      </RefreshScroll>

      {data && members.length ? (
        <Glass style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: insets.bottom + space.md, borderRadius: radius.capsule, padding: 6 }}>
          <Pressable
            onPress={() => {
              haptic.impact();
              void submit();
            }}
            disabled={!pick || weekly || busy}
            accessibilityRole="button"
            accessibilityLabel={pick ? `${t.button} to ${pick.name}` : t.button}
            style={({ pressed }) => ({ borderRadius: 26, opacity: !pick || weekly ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}
          >
            <LinearGradient colors={t.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Icon name={action === 'pass' ? 'send' : 'sparkles'} size={15} color="#FFFFFF" />
              <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
                {busy ? 'Sending…' : pick ? `${t.button} · ${pick.name}` : 'Choose a friend'}
              </Text>
            </LinearGradient>
          </Pressable>
        </Glass>
      ) : null}
    </View>
  );
}

/** Who's in the Spotlight now. Only one member at a time; withdraw to choose someone else. */
function NowInSpotlight({ m, ends, onWithdraw }: { m: OwnerMemberView; ends: string | null; onWithdraw: () => void }) {
  const c = useColors();
  const sent = m.spotlight?.status === 'SENT';
  return (
    <View style={{ marginHorizontal: space.lg, marginBottom: space.lg, padding: space.md, gap: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <PersonPhoto userId={m.userId} style={{ width: 44, height: 44, borderRadius: 22 }} />
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="700" numberOfLines={1}>
            {sent ? `${m.name} is in the Spotlight` : `Waiting for ${m.name.split(' ')[0]}’s yes`}
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {`One friend at a time${ends ? ` · free ${daysLeft(ends).replace(' left', '')} from now` : ''}`}
          </Text>
        </View>
      </View>
      <Pressable onPress={onWithdraw} accessibilityRole="button" style={({ pressed }) => ({ height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}>
        <Text variant="subheadline" weight="700" style={{ color: c.red }}>
          Withdraw to choose someone else
        </Text>
      </Pressable>
    </View>
  );
}

/** The pass itself: a ticket with notches and a perforation, filled in with the friend you pick. */
function Ticket({ action, who }: { action: Action; who: OwnerMemberView | undefined }) {
  const c = useColors();
  const t = THEME[action];
  const reduce = useReducedMotion();
  return (
    <View style={{ height: 200, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', shadowColor: t.colors[2], shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 12 }, elevation: 8 }}>
      <LinearGradient colors={t.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {action === 'spotlight' ? (
        <LinearGradient colors={['rgba(255,255,255,0.45)', 'rgba(255,255,255,0)']} start={{ x: 0.75, y: 0 }} end={{ x: 0.5, y: 1 }} style={{ position: 'absolute', right: 0, top: 0, width: '70%', height: '100%' }} />
      ) : (
        <View style={{ position: 'absolute', right: -60, top: -70, width: 220, height: 220, borderRadius: 110, borderWidth: 26, borderColor: 'rgba(255,255,255,0.13)' }} />
      )}
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {/* Main part */}
        <View style={{ flex: 1, padding: space.lg, justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name={t.icon} size={13} color="rgba(255,255,255,0.95)" />
            <Text variant="caption1" weight="800" style={{ color: 'rgba(255,255,255,0.95)', letterSpacing: 1.6 }}>
              {t.kicker}
            </Text>
          </View>
          {who ? (
            <Animated.View key={who.memberId} entering={reduce ? undefined : FadeInUp.duration(200)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <View style={{ borderRadius: 30, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' }}>
                <PersonPhoto userId={who.userId} style={{ width: 54, height: 54, borderRadius: 27 }} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="caption1" weight="700" style={{ color: 'rgba(255,255,255,0.8)' }}>
                  {action === 'pass' ? 'Admit one' : 'Featuring'}
                </Text>
                <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 26, lineHeight: 30, fontFamily: rounded }}>
                  {who.name}
                </Text>
              </View>
            </Animated.View>
          ) : (
            <View style={{ gap: 4 }}>
              <View style={{ width: 150, height: 14, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.28)' }} />
              <Text weight="800" style={{ color: '#FFFFFF', fontSize: 24, fontFamily: rounded }}>
                Choose a friend
              </Text>
            </View>
          )}
          <Text variant="caption1" weight="700" style={{ color: 'rgba(255,255,255,0.85)' }}>
            {action === 'pass' ? 'Valid 7 days · your circle only' : 'Up to 10 people · only with their yes'}
          </Text>
        </View>
        {/* Perforation */}
        <View style={{ width: 2, marginVertical: 18, borderLeftWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.5)' }} />
        {/* Stub */}
        <View style={{ width: 86, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <Text weight="800" style={{ color: '#FFFFFF', fontSize: 40, lineHeight: 44, fontFamily: rounded }}>
            {action === 'pass' ? '7' : '10'}
          </Text>
          <Text variant="caption2" weight="800" style={{ color: 'rgba(255,255,255,0.85)', letterSpacing: 1 }}>
            {action === 'pass' ? 'DAYS' : 'PEOPLE'}
          </Text>
        </View>
      </View>
      {/* Notches */}
      <View style={{ position: 'absolute', right: 86 - 13, top: -14, width: 28, height: 28, borderRadius: 14, backgroundColor: c.background }} />
      <View style={{ position: 'absolute', right: 86 - 13, bottom: -14, width: 28, height: 28, borderRadius: 14, backgroundColor: c.background }} />
    </View>
  );
}

function Face({ m, index, on, note, disabled, colors, onPress }: { m: OwnerMemberView; index: number; on: boolean; note: string | null; disabled: boolean; colors: [string, string, string]; onPress: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const { width } = useScreen();
  const w = (width - space.md * 2) / 4;
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.delay(Math.min(index, 12) * 35).duration(320)} style={{ width: w, alignItems: 'center' }}>
      <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled }} accessibilityLabel={`${m.name}${note ? `, ${note}` : ''}`} style={({ pressed }) => ({ alignItems: 'center', gap: 6, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.93 : 1 }] })}>
        <View style={{ width: 70, height: 70, borderRadius: 35, padding: 3, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          {on ? <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
          <View style={{ borderRadius: 32, borderWidth: on ? 2.5 : 0, borderColor: c.background }}>
            <PersonPhoto userId={m.userId} style={{ width: on ? 59 : 64, height: on ? 59 : 64, borderRadius: 32 }} />
          </View>
        </View>
        {on ? (
          <Animated.View entering={reduce ? undefined : FadeIn.duration(180)} style={{ position: 'absolute', top: 46, right: 2, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors[2], borderWidth: 2.5, borderColor: c.background }}>
            <Icon name="check" size={10} color="#FFFFFF" />
          </Animated.View>
        ) : null}
        <Text variant="footnote" weight={on ? '800' : '600'} numberOfLines={1} style={{ maxWidth: w - 8 }}>
          {m.name}
        </Text>
        {note ? (
          <Text variant="caption2" color="tertiaryLabel" numberOfLines={1} style={{ marginTop: -4, maxWidth: w - 8 }}>
            {note}
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/** After sending: the ticket lands in their hands, with a little confetti. */
function Delivered({ action, who }: { action: Action; who: OwnerMemberView }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const t = THEME[action];
  return (
    <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.md }}>
      <Stack.Screen options={{ title: t.title }} />
      {!reduce
        ? CONFETTI.map((p, i) => (
            <Animated.View
              key={i}
              entering={FadeInDown.delay(p.delay).duration(200)}
              style={{ position: 'absolute', left: `${8 + p.x * 84}%`, top: `${12 + p.y * 30}%`, width: p.size, height: p.round ? p.size : p.size * 2, borderRadius: p.round ? p.size / 2 : 2, backgroundColor: p.color, transform: [{ rotate: `${i * 29}deg` }] }}
            />
          ))
        : null}
      <Animated.View entering={reduce ? undefined : FadeIn.duration(180)} style={{ alignItems: 'center' }}>
        <View style={{ width: 120, height: 120, borderRadius: 60, overflow: 'hidden', borderWidth: 4, borderColor: t.colors[1] }}>
          <PersonPhoto userId={who.userId} style={{ width: '100%', height: '100%' }} />
        </View>
        <View style={{ position: 'absolute', bottom: -10, height: 34, paddingHorizontal: 14, borderRadius: 17, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <LinearGradient colors={t.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Icon name={t.icon} size={13} color="#FFFFFF" />
          <Text variant="footnote" weight="800" style={{ color: '#FFFFFF' }}>
            {action === 'pass' ? '7 days' : 'Spotlight'}
          </Text>
        </View>
      </Animated.View>
      <Animated.View entering={reduce ? undefined : FadeIn.delay(250)} style={{ alignItems: 'center', gap: 6, marginTop: space.lg }}>
        <Text weight="800" align="center" style={{ fontSize: 28, fontFamily: rounded }}>
          {t.doneTitle}
        </Text>
        <Text variant="body" color="secondaryLabel" align="center">
          {t.done(who.name)}
        </Text>
      </Animated.View>
      <Pressable
        onPress={() => {
          haptic.tap();
          router.back();
        }}
        accessibilityRole="button"
        style={({ pressed }) => ({ alignSelf: 'stretch', marginTop: space.xl, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.fillStrong : c.fill })}
      >
        <Text variant="headline" weight="800">
          Done
        </Text>
      </Pressable>
    </View>
  );
}
