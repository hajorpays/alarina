import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { Extrapolation, FadeIn, FadeInRight, interpolate, scrollTo, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { runOnJS, runOnUI } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CIRCLE_GOAL, type MembershipView, type MyCircleView, type MyRecommenderStatus, type OwnedCircleSummary, type ParticipantView } from '@alarina/shared';
import { minePath } from '@/features/active-circle';
import { shareCircleOnWhatsApp } from '@/features/circle-link';
import { confirmBeOpen } from '@/features/open-switch';
import { api, errorMessage } from '@/lib/api';
import { useLaunch } from '@/lib/launch';
import { useScreen } from '@/lib/screen';
import { useLoad } from '@/lib/use-load';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto, TabHeader } from '@/ui/kit';
import { DUR, EASE_IN, EASE_MORPH, stagger } from '@/ui/motion';
import { haptic, Text } from '@/ui/primitives';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { toast } from '@/ui/toast-store';
import { Toggle } from '@/ui/toggle';

/**
 * Founding Circles (ADR 0083): while the team has it on, circles come first and the open pool
 * waits. Five photo cards to swipe, each a question that brings a real friend to mind; as friends
 * join, their own photo takes the card. (Model photos ask the questions, never stand in for members.)
 */
const ASKS = [
  { photo: require('../../assets/images/people/m-tunde.jpg'), ask: 'Who makes everyone laugh?' },
  { photo: require('../../assets/images/people/w-tolu.jpg'), ask: 'Who gives the best advice?' },
  { photo: require('../../assets/images/people/m-femi.jpg'), ask: 'Who never misses a wedding?' },
  { photo: require('../../assets/images/people/w-adaeze.jpg'), ask: 'Who’s done with dating apps?' },
  { photo: require('../../assets/images/people/w-ifeoma.jpg'), ask: 'Who would you trust with anything?' },
] as const;

const GAP = 2;

const go = (to: Parameters<typeof router.push>[0]) => {
  haptic.tap();
  router.push(to);
};
const startCircle = (another = false) => go(another ? { pathname: '/circle/mine', params: { new: '1' } } : '/circle/mine');
const addTo = (circleId?: string) => go(circleId ? { pathname: '/circle/bring', params: { circleId } } : '/circle/bring');

/** "3 in, 2 to go" */
export const goalTitle = (n: number) => (n >= CIRCLE_GOAL ? (n === CIRCLE_GOAL ? 'Your five are in' : `${n} singles in`) : `${n} in, ${CIRCLE_GOAL - n} to go`);

/* ───────────────────────── Progress ───────────────────────── */

/** Five bars, like stories: filled for each friend who's in, tall for the card you're on. */
export function GoalBars({ count, at, onPick, onPhoto }: { count: number; at?: number; onPick?: (i: number) => void; onPhoto?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 20 }} accessible={!onPick} accessibilityLabel={goalTitle(count)}>
      {Array.from({ length: CIRCLE_GOAL }, (_, i) => (
        <Bar key={i} i={i} on={i < count} here={i === at} onPhoto={onPhoto} onPress={onPick ? () => onPick(i) : undefined} />
      ))}
    </View>
  );
}

function Bar({ i, on, here, onPhoto, onPress }: { i: number; on: boolean; here: boolean; onPhoto?: boolean; onPress?: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const fill = useSharedValue(0);
  const tall = useSharedValue(here ? 1 : 0);
  useEffect(() => {
    fill.set(reduce ? (on ? 1 : 0) : withDelay(DUR.base + stagger(i) * 2, withTiming(on ? 1 : 0, { duration: DUR.slow, easing: EASE_MORPH })));
  }, [on, i, reduce, fill]);
  useEffect(() => {
    tall.set(withTiming(here ? 1 : 0, { duration: DUR.fast, easing: EASE_IN }));
  }, [here, tall]);
  const track = useAnimatedStyle(() => ({ height: 4 + tall.get() * 3 }));
  const ink = useAnimatedStyle(() => ({ width: `${fill.get() * 100}%` }));
  return (
    <Pressable onPress={onPress} disabled={!onPress} hitSlop={10} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={onPress ? `Friend ${i + 1}${on ? ', in' : ''}` : undefined} style={{ flex: 1, height: 20, justifyContent: 'center' }}>
      <Animated.View style={[{ borderRadius: 4, overflow: 'hidden', backgroundColor: onPhoto ? 'rgba(255,255,255,0.35)' : c.fillStrong }, track]}>
        <Animated.View style={[{ height: '100%', borderRadius: 4, backgroundColor: onPhoto ? '#FFFFFF' : c.tint }, ink]} />
      </Animated.View>
    </Pressable>
  );
}

/* ───────────────────────── The cards ───────────────────────── */

interface Friend {
  userId: string;
  name: string | null;
  photoCount: number;
}

function Cards({ friends, count, onEmpty, height, width }: { friends: Friend[]; count: number; onEmpty: () => void; height: number; width: number }) {
  const { width: screen } = useScreen();
  const reduce = useReducedMotion();
  const list = useAnimatedRef<Animated.ScrollView>();
  const x = useSharedValue(0);
  const [at, setAt] = useState(0);
  const step = width + GAP;
  const side = (screen - width) / 2;
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const before = Math.round(x.get() / step);
      x.set(e.contentOffset.x);
      const now = Math.round(e.contentOffset.x / step);
      if (now !== before) runOnJS(setAt)(Math.min(CIRCLE_GOAL - 1, Math.max(0, now)));
    },
  });
  const jump = (i: number, animated = true) => runOnUI(() => scrollTo(list, i * step, 0, animated))();
  // Lands on the next empty place, once: the faces already in slide past on the way.
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || !count) return;
    landed.current = true;
    const t = setTimeout(() => jump(Math.min(count, CIRCLE_GOAL - 1), !reduce), 550);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the count is known
  }, [count]);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ paddingHorizontal: space.xl }}>
        <GoalBars
          count={Math.min(count, CIRCLE_GOAL)}
          at={at}
          onPick={(i) => {
            haptic.tap();
            jump(i);
          }}
        />
      </View>
      <Animated.ScrollView
        ref={list}
        horizontal
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={step}
        contentContainerStyle={{ gap: GAP, paddingHorizontal: side }}
        style={[{ flexGrow: 0 }, Platform.OS === 'web' ? ({ scrollSnapType: 'x mandatory' } as unknown as ViewStyle) : null]}
      >
        {ASKS.map((a, i) => (
          <AskCard key={i} i={i} x={x} step={step} width={width} height={height} ask={a} taken={i < count} friend={friends[i]} onPress={onEmpty} />
        ))}
      </Animated.ScrollView>
    </View>
  );
}

function AskCard({ i, x, step, width, height, ask, taken, friend, onPress }: { i: number; x: SharedValue<number>; step: number; width: number; height: number; ask: (typeof ASKS)[number]; taken: boolean; friend?: Friend; onPress: () => void }) {
  const reduce = useReducedMotion();
  // The card you're on is full size and upright; its neighbours sit back and lean away.
  const card = useAnimatedStyle(() => {
    const d = reduce ? 0 : x.get() / step - i;
    return { transform: [{ scale: interpolate(Math.abs(d), [0, 1], [1, 0.92], Extrapolation.CLAMP) }, { rotate: `${interpolate(d, [-1, 0, 1], [2.5, 0, -2.5], Extrapolation.CLAMP)}deg` }] };
  });
  // The photo moves slower than its frame.
  const photo = useAnimatedStyle(() => ({ transform: [{ translateX: reduce ? 0 : interpolate(x.get() / step - i, [-1, 0, 1], [-26, 0, 26], Extrapolation.CLAMP) }] }));
  const words = useAnimatedStyle(() => {
    const d = reduce ? 0 : Math.abs(x.get() / step - i);
    return { opacity: interpolate(d, [0, 0.7], [1, 0], Extrapolation.CLAMP), transform: [{ translateY: interpolate(d, [0, 1], [0, 18], Extrapolation.CLAMP) }] };
  });
  const title = taken ? (friend?.name?.split(' ')[0] ?? 'A friend') : ask.ask;
  return (
    <Animated.View entering={reduce ? undefined : FadeInRight.delay(stagger(i)).duration(DUR.morph).easing(EASE_MORPH)} style={Platform.OS === 'web' ? ({ scrollSnapAlign: 'center' } as unknown as ViewStyle) : undefined}>
      <Animated.View style={card}>
        <Pressable
          onPress={onPress}
          disabled={taken}
          accessibilityRole={taken ? undefined : 'button'}
          accessibilityLabel={taken ? `${title} is in` : `${title} Invite them`}
          style={({ pressed }) => ({ width, height, borderRadius: 34, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#1C1C1E', transform: [{ scale: pressed ? 0.98 : 1 }] })}
        >
          <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: -28, right: -28 }, photo]}>
            {taken && friend && friend.photoCount > 0 ? <PersonPhoto userId={friend.userId} style={StyleSheet.absoluteFill} /> : <PersonPhoto local={ask.photo} style={StyleSheet.absoluteFill} />}
          </Animated.View>
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.82)']} locations={[0.42, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
          <Animated.View style={[{ position: 'absolute', left: 22, right: 22, bottom: 22, flexDirection: 'row', alignItems: 'flex-end', gap: space.md }, words]}>
            <Text weight="800" style={{ flex: 1, color: '#FFFFFF', fontFamily: rounded, fontSize: height < 340 ? 27 : 34, lineHeight: height < 340 ? 31 : 38, letterSpacing: -0.9 }}>
              {title}
            </Text>
            {taken ? (
              <Icon name="checkCircle" size={30} color="#FFFFFF" />
            ) : (
              <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
                <Icon name="plus" size={21} color="#111114" />
              </View>
            )}
          </Animated.View>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

/* ───────────────────────── The hero ───────────────────────── */

interface Mine {
  owned: OwnedCircleSummary[];
  circle: MyCircleView | null;
  joined: MembershipView[];
  pending: boolean;
}

/** Your circle that's closest to the goal without being there, else your first. */
export function pickCircle(owned: OwnedCircleSummary[]): OwnedCircleSummary | null {
  return [...owned].filter((o) => o.members < CIRCLE_GOAL).sort((a, b) => b.members - a.members)[0] ?? owned[0] ?? null;
}

async function loadMine(): Promise<Mine> {
  const [owned, joined, me] = await Promise.all([
    api<OwnedCircleSummary[]>('/circles/owned'),
    api<MembershipView[]>('/circles/memberships'),
    api<MyRecommenderStatus>('/recommenders/me').catch(() => null),
  ]);
  const pick = pickCircle(owned);
  const circle = pick ? (await api<{ circle: MyCircleView | null }>(minePath('', pick.id))).circle : null;
  return { owned, circle, joined: joined.filter((m) => m.status === 'ACTIVE'), pending: me?.status === 'PENDING' };
}

/** The whole top of Discover: its title, the cards, and one thing to do next. */
export function FoundingHero({ helper, met }: { helper?: boolean; met?: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useScreen();
  const { peopleIn } = useLaunch();
  const { data } = useLoad(loadMine);
  const [busy, setBusy] = useState(false);
  const pick = data ? pickCircle(data.owned) : null;
  const count = pick?.members ?? 0;
  const joined = helper ? undefined : data?.joined[0];
  // Everything but the card: title, bars, the button, the switch under it and the tab bar.
  const cardH = Math.min(500, Math.max(286, height - insets.top - insets.bottom - 348));
  const cardW = Math.min(width - 84, Math.round(cardH * 0.86));

  const title = pick ? goalTitle(count) : helper ? 'Who’s single?' : 'Opening soon';
  const subtitle = data?.pending
    ? 'Invites go out once we approve you.'
    : pick
      ? pick.name
      : helper
        ? 'Five friends you’d vouch for.'
        : met
          ? 'You’ve met everyone so far. Who’s next?'
          : 'Your friends get in first. Who comes to mind?';

  const share = () => {
    if (!pick || busy) return;
    haptic.tap();
    setBusy(true);
    void shareCircleOnWhatsApp(pick.id).finally(() => setBusy(false));
  };
  const main = pick
    ? { label: busy ? 'Opening WhatsApp…' : 'Invite on WhatsApp', onPress: share }
    : joined
      ? { label: 'Bring a friend in', onPress: () => addTo(joined.circleId) }
      : { label: helper ? 'Start their circle' : 'Start my circle', onPress: () => startCircle() };
  const second: { icon: IconName; label: string; onPress: () => void } = pick
    ? count >= CIRCLE_GOAL
      ? { icon: 'plus', label: 'Start another circle', onPress: () => startCircle(true) }
      : { icon: 'personAdd', label: 'Add a friend from your list', onPress: () => addTo() }
    : { icon: 'share', label: 'Send a friend your link', onPress: () => go({ pathname: '/invite', params: { moment: 'founding' } }) };

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ marginBottom: -space.md }}>
        <TabHeader
          title={title}
          subtitle={subtitle}
          trailing={
            peopleIn ? (
              <Animated.View entering={FadeIn.duration(DUR.slow)} style={{ alignItems: 'flex-end' }} accessible accessibilityLabel={`${peopleIn}+ people are already in`}>
                <Text weight="800" style={{ fontFamily: rounded, fontSize: 22, lineHeight: 25, letterSpacing: -0.5, color: c.tint }}>{`${peopleIn}+`}</Text>
                <Text variant="caption1" weight="600" color="secondaryLabel">
                  already in
                </Text>
              </Animated.View>
            ) : null
          }
        />
      </View>
      <Cards friends={data?.circle?.members ?? []} count={count} width={cardW} height={cardH} onEmpty={pick ? share : main.onPress} />
      <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg }}>
        <Pressable
          onPress={main.onPress}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={main.label}
          accessibilityState={{ busy }}
          style={({ pressed }) => ({ flex: 1, height: 58, borderRadius: 29, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: c.tint, opacity: busy ? 0.75 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}
        >
          <Text weight="800" style={{ color: '#FFFFFF', fontSize: 18, letterSpacing: -0.2 }}>
            {main.label}
          </Text>
          <Icon name="arrowRight" size={17} color="#FFFFFF" />
        </Pressable>
        <Pressable
          onPress={second.onPress}
          accessibilityRole="button"
          accessibilityLabel={second.label}
          style={({ pressed }) => ({ width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, transform: [{ scale: pressed ? 0.94 : 1 }] })}
        >
          <Icon name={second.icon} size={21} color={c.label} />
        </Pressable>
      </View>
    </View>
  );
}

/* ───────────────────────── Discover, for singles ───────────────────────── */

/** Discover while circles come first: your five, then one switch for opening day. */
export function OpeningSoon({ me, met, onChanged, onRefresh, refreshing }: { me: ParticipantView; met: boolean; onChanged: () => void; onRefresh: () => void; refreshing: boolean }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const { pool } = me;
  const on = pool.status === 'OPTED_IN';
  const locked = pool.status === 'OPTED_OUT' && !me.canBeOpen;
  const send = async (action: 'OPT_IN' | 'RESUME' | 'OPT_OUT') => {
    setBusy(true);
    try {
      await api('/matching/preferences', { method: 'POST', body: { action } });
      haptic.success();
      onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const flip = () => {
    haptic.tap();
    if (locked) return router.push('/vouch');
    if (on) return void send('OPT_OUT');
    if (pool.status === 'PAUSED') return void send('RESUME');
    confirmBeOpen(() => void send('OPT_IN'));
  };
  return (
    <RefreshScroll onRefresh={onRefresh} refreshing={refreshing} contentContainerStyle={{ paddingBottom: 130, gap: space.md }} style={{ flex: 1 }}>
      <FoundingHero met={met} />
      <Pressable onPress={flip} disabled={busy} accessibilityRole="switch" accessibilityState={{ checked: on, busy }} accessibilityLabel={locked ? 'Be seen on opening day. Needs a friend’s vouch' : 'Be seen on opening day'} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xl, minHeight: 52, opacity: pressed ? 0.6 : 1 })}>
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="700">
            Be seen on opening day
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {locked ? 'Needs one friend’s vouch' : on ? 'You’re in. Only singles who fit see you.' : 'Only by singles who fit'}
          </Text>
        </View>
        {locked ? <Icon name="arrowRight" size={17} color={c.label} /> : <Toggle value={on} disabled={busy} onValueChange={flip} trackColor={{ true: c.tint }} accessibilityLabel="Be seen on opening day" />}
      </Pressable>
    </RefreshScroll>
  );
}
