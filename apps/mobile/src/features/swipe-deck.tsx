import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useImperativeHandle, useState, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  FadeIn,
  FadeOut,
  useReducedMotion,
  withDelay,
  withSequence,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type EntryAnimationsValues,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import type { PersonCard } from '@alarina/shared';
import { nameAge } from '@/lib/people';
import { radius, space } from '@/theme/tokens';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { DUR, exitMs } from '@/ui/motion';

/** right = Interested, left = Not now, up = Maybe later. */
export type SwipeDir = 'right' | 'left' | 'up';
export type SwipeHandle = { swipe: (dir: SwipeDir) => void };

const GREEN = '#2FD67B';
const SLATE = '#F2F2F7';
const AMBER = '#8E8E93';

/** The next card settles into place from just behind. */
function settle(values: EntryAnimationsValues) {
  'worklet';
  void values;
  return {
    initialValues: { opacity: 0.85, transform: [{ scale: 0.95 }, { translateY: 14 }] },
    animations: {
      opacity: withTiming(1, { duration: 200 }),
      transform: [{ scale: withTiming(1, { duration: 240 }) }, { translateY: withTiming(0, { duration: 240 }) }],
    },
  };
}

/**
 * One person to swipe on. Drag right for Interested, left for Not now, up for Maybe later; a
 * stamp says which while you drag. Buttons call `swipe` for the same animation.
 */
export function SwipeCard({
  ref,
  card,
  width,
  height,
  full,
  canLike,
  onSwiped,
  onBlocked,
  extra,
  hint,
  onHintDone,
  onOpen,
  bottomInset = 0,
}: {
  ref?: Ref<SwipeHandle>;
  card: PersonCard;
  width: number;
  height: number;
  /** Full screen: the photos only. */
  full?: boolean;
  /** False when today's Interested are used up: a right swipe springs back. */
  canLike: boolean;
  onSwiped: (dir: SwipeDir) => void;
  onBlocked: () => void;
  /** Pills on the photo (circle, intention); not shown full screen. */
  extra?: ReactNode;
  /** First time: drift right, left and up once so the stamps explain the swipe. */
  hint?: boolean;
  onHintDone?: () => void;
  /** Tap the photo: the full profile. */
  onOpen?: () => void;
  /** Room at the bottom for buttons that overlap the card. */
  bottomInset?: number;
}) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const done = useSharedValue(false);
  const armed = useSharedValue(0);
  /** This press has moved like a swipe. A browser still sends a click when it ends; ignore it. */
  const dragged = useSharedValue(false);
  const likeOk = useSharedValue(canLike);
  useEffect(() => {
    likeOk.set(canLike);
  }, [canLike, likeOk]);

  const reduceMotion = useReducedMotion();
  const [tipDone, setTipDone] = useState(false);
  const tip = !!hint && !tipDone;
  const hinting = useSharedValue(false);
  const finishHint = () => {
    setTipDone(true);
    onHintDone?.();
  };
  useEffect(() => {
    if (!hint) return;
    const finish = finishHint;
    if (reduceMotion) {
      const t = setTimeout(finish, 3500);
      return () => clearTimeout(t);
    }
    hinting.set(true);
    const ease = { duration: 420, easing: Easing.inOut(Easing.cubic) };
    const home = { duration: 340, easing: Easing.out(Easing.cubic) };
    x.set(
      withDelay(
        700,
        withSequence(
          withTiming(width * 0.24, ease),
          withDelay(350, withTiming(0, home)),
          withDelay(200, withTiming(-width * 0.24, ease)),
          withDelay(350, withTiming(0, home)),
        ),
      ),
    );
    y.set(
      withDelay(
        700 + 420 + 350 + 340 + 200 + 420 + 350 + 340 + 200,
        withSequence(
          withTiming(-height * 0.17, ease),
          withDelay(
            350,
            withTiming(0, home, (finished) => {
              hinting.set(false);
              if (finished) scheduleOnRN(finish);
            }),
          ),
        ),
      ),
    );
    return () => {
      cancelAnimation(x);
      cancelAnimation(y);
    };
    // Plays once, when we learn this is the first time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hint]);

  const fly = (dir: SwipeDir) => {
    'worklet';
    if (done.get()) return;
    done.set(true);
    const tx = dir === 'right' ? width * 1.5 : dir === 'left' ? -width * 1.5 : x.get() * 0.5;
    const ty = dir === 'up' ? -height * 1.3 : y.get() + 60;
    x.set(withTiming(tx, { duration: 300 }));
    y.set(
      withTiming(ty, { duration: 300 }, (finished) => {
        if (finished) scheduleOnRN(onSwiped, dir);
      }),
    );
  };
  const back = () => {
    'worklet';
    x.set(withSpring(0, { damping: 16, stiffness: 180 }));
    y.set(withSpring(0, { damping: 16, stiffness: 180 }));
  };

  useImperativeHandle(ref, () => ({
    swipe: (dir: SwipeDir) => {
      if (dir === 'right' && !canLike) {
        onBlocked();
        return;
      }
      if (dir === 'up') haptic.impact();
      scheduleOnUI(fly, dir);
    },
  }));

  const pan = usePanGesture({
    onBegin: () => {
      'worklet';
      dragged.set(false);
      // Touching the card stops the demo.
      if (hinting.get()) {
        hinting.set(false);
        cancelAnimation(x);
        cancelAnimation(y);
        x.set(0);
        y.set(0);
        scheduleOnRN(finishHint);
      }
    },
    onUpdate: (e) => {
      'worklet';
      if (done.get()) return;
      if (Math.abs(e.translationX) > 8 || Math.abs(e.translationY) > 8) dragged.set(true);
      x.set(e.translationX);
      y.set(e.translationY);
      const zone = e.translationX > width * 0.25 ? 1 : e.translationX < -width * 0.25 ? -1 : e.translationY < -height * 0.16 ? 2 : 0;
      if (zone !== armed.get()) {
        armed.set(zone);
        if (zone !== 0) scheduleOnRN(haptic.tap);
      }
    },
    onDeactivate: (e) => {
      'worklet';
      armed.set(0);
      const right = e.translationX > width * 0.28 || (e.velocityX > 900 && e.translationX > 40);
      const left = e.translationX < -width * 0.28 || (e.velocityX < -900 && e.translationX < -40);
      const up = (e.translationY < -height * 0.18 || (e.velocityY < -1000 && e.translationY < -40)) && Math.abs(e.translationX) < width * 0.25;
      if (right) {
        if (likeOk.get()) {
          scheduleOnRN(haptic.success);
          fly('right');
        } else {
          back();
          scheduleOnRN(onBlocked);
        }
      } else if (left) fly('left');
      else if (up) fly('up');
      else back();
    },
  });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: y.get() },
      { rotate: `${interpolate(x.get(), [-width, 0, width], full ? [-8, 0, 8] : [-14, 0, 14])}deg` },
    ],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View entering={settle} style={[{ width, height }, cardStyle]}>
        {full ? (
          <View style={{ flex: 1, overflow: 'hidden', borderRadius: radius.hero, borderCurve: 'continuous', backgroundColor: '#000' }}>
            <PersonPhoto userId={card.userId} style={StyleSheet.absoluteFill} />
          </View>
        ) : (
          <CardPhotos card={card} height={height} bottomInset={bottomInset} onOpen={onOpen} dragged={dragged}>
            {extra}
          </CardPhotos>
        )}

        <Wash x={x} y={y} width={width} height={height} />
        <Stamp x={x} y={y} width={width} height={height} kind="right" />
        <Stamp x={x} y={y} width={width} height={height} kind="left" />
        <Stamp x={x} y={y} width={width} height={height} kind="up" />
        {tip ? (
          <Animated.View entering={FadeIn.delay(300).duration(300)} exiting={FadeOut.duration(exitMs(DUR.base))} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '42%', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.55)' }}>
              <Icon name="hand" size={15} color="#FFFFFF" />
              <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
                Swipe right ♥  ·  left ✕  ·  up for later
              </Text>
            </View>
          </Animated.View>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * The card's photos (the ones they chose for Discover, up to 3). Tap the right or left side to
 * glide to the next or previous one; the bars fill as you go. Tap the middle, or the arrow, for
 * the full profile.
 */
function CardPhotos({
  card,
  height,
  bottomInset,
  onOpen,
  dragged,
  children,
}: {
  card: PersonCard;
  height: number;
  bottomInset: number;
  onOpen?: () => void;
  dragged?: SharedValue<boolean>;
  children?: ReactNode;
}) {
  /** A tap, not the end of a swipe. */
  const tap = (fn?: () => void) => () => {
    if (!dragged?.get()) fn?.();
  };
  const photos = card.photos?.length ? card.photos : [0];
  const n = photos.length;
  const [index, setIndex] = useState(0);
  const cur = useSharedValue(0);
  const shake = useSharedValue(0);
  const go = (to: number) => {
    haptic.tap();
    if (to < 0 || to >= n) {
      shake.set(withSequence(withTiming(to < 0 ? 10 : -10, { duration: 90 }), withSpring(0, { damping: 8, stiffness: 300 })));
      return;
    }
    setIndex(to);
    cur.set(withTiming(to, { duration: 380, easing: Easing.out(Easing.cubic) }));
  };
  const nudge = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const label = `See ${card.firstName}'s profile`;
  return (
    <View style={{ height, borderRadius: radius.hero, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#111114' }}>
      <Animated.View style={[StyleSheet.absoluteFill, nudge]}>
        {photos.map((pos, i) => (
          <Layer key={pos} cur={cur} i={i}>
            <PersonPhoto userId={card.userId} position={pos} style={StyleSheet.absoluteFill} />
          </Layer>
        ))}
      </Animated.View>
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.28)', 'transparent']} locations={[0, 0.22]} style={StyleSheet.absoluteFill} />
      <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.62)']} locations={[0.5, 1]} style={StyleSheet.absoluteFill} />

      {/* Tap left / right for photos, the middle for the profile. */}
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', bottom: 130 + bottomInset }]}>
        {n > 1 ? <Pressable style={{ flex: 3 }} accessibilityLabel="Previous photo" onPress={tap(() => go(index - 1))} /> : null}
        <Pressable style={{ flex: 4 }} accessibilityRole="button" accessibilityLabel={label} onPress={tap(onOpen)} />
        {n > 1 ? <Pressable style={{ flex: 3 }} accessibilityLabel="Next photo" onPress={tap(() => go(index + 1))} /> : null}
      </View>

      {n > 1 ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: space.md, left: space.lg, right: space.lg, flexDirection: 'row', gap: 5 }}>
          {photos.map((pos, i) => (
            <Bar key={pos} cur={cur} i={i} />
          ))}
        </View>
      ) : null}

      {children}

      <Pressable onPress={tap(onOpen)} accessibilityRole="button" accessibilityLabel={label} style={{ position: 'absolute', left: space.md, right: space.md, bottom: space.md + bottomInset }}>
        <Glass onPhoto style={{ borderRadius: radius.lg + 4, padding: space.lg, paddingRight: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1, gap: 4 }}>
            {card.vouch ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#30D158' }} />
                <Text variant="footnote" weight="600" style={{ color: 'rgba(255,255,255,0.9)' }} numberOfLines={1}>
                  {card.vouch}
                </Text>
              </View>
            ) : null}
            <Text variant="title1" weight="800" style={{ color: '#FFFFFF' }} numberOfLines={1}>
              {nameAge(card)}
            </Text>
            {card.work ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="workLine" size={13} color="rgba(255,255,255,0.95)" />
                <Text variant="subheadline" weight="600" style={{ color: 'rgba(255,255,255,0.95)', flexShrink: 1 }} numberOfLines={1}>
                  {card.work}
                </Text>
              </View>
            ) : null}
            {card.location ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="location" size={13} color="rgba(255,255,255,0.85)" />
                <Text variant="subheadline" style={{ color: 'rgba(255,255,255,0.85)' }} numberOfLines={1}>
                  {card.location}
                </Text>
              </View>
            ) : null}
          </View>
          <Icon name="chevronDown" size={20} color="#FFFFFF" />
        </Glass>
      </Pressable>
    </View>
  );
}

/** One photo layer: fades and glides in from the side it comes from, with a touch of zoom. */
function Layer({ cur, i, children }: { cur: SharedValue<number>; i: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const d = i - cur.get();
    return {
      opacity: interpolate(Math.abs(d), [0, 1], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateX: interpolate(d, [-1, 0, 1], [-46, 0, 46], Extrapolation.CLAMP) }, { scale: interpolate(Math.abs(d), [0, 1], [1, 1.06], Extrapolation.CLAMP) }],
    };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

/** A progress bar that fills as you reach its photo. */
function Bar({ cur, i }: { cur: SharedValue<number>; i: number }) {
  const fill = useAnimatedStyle(() => ({ width: `${interpolate(cur.get(), [i - 1, i], [0, 100], Extrapolation.CLAMP)}%` }));
  return (
    <View style={{ flex: 1, height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.35)' }}>
      <Animated.View style={[{ height: 3, borderRadius: 2, backgroundColor: '#FFFFFF' }, fill]} />
    </View>
  );
}

/** A soft colour wash from the side you're dragging towards. */
function Wash({ x, y, width, height }: { x: SharedValue<number>; y: SharedValue<number>; width: number; height: number }) {
  const right = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [0, width * 0.4], [0, 0.55], Extrapolation.CLAMP) }));
  const left = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [-width * 0.4, 0], [0.6, 0], Extrapolation.CLAMP) }));
  const up = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [-height * 0.25, 0], [0.5, 0], Extrapolation.CLAMP) * interpolate(Math.abs(x.get()), [0, width * 0.2], [1, 0], Extrapolation.CLAMP) }));
  const round = { borderRadius: radius.hero, borderCurve: 'continuous' as const, overflow: 'hidden' as const };
  return (
    <View style={[StyleSheet.absoluteFill, round]} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, right]}>
        <LinearGradient colors={['rgba(47,214,123,0.75)', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 0.8, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, left]}>
        <LinearGradient colors={['transparent', 'rgba(20,20,26,0.85)']} start={{ x: 0.2, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, up]}>
        <LinearGradient colors={['transparent', 'rgba(255,180,67,0.7)']} start={{ x: 0.5, y: 0.3 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}

const STAMPS: Record<SwipeDir, { label: string; icon: IconName; color: string; rotate: string; place: object }> = {
  right: { label: 'Interested', icon: 'heart', color: GREEN, rotate: '-14deg', place: { top: 54, left: 22 } },
  left: { label: 'Not now', icon: 'close', color: SLATE, rotate: '14deg', place: { top: 54, right: 22 } },
  up: { label: 'Later', icon: 'clock', color: AMBER, rotate: '-6deg', place: { bottom: 190, alignSelf: 'center' } },
};

/** The stamp: fades in and settles from a little larger, like being pressed onto the photo. */
function Stamp({ x, y, width, height, kind }: { x: SharedValue<number>; y: SharedValue<number>; width: number; height: number; kind: SwipeDir }) {
  const s = STAMPS[kind];
  const style = useAnimatedStyle(() => {
    const o =
      kind === 'right'
        ? interpolate(x.get(), [width * 0.04, width * 0.22], [0, 1], Extrapolation.CLAMP)
        : kind === 'left'
          ? interpolate(x.get(), [-width * 0.22, -width * 0.04], [1, 0], Extrapolation.CLAMP)
          : interpolate(y.get(), [-height * 0.16, -height * 0.03], [1, 0], Extrapolation.CLAMP) * interpolate(Math.abs(x.get()), [0, width * 0.15], [1, 0], Extrapolation.CLAMP);
    return { opacity: o, transform: [{ rotate: s.rotate }, { scale: interpolate(o, [0, 1], [1.35, 1]) }] };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', ...s.place, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 4, borderColor: s.color, backgroundColor: 'rgba(0,0,0,0.18)' },
        style,
      ]}
    >
      <Icon name={s.icon} size={22} color={s.color} />
      <Text weight="800" style={{ color: s.color, fontSize: 28, lineHeight: 32, letterSpacing: 1.5, textTransform: 'uppercase' }}>
        {s.label}
      </Text>
    </Animated.View>
  );
}

/** The card waiting underneath, slightly smaller. */
export function NextCard({ card, width, height, full, bottomInset = 0 }: { card: PersonCard; width: number; height: number; full?: boolean; bottomInset?: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width, height, transform: [{ scale: 0.95 }, { translateY: 14 }], opacity: 0.85 }}>
      {full ? (
        <PersonPhoto userId={card.userId} style={{ width, height, borderRadius: radius.hero, borderCurve: 'continuous' }} />
      ) : (
        <CardPhotos card={card} height={height} bottomInset={bottomInset} />
      )}
    </View>
  );
}
