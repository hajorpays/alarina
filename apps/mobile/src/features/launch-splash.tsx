import { Image } from 'expo-image';
import { useEffect } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useScheme } from '@/theme/use-theme';
import { useScreen } from '@/lib/screen';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { BrandTile, Wordmark } from '@/ui/brand';
import { MODELS } from '@/ui/kit';

/** Matches the native splash in app.json, so the hand-off is invisible. */
const BG = { light: '#F6F5F8', dark: '#0E0E10' } as const;
const CORAL = '#F2454B';
const TILE = 110;
const MARK = 84;
const TOTAL = 4300;

/* "Ripple of people". Beats (ms):
 *    0– 450  the native splash's mark settles to its place
 *  350–1050  first ripple: your friends light up around it
 * 1000–1750  second ripple: their friends, further out
 * 1900–2400  one face on the outer ring starts to glow
 * 2300–3150  they glide in to the centre; everyone else softens
 * 3100–3500  the mark answers with a pulse; the rings drift outward
 * 3250–3700  the name and the line rise
 * 3950–4300  into the app
 */
const INNER = [0, 1, 2, 3, 4, 5];
const OUTER = [6, 7, 8, 9, 10, 11, 12, 13, 14];
/** The face on the outer ring who comes to the centre. */
const CHOSEN = 3;
const EXTRA = [
  require('../../assets/images/photos/woman-braids.jpg'),
  require('../../assets/images/photos/man-glasses.jpg'),
  require('../../assets/images/photos/woman-locs.jpg'),
];
const FACES = [...MODELS, ...EXTRA];

function seg(t: number, from: number, to: number) {
  'worklet';
  return Math.min(1, Math.max(0, (t * TOTAL - from) / (to - from)));
}
function ease(x: number) {
  'worklet';
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}
function back(x: number) {
  'worklet';
  const c = 1.7;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
}

/**
 * The launch moment: love reaches you through your people. Ripples spread from the mark and light
 * up your friends, then their friends; one face from the outer ring glides in, and MyAlárinà
 * appears. About 4 seconds; a short fade with Reduce Motion on.
 */
export function LaunchSplash({ onDone }: { onDone: () => void }) {
  const scheme = useScheme();
  const dark = scheme === 'dark';
  const reduce = useReducedMotion();
  const { width, height } = useScreen();
  const t = useSharedValue(0);
  const spin = useSharedValue(0);
  const fade = useSharedValue(0);

  const cx = width / 2;
  const cy = height * 0.44;
  const fit = Math.min(1, width / 400);
  const r1 = 104 * fit;
  const r2 = 172 * fit;

  useEffect(() => {
    const finish = (done?: boolean) => {
      'worklet';
      if (done) scheduleOnRN(onDone);
    };
    if (reduce) {
      fade.set(withDelay(800, withTiming(1, { duration: 300 }, finish)));
      return;
    }
    spin.set(withRepeat(withTiming(1, { duration: 40000, easing: Easing.linear }), -1));
    t.set(withTiming(1, { duration: TOTAL, easing: Easing.linear }, finish));
    return () => cancelAnimation(spin);
  }, [reduce, onDone, t, spin, fade]);

  const root = useAnimatedStyle(() => ({ opacity: reduce ? 1 - fade.get() : 1 - ease(seg(t.get(), 3950, 4300)) }));
  const mark = useAnimatedStyle(() => {
    if (reduce) return { transform: [{ scale: 1 }] };
    const settle = ease(seg(t.get(), 0, 450));
    const pulse = seg(t.get(), 3100, 3450);
    const out = ease(seg(t.get(), 3950, 4300));
    const size = 1 - settle * (1 - MARK / TILE);
    return { transform: [{ translateY: (cy - height / 2) * settle }, { scale: size * (1 + Math.sin(pulse * Math.PI) * 0.16) * (1 + out * 0.8) }] };
  });
  const words = useAnimatedStyle(() => {
    const p = reduce ? 1 : ease(seg(t.get(), 3250, 3650));
    return { opacity: p, transform: [{ translateY: (1 - p) * 16 }] };
  });
  const line = useAnimatedStyle(() => {
    const p = reduce ? 1 : ease(seg(t.get(), 3400, 3800));
    return { opacity: p, transform: [{ translateY: (1 - p) * 10 }] };
  });

  return (
    <Animated.View pointerEvents="none" accessibilityLabel="MyAlárinà" style={[StyleSheet.absoluteFill, { backgroundColor: BG[scheme] }, root]}>
      {!reduce ? (
        <>
          <Ripple t={t} cx={cx} cy={cy} radius={r1 + 40} from={350} to={1150} color={CORAL} />
          <Ripple t={t} cx={cx} cy={cy} radius={r2 + 40} from={1000} to={1850} color={CORAL} />
          <Ripple t={t} cx={cx} cy={cy} radius={r2 + 120} from={3100} to={3900} color={CORAL} />
          {INNER.map((f, i) => (
            <Face key={f} t={t} spin={spin} cx={cx} cy={cy} face={FACES[f]} radius={r1} angle={(i / INNER.length) * Math.PI * 2 - Math.PI / 2} size={50} appear={430 + i * 90} dir={1} dark={dark} />
          ))}
          {OUTER.map((f, i) => (
            <Face
              key={f}
              t={t}
              spin={spin}
              cx={cx}
              cy={cy}
              face={FACES[f]}
              radius={r2}
              angle={(i / OUTER.length) * Math.PI * 2 - Math.PI / 2 + 0.35}
              size={40}
              appear={1080 + i * 70}
              dir={-1}
              dark={dark}
              chosen={i === CHOSEN}
            />
          ))}
        </>
      ) : null}

      <Animated.View style={[styles.abs, { left: cx - TILE / 2, top: height / 2 - TILE / 2 }, mark]}>
        <BrandTile size={TILE} />
      </Animated.View>

      <Animated.View style={[styles.abs, { left: 0, right: 0, top: reduce ? height / 2 + TILE / 2 + 24 : cy + MARK / 2 + 26, alignItems: 'center' }, words]}>
        <Wordmark size={34} color={dark ? '#FFFFFF' : '#16161A'} />
      </Animated.View>
      <Animated.View style={[styles.abs, { left: 0, right: 0, top: reduce ? height / 2 + TILE / 2 + 70 : cy + MARK / 2 + 72, alignItems: 'center' }, line]}>
        <Text allowFontScaling={false} style={{ fontSize: 15, fontWeight: '600', letterSpacing: Platform.OS === 'ios' ? -0.2 : 0, color: dark ? 'rgba(255,255,255,0.72)' : 'rgba(22,22,26,0.6)' }}>
          Love finds you through your people.
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

/** A ripple spreading from the mark, like a stone dropped in water. */
function Ripple({ t, cx, cy, radius, from, to, color }: { t: SharedValue<number>; cx: number; cy: number; radius: number; from: number; to: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const p = seg(t.get(), from, to);
    const e = 1 - Math.pow(1 - p, 2);
    return { opacity: p > 0 && p < 1 ? (1 - p) * 0.5 : 0, transform: [{ scale: 0.1 + e * 0.9 }] };
  });
  return <Animated.View style={[styles.abs, { left: cx - radius, top: cy - radius, width: radius * 2, height: radius * 2, borderRadius: radius, borderWidth: 2, borderColor: color }, style]} />;
}

/** One person: lights up as the ripple passes, drifts slowly round; the chosen one glides in. */
function Face({
  t,
  spin,
  cx,
  cy,
  face,
  radius,
  angle,
  size,
  appear,
  dir,
  dark,
  chosen,
}: {
  t: SharedValue<number>;
  spin: SharedValue<number>;
  cx: number;
  cy: number;
  face: number;
  radius: number;
  angle: number;
  size: number;
  appear: number;
  dir: 1 | -1;
  dark: boolean;
  chosen?: boolean;
}) {
  const style = useAnimatedStyle(() => {
    const now = t.get();
    const a = angle + spin.get() * Math.PI * 2 * dir;
    const pop = seg(now, appear, appear + 420);
    const soften = ease(seg(now, 2300, 3000));
    const drift = ease(seg(now, 3100, 3800));
    let x = Math.cos(a) * radius * (1 + drift * 0.35);
    let y = Math.sin(a) * radius * (1 + drift * 0.35);
    let scale = pop > 0 ? back(pop) : 0;
    let opacity = Math.min(1, pop * 2) * (1 - soften * 0.62) * (1 - drift);
    if (chosen) {
      const glow = seg(now, 1900, 2400);
      const go = ease(seg(now, 2300, 3150));
      x = x * (1 - go);
      y = y * (1 - go);
      scale = scale * (1 + Math.sin(glow * Math.PI * 2) * 0.08 + go * 0.25) * (1 - seg(now, 2950, 3150) * 0.9);
      opacity = Math.min(1, pop * 2) * (1 - seg(now, 3000, 3150));
    }
    return { opacity, transform: [{ translateX: x }, { translateY: y }, { scale }] };
  });
  const ring = useAnimatedStyle(() => {
    if (!chosen) return { opacity: 0 };
    const on = ease(seg(t.get(), 1900, 2300));
    return { opacity: on, transform: [{ scale: 1 + Math.sin(seg(t.get(), 1900, 2900) * Math.PI * 3) * 0.06 }] };
  });
  return (
    <Animated.View style={[styles.abs, { left: cx - size / 2, top: cy - size / 2, width: size, height: size }, style]}>
      {chosen ? <Animated.View style={[styles.abs, { left: -6, top: -6, width: size + 12, height: size + 12, borderRadius: (size + 12) / 2, borderWidth: 3, borderColor: CORAL, shadowColor: CORAL, shadowOpacity: 0.8, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } }, ring]} /> : null}
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2.5, borderColor: dark ? '#0E0E10' : '#FFFFFF', overflow: 'hidden', backgroundColor: dark ? '#26262C' : '#E6E4EA' }}>
        <Image source={face} contentFit="cover" style={{ width: '100%', height: '100%' }} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ abs: { position: 'absolute' } });
