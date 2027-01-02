import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming, ZoomIn, type SharedValue } from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COVER_IMAGES } from '@/features/circle-ui';
import { useScreen } from '@/lib/screen';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { DUR, EASE_IN, EASE_MORPH, exitMs, stagger } from '@/ui/motion';
import { ContinueButton } from '@/ui/onboard';
import { haptic, Text } from '@/ui/primitives';

/** What happens, one beat at a time. The last one stays. */
const BEATS = ['It starts\nwith you.', 'You bring\ntwo friends.', 'They say yes.\nMore join.', 'And two of\nthem click.'] as const;
const LAST = BEATS.length - 1;
const BEAT_MS = 2300;

/** Models, never members. The first two are the pair who meet. */
const FRIENDS = [
  require('../../assets/images/people/w-amara.jpg') as number,
  require('../../assets/images/people/m-chidi.jpg') as number,
  require('../../assets/images/people/w-bisi.jpg') as number,
  require('../../assets/images/people/m-femi.jpg') as number,
  require('../../assets/images/people/w-zainab.jpg') as number,
];
const YOU = 92;
const SEAT = 70;

/** Where someone is at a beat, in ring radii from the middle. `out`: not here yet. */
type Spot = { x: number; y: number; size: number; out?: boolean; sway?: boolean };
const on = (deg: number, size = SEAT): Spot => ({ x: Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180), size, sway: true });

function friendAt(i: number, beat: number): Spot {
  if (beat === 0 || (beat === 1 && i > 1)) return { ...on(-90 + i * 72), x: Math.cos(((-90 + i * 72) * Math.PI) / 180) * 2.4, y: Math.sin(((-90 + i * 72) * Math.PI) / 180) * 2.4, out: true };
  if (beat === 1) return on(i ? 0 : 180);
  // Five seats: the pair sit apart, with the others between them.
  if (beat === 2) return on([198, -18, -90, 54, 126][i]!);
  // The pair meet in the middle; everyone else makes room on the ring.
  return i < 2 ? { x: i ? 0.36 : -0.36, y: 0, size: 104 } : on([0, 0, -18, 90, 198][i]!, 58);
}
const youAt = (beat: number): Spot => (beat === LAST ? on(-90, 58) : { x: 0, y: 0, size: YOU });

/**
 * The way into starting a circle: a full-screen circle that plays how it goes, then rests. You in
 * the middle, two friends arrive, they say yes and more join, and two of them meet. Tap the right
 * or left side to move on or back. The button is there the whole time.
 */
export function CircleStory({ kicker, onStart }: { kicker: string; onStart: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width, height } = useScreen();
  const [beat, setBeat] = useState(reduce ? LAST : 0);
  const [area, setArea] = useState(0);
  const sway = useSharedValue(0);

  useEffect(() => {
    if (reduce || beat >= LAST) return;
    const t = setTimeout(() => setBeat((b) => Math.min(LAST, b + 1)), BEAT_MS);
    return () => clearTimeout(t);
  }, [beat, reduce]);
  useEffect(() => {
    if (!reduce) sway.set(withRepeat(withTiming(1, { duration: 5200, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [reduce, sway]);

  const r = Math.max(84, Math.min(width * 0.36, (area - SEAT - space.xl) / 2, 168));
  const go = (to: number) => {
    haptic.tap();
    setBeat(Math.max(0, Math.min(LAST, to)));
  };
  const big = height < 700 ? 40 : 52;

  return (
    <View style={{ flex: 1, backgroundColor: '#0E0E10' }}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <Image source={COVER_IMAGES['lagos-sunset']} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
      <LinearGradient colors={['rgba(14,14,16,0.72)', 'rgba(14,14,16,0.35)', 'rgba(14,14,16,0.86)', '#0E0E10']} locations={[0, 0.34, 0.68, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />

      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/circles'))} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => ({ width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Icon name="back" size={19} color="#FFFFFF" weight="bold" />
        </Pressable>
        <View style={{ flex: 1, flexDirection: 'row', gap: 5 }} accessible={false}>
          {BEATS.map((b, i) => (
            <Beat key={b} state={i < beat || reduce ? 'done' : i === beat ? 'now' : 'next'} still={i === LAST} />
          ))}
        </View>
      </View>

      <View style={{ flex: 1 }}>
        <View onLayout={(e) => setArea(e.nativeEvent.layout.height)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={BEATS.join(' ').replace(/\n/g, ' ')}>
          {area ? (
            <>
              <Ring r={r} solid={beat >= 2} beat={beat} />
              {FRIENDS.map((photo, i) => (
                <Person key={i} spot={friendAt(i, beat)} r={r} sway={sway} delay={beat === 2 && i > 1 ? stagger(i - 1) : beat === 1 && i ? 140 : 0} photo={photo} yes={beat === 2 && i < 2} front={i < 2} />
              ))}
              <Person spot={youAt(beat)} r={r} sway={sway} delay={0} />
              {beat === LAST ? (
                <Animated.View entering={reduce ? undefined : ZoomIn.delay(DUR.morph).duration(DUR.base).easing(EASE_IN)} style={{ position: 'absolute', zIndex: 5, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, borderWidth: 3, borderColor: '#FFFFFF' }}>
                  <Icon name="heart" size={19} color="#FFFFFF" />
                </Animated.View>
              ) : null}
            </>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: space.xl, gap: space.md }}>
          <Text variant="footnote" weight="800" style={{ color: 'rgba(255,255,255,0.8)' }}>
            {kicker}
          </Text>
          <View style={{ height: big * 2.12 }}>
            <Animated.View key={beat} entering={reduce ? undefined : FadeInDown.duration(DUR.slow).easing(EASE_IN)} exiting={reduce ? undefined : FadeOut.duration(exitMs(DUR.instant))} style={StyleSheet.absoluteFill}>
              <Text weight="800" accessibilityRole="header" maxFontSizeMultiplier={1.1} style={{ color: '#FFFFFF', fontSize: big, lineHeight: big * 1.04, letterSpacing: -1.8, fontFamily: rounded }}>
                {BEATS[beat]}
              </Text>
            </Animated.View>
          </View>
        </View>

        {/* Left third goes back, the rest goes on, as in a story. */}
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          <Pressable style={{ flex: 1 }} disabled={beat === 0} onPress={() => go(beat - 1)} accessibilityRole="button" accessibilityLabel="Previous" />
          <Pressable style={{ flex: 2 }} disabled={beat === LAST} onPress={() => go(beat + 1)} accessibilityRole="button" accessibilityLabel="Next" />
        </View>
      </View>

      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: insets.bottom + space.md, gap: space.lg }}>
        <Text variant="callout" style={{ color: 'rgba(255,255,255,0.78)', paddingHorizontal: space.xs }}>
          Describe it first. Our team approves it.
        </Text>
        <ContinueButton title="Describe my circle" onPress={onStart} />
      </View>
    </View>
  );
}

/** The circle itself: a faint dashed line until they say yes, then solid, with one ripple out. */
function Ring({ r, solid, beat }: { r: number; solid: boolean; beat: number }) {
  const reduce = useReducedMotion();
  const fill = useSharedValue(solid ? 1 : 0);
  const ripple = useSharedValue(1);
  useEffect(() => {
    fill.set(withTiming(solid ? 1 : 0, { duration: reduce ? 0 : DUR.slow, easing: EASE_IN }));
    if (beat < 2 || reduce) return;
    ripple.set(0);
    ripple.set(withDelay(beat === LAST ? DUR.morph : DUR.base, withTiming(1, { duration: 900, easing: EASE_IN })));
  }, [solid, beat, reduce, fill, ripple]);
  const line = useAnimatedStyle(() => ({ opacity: fill.get() }));
  const wave = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - ripple.get()), transform: [{ scale: 1 + ripple.get() * 0.55 }] }));
  const ring = { position: 'absolute', width: r * 2, height: r * 2, borderRadius: r, borderColor: '#FFFFFF' } as const;
  return (
    <>
      <View style={[ring, { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.45)' }]} />
      <Animated.View style={[ring, { borderWidth: 2 }, line]} />
      <Animated.View style={[ring, { borderWidth: 2 }, wave]} />
    </>
  );
}

function Person({ spot, r, sway, delay, photo, yes, front }: { spot: Spot; r: number; sway: SharedValue<number>; delay: number; photo?: number; yes?: boolean; front?: boolean }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const x = useSharedValue(spot.x);
  const y = useSharedValue(spot.y);
  const size = useSharedValue(spot.size);
  const here = useSharedValue(spot.out ? 0 : 1);
  const swings = useSharedValue(spot.sway ? 1 : 0);
  useEffect(() => {
    const to = (v: number) => withDelay(reduce ? 0 : delay, withTiming(v, { duration: reduce ? 0 : DUR.morph * 1.5, easing: EASE_MORPH }));
    x.set(to(spot.x));
    y.set(to(spot.y));
    size.set(to(spot.size));
    here.set(to(spot.out ? 0 : 1));
    swings.set(to(spot.sway ? 1 : 0));
  }, [spot.x, spot.y, spot.size, spot.out, spot.sway, delay, reduce, x, y, size, here, swings]);
  const box = 104;
  const style = useAnimatedStyle(() => {
    // Seats drift a little along the ring, so it's never frozen.
    const a = (sway.get() - 0.5) * 0.16 * swings.get();
    const px = (x.get() * Math.cos(a) - y.get() * Math.sin(a)) * r;
    const py = (x.get() * Math.sin(a) + y.get() * Math.cos(a)) * r;
    return { opacity: here.get(), transform: [{ translateX: px }, { translateY: py }, { scale: size.get() / box }] };
  });
  const face = { width: box, height: box, borderRadius: box / 2, borderWidth: 4, borderColor: '#FFFFFF' } as const;
  return (
    <Animated.View style={[{ position: 'absolute', zIndex: front ? 2 : 1 }, style]}>
      {photo ? <PersonPhoto local={photo} style={face} /> : <PersonPhoto own style={face} />}
      {yes ? (
        <Animated.View entering={reduce ? undefined : ZoomIn.delay(DUR.slow).duration(DUR.base).easing(EASE_IN)} exiting={reduce ? undefined : FadeOut.duration(exitMs(DUR.fast))} style={{ position: 'absolute', right: -4, bottom: -4, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: c.green, borderWidth: 3, borderColor: '#FFFFFF' }}>
          <Icon name="check" size={17} color="#FFFFFF" weight="bold" />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** One dash at the top, filling while its beat plays. */
function Beat({ state, still }: { state: 'done' | 'now' | 'next'; still: boolean }) {
  const p = useSharedValue(state === 'done' ? 1 : 0);
  useEffect(() => {
    if (state === 'now') {
      p.set(0);
      p.set(withTiming(1, { duration: still ? DUR.slow : BEAT_MS, easing: Easing.linear }));
    } else p.set(state === 'done' ? 1 : 0);
  }, [state, still, p]);
  const fill = useAnimatedStyle(() => ({ width: `${p.get() * 100}%` }));
  return (
    <View style={{ flex: 1, height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.3)' }}>
      <Animated.View style={[{ height: 3, borderRadius: 2, backgroundColor: '#FFFFFF' }, fill]} />
    </View>
  );
}
