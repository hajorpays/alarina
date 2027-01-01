import { useEffect } from 'react';
import { Text as RNText, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';
import type { Fact, Help } from '@/features/start-flow';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_MORPH } from '@/ui/motion';
import { haptic } from '@/ui/primitives';

/**
 * The ending of the questions before sign-up (ADR 0082): how it goes for them, playing by itself
 * like a status. The same circles carry through all three beats: a friend vouches, two people
 * meet, both say yes. It comes to rest on their plan: each thing they told us, turned into what we
 * do about it. Tap or swipe to go at your own pace; with reduced motion each beat is a still.
 */

export type Beat = 0 | 1 | 2 | 3;
const LAST = 3;
/** How long each beat plays before the next. */
export const BEAT_MS = DUR.morph * 8;

const SOFT = Easing.inOut(Easing.cubic);
const HEART = 'M50 91C20 68 2 50 2 28C2 12 14 2 27 2C37 2 46 8 50 17C54 8 63 2 73 2C86 2 98 12 98 28C98 50 80 68 50 91Z';

/** From 0 to 1 between two moments of a beat, settling gently. */
function part(t: number, from: number, to: number) {
  'worklet';
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return 1 - Math.pow(1 - x, 3);
}

export function HowItGoes({ beat, onBeat, friend, facts, plan, steps, w, h }: { beat: Beat; onBeat: (b: Beat) => void; friend: boolean; facts: Fact[]; plan: Help[]; steps: string[]; w: number; h: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const pw = Math.min(w - 44, 400);
  const ph = h - 64;
  const size = Math.min(pw * 0.42, ph * 0.33);

  /** Which beat we're in, gliding between them. */
  const p = useSharedValue<number>(beat);
  const t0 = useSharedValue(0);
  const t1 = useSharedValue(0);
  const t2 = useSharedValue(0);
  const t3 = useSharedValue(0);
  /** The scene steps aside for the plan. */
  const away = useSharedValue(beat === LAST ? 1 : 0);
  const float = useSharedValue(0);
  useEffect(() => {
    const t = [t0, t1, t2, t3][beat]!;
    away.set(withTiming(beat === LAST ? 1 : 0, { duration: reduce ? 0 : DUR.morph, easing: EASE_MORPH }));
    p.set(withTiming(Math.min(beat, 2), { duration: reduce ? 0 : DUR.morph * 1.6, easing: EASE_MORPH }));
    if (reduce) t.set(1);
    else {
      t.set(0);
      t.set(withDelay(beat === LAST ? 0 : DUR.base, withTiming(1, { duration: BEAT_MS * 0.8, easing: Easing.linear })));
    }
    // A small tap in the hand as each beat lands.
    const land = setTimeout(beat === 2 ? haptic.success : haptic.tap, reduce ? 0 : BEAT_MS * 0.5);
    const next = beat < LAST ? setTimeout(() => onBeat((beat + 1) as Beat), BEAT_MS) : undefined;
    return () => {
      clearTimeout(land);
      clearTimeout(next);
    };
  }, [beat, onBeat, reduce, p, away, t0, t1, t2, t3]);
  useEffect(() => {
    if (!reduce) float.set(withRepeat(withSequence(withTiming(1, { duration: DUR.morph * 4, easing: SOFT }), withTiming(-1, { duration: DUR.morph * 4, easing: SOFT })), -1, true));
  }, [float, reduce]);

  const go = (by: number) => {
    const to = beat + by;
    if (to >= 0 && to <= LAST) onBeat(to as Beat);
  };
  const tap = useTapGesture({
    maxDistance: 8,
    onActivate: (e) => {
      'worklet';
      scheduleOnRN(go, e.x < w * 0.3 ? -1 : 1);
    },
  });
  const pan = usePanGesture({
    minDistance: 12,
    onDeactivate: (e) => {
      'worklet';
      if (Math.abs(e.translationX) > 30) scheduleOnRN(go, e.translationX < 0 ? 1 : -1);
    },
  });
  const touch = useSimultaneousGestures(tap, pan);

  /* Where everyone stands in each beat, from the middle of the panel. */
  const rowH = Math.min(60, (ph - 190) / facts.length);
  const cardH = 76 + facts.length * rowH + 74;
  const cardTop = -cardH / 2;
  const pressY = cardTop + cardH - 27;
  const ring = Math.min(pw, ph) * 0.34;
  const meetY = -ph * 0.11;
  const heartY = meetY + size * 0.36;
  const near = size * 0.43;

  // The one it's about: You, or the friend you're doing this for.
  const one = useAnimatedStyle(() => {
    const press = friend ? 0 : part(t1.get(), 0.66, 0.84);
    const x1 = friend ? -ring : pw * 0.5 + size * 0.25 - press * (64 + size * 0.25);
    const y1 = friend ? 0 : pressY + 26 - press * 22;
    return {
      transform: [
        { translateX: interpolate(p.get(), [0, 1, 2], [0, x1, -near - (1 - part(t2.get(), 0, 0.35)) * size * 0.3]) },
        { translateY: interpolate(p.get(), [0, 1, 2], [-ph * 0.1, y1, meetY]) + float.get() * 3 },
        { scale: interpolate(p.get(), [0, 1, 2], [1.12, friend ? 0.56 : 0.36, 1]) },
      ],
    };
  });
  // Whoever vouches.
  const voucher = useAnimatedStyle(() => {
    const come = part(t0.get(), 0.04, 0.34);
    return {
      opacity: interpolate(p.get(), [0, 0.18, 1], [Math.min(1, come * 2), friend ? 1 : 0, friend ? 1 : 0], 'clamp') * interpolate(p.get(), [1, 1.6], [1, 0], 'clamp'),
      transform: [
        { translateX: interpolate(p.get(), [0, 1], [size * 0.56 + (1 - come) * pw * 0.5, 0], 'clamp') },
        { translateY: interpolate(p.get(), [0, 1], [-ph * 0.1 + size * 0.48, 0], 'clamp') - float.get() * 3 },
        { scale: interpolate(p.get(), [0, 1], [0.62, friend ? 0.74 : 0.3], 'clamp') },
      ],
    };
  });
  // The person they meet.
  const other = useAnimatedStyle(() => ({
    opacity: interpolate(p.get(), [0.35, 0.9], [0, 1], 'clamp'),
    transform: [
      { translateX: interpolate(p.get(), [0, 1, 2], [friend ? ring * 1.6 : -pw / 2 + 52, friend ? ring : -pw / 2 + 52, near + (1 - part(t2.get(), 0, 0.35)) * size * 0.3]) },
      { translateY: interpolate(p.get(), [0, 1, 2], [friend ? 0 : ph * 0.4, friend ? 0 : cardTop + 30, meetY]) - float.get() * 3 },
      { scale: interpolate(p.get(), [0, 1, 2], [0.5, friend ? 0.56 : 60 / size, 1]) },
    ],
  }));
  const vouched = useAnimatedStyle(() => {
    const on = part(t0.get(), 0.42, 0.6);
    return { opacity: on * interpolate(p.get(), [0, 0.4], [1, 0], 'clamp'), transform: [{ translateY: ph * 0.3 + (1 - on) * 24 }, { scale: 0.9 + 0.1 * on }] };
  });
  const card = useAnimatedStyle(() => ({ opacity: interpolate(p.get(), [0.45, 1, 1.45], [0, 1, 0], 'clamp'), transform: [{ translateY: interpolate(p.get(), [0, 1, 2], [70, 0, -40]) }] }));
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: 1 - interpolate(t1.get(), [0.8, 0.86, 0.94], [0, 0.06, 0], 'clamp') }] }));
  const heart = useAnimatedStyle(() => {
    const on = part(t2.get(), 0.32, 0.5);
    return { opacity: Math.min(1, on * 2) * interpolate(p.get(), [1.5, 2], [0, 1], 'clamp'), transform: [{ translateY: heartY }, { scale: on * (1 + float.get() * 0.04) }] };
  });
  const ripple = useAnimatedStyle(() => {
    const on = part(t2.get(), 0.34, 0.8);
    return { opacity: on > 0 ? (1 - on) * 0.3 * interpolate(p.get(), [1.5, 2], [0, 1], 'clamp') : 0, transform: [{ translateY: meetY }, { scale: 0.6 + on * 1.5 }] };
  });
  const scene = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, away.get() * 2), transform: [{ scale: 1 - away.get() * 0.08 }] }));
  const planned = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, away.get() * 2 - 0.6)) }));
  const rows = plan.slice(0, ph > 400 ? 5 : 4);
  const middle = { position: 'absolute' as const, left: pw / 2 - size / 2, top: ph / 2 - size / 2, width: size, height: size };

  return (
    <GestureDetector gesture={touch}>
      <View collapsable={false} accessible accessibilityRole="image" accessibilityLabel={`How it goes: ${steps.join(' ')} ${rows.map((r) => `${r.said}: ${r.help}${r.plus ? ', part of Plus' : ''}.`).join(' ')}`} style={{ width: w, height: h, alignItems: 'center', paddingTop: 20 }}>
        <View pointerEvents="none" style={{ width: pw, height: ph, borderRadius: 34, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
          <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: pw, height: ph }, scene]}>
          {/* Beat 2, for someone looking: a card like the ones in Discover. */}
          {!friend ? (
            <Animated.View style={[{ position: 'absolute', left: 22, right: 22, top: ph / 2 - cardH / 2, height: cardH }, card]}>
              <View style={{ height: 76, paddingLeft: 76, justifyContent: 'center', gap: 9, marginTop: -8 }}>
                <View style={{ width: '62%', height: 13, borderRadius: 7, backgroundColor: c.fillStrong }} />
                <View style={{ width: '38%', height: 10, borderRadius: 5, backgroundColor: c.fillStrong, opacity: 0.6 }} />
              </View>
              <View style={{ marginTop: 8 }}>
                {facts.map((f, i) => (
                  <Tick key={f.text} f={f} t={t1} at={0.14 + i * 0.13} h={rowH} />
                ))}
              </View>
              <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tintedFill }, pressed]}>
                <RNText maxFontSizeMultiplier={1.2} style={{ color: c.tint, fontSize: 17, fontWeight: '700', letterSpacing: -0.3 }}>Interested</RNText>
              </Animated.View>
            </Animated.View>
          ) : (
            [0, 1, 2, 3, 4, 5].filter((i) => i !== 0 && i !== 3).map((i) => <Mate key={i} i={i} ring={ring} size={size * 0.4} x={pw / 2} y={ph / 2} p={p} t={t1} />)
          )}

          <Animated.View style={[middle, { borderRadius: size / 2, backgroundColor: c.tint }, ripple]} />
          <Animated.View style={[middle, other]}>
            <Person text={friend ? 'Friend' : 'Them'} size={size} back={c.label} ink={c.background} />
          </Animated.View>
          <Animated.View style={[middle, one]}>
            <Person text={friend ? 'Friend' : 'You'} size={size} back={c.tint} ink="#FFFFFF" />
          </Animated.View>
          <Animated.View style={[middle, voucher]}>
            <Person text={friend ? 'You' : 'Friend'} size={size} back={friend ? c.surface : c.label} ink={friend ? c.tint : c.background} edge={friend ? c.tint : c.surface} />
          </Animated.View>
          <Animated.View style={[middle, { alignItems: 'center', justifyContent: 'center' }, heart]}>
            <Svg width={size * 0.46} height={size * 0.46} viewBox="-12 -12 124 118">
              <Path d={HEART} fill={c.tint} stroke={c.surface} strokeWidth={18} strokeLinejoin="round" />
              <Path d={HEART} fill={c.tint} />
            </Svg>
          </Animated.View>

          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: ph / 2 - 24, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, vouched]}>
            <Icon name="checkCircle" size={26} color={c.tint} />
            <RNText maxFontSizeMultiplier={1.2} style={{ color: c.label, fontSize: 23, fontWeight: '700', letterSpacing: -0.7 }}>Vouched for</RNText>
          </Animated.View>

          <Chat p={p} t={t2} top={ph * 0.39 + size * 0.5 + Math.min(44, ph * 0.07)} />
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', left: 22, right: 18, top: 0, height: ph, justifyContent: 'center' }, planned]}>
            {rows.map((r, i) => (
              <Line key={r.help} r={r} t={t3} small={pw < 340} at={i * 0.16} h={Math.min(84, (ph - 20) / rows.length)} />
            ))}
          </Animated.View>
        </View>
        <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Icon name="lock" size={13} color={c.secondaryLabel} />
          <RNText maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ color: c.secondaryLabel, fontSize: 14.5, fontWeight: '500', letterSpacing: -0.2 }}>{friend ? 'They always say yes first' : 'Private. Nobody can search for you'}</RNText>
        </View>
      </View>
    </GestureDetector>
  );
}

function Person({ text, size, back, ink, edge }: { text: string; size: number; back: string; ink: string; edge?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: back, borderWidth: edge ? 6 : 0, borderColor: edge }}>
      <RNText allowFontScaling={false} style={{ color: ink, fontSize: size * 0.23, fontWeight: '700', letterSpacing: -size * 0.008 }}>{text}</RNText>
    </View>
  );
}

function Tick({ f, t, at, h }: { f: Fact; t: SharedValue<number>; at: number; h: number }) {
  const c = useColors();
  const mark = useAnimatedStyle(() => ({ opacity: part(t.get(), at, at + 0.08), transform: [{ scale: part(t.get(), at, at + 0.14) }] }));
  const words = useAnimatedStyle(() => ({ opacity: 0.25 + 0.75 * part(t.get(), at, at + 0.14) }));
  return (
    <View style={{ height: h, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Animated.View style={mark}>
        <Icon name="checkCircle" size={25} color={c.tint} />
      </Animated.View>
      <Animated.View style={[{ flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 8 }, words]}>
        <RNText maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, color: c.label, fontSize: 20, fontWeight: '600', letterSpacing: -0.6 }}>{f.text}</RNText>
        {f.plus ? <RNText maxFontSizeMultiplier={1.15} style={{ color: c.tint, fontSize: 14, fontWeight: '700' }}>Plus</RNText> : null}
      </Animated.View>
    </View>
  );
}

/** Their words come up first; then they step back (crossed out, if they're done with it) for what we do. */
function Line({ r, small, t, at, h }: { r: Help; small: boolean; t: SharedValue<number>; at: number; h: number }) {
  const c = useColors();
  const gap = Math.min(13, h * 0.17);
  const said = useAnimatedStyle(() => {
    const on = part(t.get(), at, at + 0.1);
    const back = part(t.get(), at + 0.14, at + 0.28);
    return { opacity: on, transform: [{ translateY: (1 - on) * 14 - back * gap }, { scale: 1.2 - 0.2 * back }] };
  });
  const strike = useAnimatedStyle(() => ({ width: `${part(t.get(), at + 0.1, at + 0.24) * 100}%` }));
  const help = useAnimatedStyle(() => {
    const on = part(t.get(), at + 0.18, at + 0.32);
    return { opacity: on, transform: [{ translateY: gap + (1 - on) * 12 }] };
  });
  const mark = useAnimatedStyle(() => {
    const on = part(t.get(), at + 0.18, at + 0.34);
    return { opacity: on, transform: [{ scale: 0.5 + 0.5 * on }] };
  });
  return (
    <View style={{ height: h, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <Animated.View style={[{ width: 28, alignItems: 'center' }, mark]}>
        <Icon name={r.icon} size={26} color={c.tint} />
      </Animated.View>
      <View style={{ flex: 1, height: h, justifyContent: 'center' }}>
        <Animated.View style={[{ position: 'absolute', left: 0, maxWidth: '84%', transformOrigin: 'left center' }, said]}>
          <RNText maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ color: c.secondaryLabel, fontSize: 14.5, lineHeight: 19, fontWeight: '500', letterSpacing: -0.2 }}>{r.said}</RNText>
          {r.over ? <Animated.View style={[{ position: 'absolute', left: 0, top: 9.5, height: 1.5, borderRadius: 1, backgroundColor: c.secondaryLabel }, strike]} /> : null}
        </Animated.View>
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'baseline', gap: 7 }, help]}>
          <RNText maxFontSizeMultiplier={1.1} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, color: c.label, fontSize: small ? 16.5 : 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.6 }}>{r.help}</RNText>
          {r.plus ? <RNText maxFontSizeMultiplier={1.1} style={{ color: c.tint, fontSize: 14, fontWeight: '700' }}>Plus</RNText> : null}
        </Animated.View>
      </View>
    </View>
  );
}

/** One more friend taking a place in the circle. */
function Mate({ i, ring, size, x, y, p, t }: { i: number; ring: number; size: number; x: number; y: number; p: SharedValue<number>; t: SharedValue<number> }) {
  const c = useColors();
  const a = (i / 6) * Math.PI * 2;
  const style = useAnimatedStyle(() => {
    const on = part(t.get(), 0.08 + i * 0.07, 0.36 + i * 0.07);
    const r = ring * (1.7 - 0.7 * on);
    return { opacity: on * interpolate(p.get(), [0.5, 1, 1.5], [0, 1, 0], 'clamp'), transform: [{ translateX: Math.cos(a) * r }, { translateY: Math.sin(a) * r }, { scale: 0.5 + 0.5 * on }] };
  });
  return <Animated.View style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: i % 2 ? c.fillStrong : c.tintedFill }, style]} />;
}

/** The chat opens: they're typing, and you say hello. */
function Chat({ p, t, top }: { p: SharedValue<number>; t: SharedValue<number>; top: number }) {
  const c = useColors();
  const show = useAnimatedStyle(() => ({ opacity: interpolate(p.get(), [1.5, 2], [0, 1], 'clamp') }));
  const hello = useAnimatedStyle(() => {
    const on = part(t.get(), 0.56, 0.72);
    return { opacity: on, transform: [{ translateY: (1 - on) * 18 }, { scale: 0.9 + 0.1 * on }] };
  });
  const typing = useAnimatedStyle(() => {
    const on = part(t.get(), 0.78, 0.94);
    return { opacity: on, transform: [{ translateY: (1 - on) * 18 }, { scale: 0.9 + 0.1 * on }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 24, right: 24, top, gap: 8 }, show]}>
      <Animated.View style={[{ alignSelf: 'flex-end', paddingHorizontal: 18, height: 44, borderRadius: 22, borderBottomRightRadius: 7, justifyContent: 'center', backgroundColor: c.tint }, hello]}>
        <RNText maxFontSizeMultiplier={1.15} style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 }}>Hello!</RNText>
      </Animated.View>
      <Animated.View style={[{ alignSelf: 'flex-start', paddingHorizontal: 17, height: 44, borderRadius: 22, borderBottomLeftRadius: 7, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: c.fillStrong }, typing]}>
        {[0, 1, 2].map((i) => (
          <Dot key={i} i={i} />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

function Dot({ i }: { i: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const o = useSharedValue(reduce ? 0.7 : 0.3);
  useEffect(() => {
    if (!reduce) o.set(withDelay(i * DUR.fast, withRepeat(withSequence(withTiming(1, { duration: DUR.slow }), withTiming(0.3, { duration: DUR.slow })), -1)));
  }, [i, o, reduce]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.label }, style]} />;
}
