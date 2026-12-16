import { Children, useEffect, type ReactNode, type Ref } from 'react';
import { Platform, RefreshControl, type ScrollView, type ScrollViewProps, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { useColors } from '@/theme/use-theme';
import { haptic } from './primitives';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** How far you pull before a release reloads (close to iOS's own trigger point). */
const READY = 96;
const H = 64;
const SIZE = 34;
const R = 14;
const LEN = 2 * Math.PI * R;
const NONE = -1e9;

/**
 * A ScrollView with MyAlárinà's pull to reload: a coral ring fills as you pull, taps once when a
 * release will reload, then spins with a soft ripple until the data is back. iOS draws the ring;
 * Android keeps its native spinner in coral.
 */
export function RefreshScroll({
  onRefresh,
  refreshing = false,
  children,
  stickyHeaderIndices,
  ref,
  scrollY,
  ...rest
}: Omit<ScrollViewProps, 'refreshControl' | 'onScroll'> & {
  onRefresh?: () => void;
  refreshing?: boolean;
  children?: ReactNode;
  ref?: Ref<ScrollView>;
  /** Mirrors the scroll position, for parallax and headers that fade in. */
  scrollY?: SharedValue<number>;
}) {
  const c = useColors();
  const ios = Platform.OS === 'ios';
  const y = useSharedValue(0);
  const top = useSharedValue(NONE);

  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: (e) => {
      const v = e.contentOffset.y;
      top.set(top.get() === NONE ? v : Math.min(top.get(), v));
    },
    onScroll: (e) => {
      y.set(e.contentOffset.y);
      scrollY?.set(e.contentOffset.y);
    },
  });
  const pull = useDerivedValue(() => (top.get() === NONE ? 0 : Math.max(0, top.get() - y.get())));

  const custom = ios && !!onRefresh;
  return (
    <Animated.ScrollView
      ref={ref as never}
      onScroll={onScroll}
      scrollEventThrottle={16}
      stickyHeaderIndices={custom && stickyHeaderIndices ? stickyHeaderIndices.map((i) => i + 1) : stickyHeaderIndices}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              haptic.impact();
              onRefresh();
            }}
            tintColor={custom ? 'transparent' : c.tint}
            colors={[c.tint]}
            progressBackgroundColor={c.surface}
          />
        ) : undefined
      }
      {...rest}
    >
      {/* No empty placeholder: on the web an empty slot still counts toward stickyHeaderIndices. */}
      {custom ? [<PullIndicator key="pull" pull={pull} refreshing={refreshing} />, ...Children.toArray(children)] : Children.toArray(children)}
    </Animated.ScrollView>
  );
}

function PullIndicator({ pull, refreshing }: { pull: SharedValue<number>; refreshing: boolean }) {
  const c = useColors();
  const spin = useSharedValue(0);
  const ripple = useSharedValue(0);
  const busy = useSharedValue(0);

  useEffect(() => {
    if (refreshing) {
      busy.set(withTiming(1, { duration: 160 }));
      spin.set(0);
      spin.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1));
      ripple.set(0);
      ripple.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }), -1));
    } else {
      busy.set(withTiming(0, { duration: 220 }));
      cancelAnimation(spin);
      cancelAnimation(ripple);
      ripple.set(0);
    }
  }, [refreshing, busy, spin, ripple]);

  // One light tap when a release will reload.
  useAnimatedReaction(
    () => pull.get() >= READY,
    (now, before) => {
      if (now && before === false && busy.get() === 0) scheduleOnRN(haptic.tap);
    },
  );

  const wrap = useAnimatedStyle(() => {
    const p = Math.max(busy.get(), interpolate(pull.get(), [12, READY], [0, 1], Extrapolation.CLAMP));
    return {
      opacity: p,
      transform: [{ translateY: busy.get() ? 0 : interpolate(pull.get(), [0, READY], [12, 0], Extrapolation.CLAMP) }, { scale: interpolate(p, [0, 1], [0.6, 1]) }],
    };
  });
  const ring = useAnimatedStyle(() => ({ transform: [{ rotate: `${busy.get() ? spin.get() * 360 : pull.get() * 1.2 - 90}deg` }] }));
  const arc = useAnimatedProps(() => {
    const fill = busy.get() ? 0.28 : interpolate(pull.get(), [12, READY], [0, 1], Extrapolation.CLAMP);
    return { strokeDashoffset: LEN * (1 - fill) };
  });
  const dot = useAnimatedStyle(() => {
    const ready = pull.get() >= READY || busy.get() > 0;
    return { transform: [{ scale: withTiming(ready ? 1 : 0.55, { duration: 180 }) }] };
  });
  const wave = useAnimatedStyle(() => ({
    opacity: busy.get() * interpolate(ripple.get(), [0, 1], [0.45, 0]),
    transform: [{ scale: interpolate(ripple.get(), [0, 1], [0.8, 2.1]) }],
  }));

  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: -H, left: 0, right: 0, height: H, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }, wrap]}>
        <Animated.View style={[{ position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: c.tint }, wave]} />
        <Animated.View style={[{ position: 'absolute', width: SIZE, height: SIZE }, ring]}>
          <Svg width={SIZE} height={SIZE}>
            <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={c.tintedFill} strokeWidth={3} fill="none" />
            <AnimatedCircle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={c.tint} strokeWidth={3} strokeLinecap="round" fill="none" strokeDasharray={`${LEN} ${LEN}`} animatedProps={arc} />
          </Svg>
        </Animated.View>
        <Animated.View style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.tint }, dot]} />
      </Animated.View>
    </View>
  );
}
