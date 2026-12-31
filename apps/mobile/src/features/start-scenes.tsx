import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, interpolate, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming, ZoomIn, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import type { Choice, PlanLine, Question } from '@/features/start-flow';
import { useScreen } from '@/lib/screen';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN, EASE_MORPH, exitMs, stagger } from '@/ui/motion';
import { Button } from '@/ui/primitives';

/**
 * The parts of the questions before sign-up (ADR 0082), after the owner's reference (the Fuse
 * wallet onboarding): a coral glow that sweeps up the screen, a wheel of the people who could
 * introduce you, and one list of steps where the current step opens and folds back into its row.
 * Faces are bundled stock models (docs/brand.md), never members.
 */

/** A crisp page: pure white, or the app's near-black. */
export function usePage() {
  const c = useColors();
  const dark = useIsDark();
  return { c, dark, page: dark ? '#0E0E10' : '#FFFFFF' };
}

/* ─────────────────────────── The glow ─────────────────────────── */

/** Our coral, shifting a little warmer or pinker from step to step. */
const HUES = [
  ['#EE3A4C', '#FF5A5A'],
  ['#E8365F', '#FF5F7E'],
  ['#F0453A', '#FF7352'],
  ['#DD3358', '#FF5C74'],
] as const;

/** Drawn small and scaled up: it's all soft edges, and a full-size drawing would be heavy to move. */
const SHRINK = 4;
export const GLOW_H = 1.9;

/** The curved glow. `y` is its top edge in points; moving it is the sweep. */
export function Glow({ y, hue, flat }: { y: SharedValue<number>; hue: number; /** A straighter, crisper edge, for when words sit on a shallow band of it. */ flat?: boolean }) {
  const { width, height } = useScreen();
  const w = width * (flat ? 4 : 2.2);
  const h = height * GLOW_H;
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: (width - w) / 2, width: w, height: h }, move]}>
      {HUES.map((_, n) => (
        <Shade key={n} n={n} flat={flat} on={n === hue % HUES.length} w={w} h={h} />
      ))}
    </Animated.View>
  );
}

/** One shade of the glow. All of them stay in place and cross-fade, so a change never flashes. */
function Shade({ n, on, w, h, flat }: { n: number; on: boolean; w: number; h: number; flat?: boolean }) {
  const [deep, soft] = HUES[n]!;
  // Where the edge starts to soften, from the middle out.
  const [full, a, b, d] = flat ? [0.84, 0.91, 0.94, 0.97] : [0.55, 0.8, 0.87, 0.94];
  const o = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    // The new shade comes up over the old one, which only leaves once it's covered.
    o.set(on ? withTiming(1, { duration: DUR.morph, easing: EASE_IN }) : withDelay(DUR.fast, withTiming(0, { duration: DUR.morph })));
  }, [on, o]);
  const fade = useAnimatedStyle(() => ({ opacity: o.get() }));
  return (
    <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: w / SHRINK, height: h / SHRINK, transformOrigin: 'top left' }, fade]}>
      <View style={{ width: w / SHRINK, height: h / SHRINK, transform: [{ scale: SHRINK }], transformOrigin: 'top left' }}>
        <Svg width={w / SHRINK} height={h / SHRINK}>
          <Defs>
            <RadialGradient id={`glow${n}`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={deep} stopOpacity={1} />
              <Stop offset={full} stopColor={deep} stopOpacity={1} />
              <Stop offset={a} stopColor={soft} stopOpacity={1} />
              <Stop offset={b} stopColor={soft} stopOpacity={0.72} />
              <Stop offset={d} stopColor={soft} stopOpacity={0.24} />
              <Stop offset="1" stopColor={soft} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill={`url(#glow${n})`} />
        </Svg>
      </View>
    </Animated.View>
  );
}

/* ─────────────────────────── The wheel ─────────────────────────── */

const PEOPLE = [
  { who: 'Your best friend', photo: require('../../assets/images/people/w-kemi.jpg') },
  { who: 'Your cousin', photo: require('../../assets/images/people/m-segun.jpg') },
  { who: 'Your sister', photo: require('../../assets/images/people/w-tolu.jpg') },
  { who: 'Your colleague', photo: require('../../assets/images/people/m-dayo.jpg') },
  { who: 'Your course mate', photo: require('../../assets/images/people/w-nneka.jpg') },
] as const;
const SLOT = 62;

/** The people who could introduce you, rolling past one at a time. */
export function PeopleWheel() {
  const reduce = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    let n = 0;
    const t = setInterval(() => turn.set(withTiming(++n, { duration: DUR.morph, easing: EASE_MORPH })), 1500);
    return () => clearInterval(t);
  }, [reduce, turn]);
  return (
    <View style={{ height: SLOT * 3, justifyContent: 'center' }} accessible accessibilityLabel="Introduced by your best friend, your cousin, your sister, your colleague or your course mate">
      {PEOPLE.map((p, i) => (
        <WheelRow key={p.who} i={i} turn={turn} who={p.who} photo={p.photo} />
      ))}
    </View>
  );
}

function WheelRow({ i, turn, who, photo }: { i: number; turn: SharedValue<number>; who: string; photo: number }) {
  const { c } = usePage();
  const n = PEOPLE.length;
  // How far this row is from the middle, wrapping round: rows come down from above.
  const row = useAnimatedStyle(() => {
    const at = ((((turn.get() - i + n / 2) % n) + n) % n) - n / 2;
    const far = Math.abs(at);
    return { opacity: interpolate(far, [0, 0.5, 1, 1.5], [1, 0.5, 0.16, 0], 'clamp'), transform: [{ translateY: at * SLOT }, { scale: interpolate(far, [0, 1], [1, 0.94], 'clamp') }] };
  });
  // The face lets go of the words as it leaves the middle.
  const face = useAnimatedStyle(() => {
    const at = ((((turn.get() - i + n / 2) % n) + n) % n) - n / 2;
    const near = interpolate(Math.abs(at), [0, 0.7], [1, 0], 'clamp');
    return { opacity: near, transform: [{ scale: 0.6 + near * 0.4 }] };
  });
  const words = useAnimatedStyle(() => {
    const at = ((((turn.get() - i + n / 2) % n) + n) % n) - n / 2;
    return { transform: [{ translateX: interpolate(Math.abs(at), [0, 1], [0, -58], 'clamp') }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, right: 0, height: SLOT, flexDirection: 'row', alignItems: 'center', gap: 12, transformOrigin: 'left center' }, row]}>
      <Animated.View style={face}>
        <Image source={photo} contentFit="cover" contentPosition={{ top: '12%' }} style={{ width: 46, height: 46, borderRadius: 23 }} accessible={false} />
      </Animated.View>
      <Animated.View style={words}>
        <RNText maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ color: c.label, fontSize: 32, fontWeight: '600', letterSpacing: -1.1 }}>
          {who}
        </RNText>
      </Animated.View>
    </Animated.View>
  );
}

/* ─────────────────────────── The steps ─────────────────────────── */

export const ROW = 36;

/**
 * One step, always the same element: a quiet row (icon, name, your answer) that opens into the
 * question and folds back again. The icon travels; the words cross over as the height moves.
 */
export function Step({ q, now, shown, answer, onEdit, onHeight, children }: { q: Pick<Question, 'name' | 'icon'>; now: boolean; shown: boolean; answer: string | null; onEdit?: () => void; onHeight: (h: number) => void; children: ReactNode }) {
  const { c } = usePage();
  const reduce = useReducedMotion();
  const open = useSharedValue(now ? 1 : 0);
  const seen = useSharedValue(shown ? 1 : 0);
  const h = useSharedValue(0);
  const [mounted, setMounted] = useState(now);
  if (now && !mounted) setMounted(true);

  useEffect(() => {
    const t = { duration: reduce ? 0 : DUR.morph, easing: EASE_MORPH };
    open.set(withTiming(now ? 1 : 0, t));
    seen.set(withTiming(shown ? 1 : 0, t));
    if (now) return;
    const id = setTimeout(() => {
      setMounted(false);
      h.set(0);
    }, DUR.morph + 40);
    return () => clearTimeout(id);
  }, [now, shown, reduce, open, seen, h]);

  const box = useAnimatedStyle(() => ({ height: seen.get() * interpolate(open.get(), [0, 1], [ROW, Math.max(ROW, h.get())]), opacity: seen.get() }));
  const row = useAnimatedStyle(() => ({ opacity: interpolate(open.get(), [0, 0.45], [1, 0], 'clamp'), transform: [{ translateY: open.get() * 14 }] }));
  const icon = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(open.get(), [0, 1], [9, 18]) }, { scale: interpolate(open.get(), [0, 1], [1, 1.5]) }] }));
  const hot = useAnimatedStyle(() => ({ opacity: open.get() }));
  const cold = useAnimatedStyle(() => ({ opacity: 1 - open.get() }));
  const body = useAnimatedStyle(() => ({ opacity: interpolate(open.get(), [0.25, 1], [0, 1], 'clamp'), transform: [{ translateY: (1 - open.get()) * -26 }, { scale: 0.86 + open.get() * 0.14 }] }));
  const tone = answer ? c.secondaryLabel : c.tertiaryLabel;

  return (
    <Animated.View style={[{ overflow: 'hidden' }, box]}>
      {mounted ? (
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, transformOrigin: 'top left' }, body]} pointerEvents={now ? 'auto' : 'none'}>
          <View
            style={{ paddingTop: 56, paddingBottom: 18 }}
            onLayout={(e) => {
              if (!now) return;
              const next = e.nativeEvent.layout.height;
              h.set(h.get() === 0 || reduce ? next : withTiming(next, { duration: DUR.morph, easing: EASE_MORPH }));
              onHeight(next);
            }}
          >
            {children}
          </View>
        </Animated.View>
      ) : null}
      <Animated.View style={[{ position: 'absolute', top: 0, left: 30, right: 0 }, row]} pointerEvents={now ? 'none' : 'auto'} importantForAccessibility={now ? 'no-hide-descendants' : 'auto'} aria-hidden={now}>
        <Pressable
          onPress={onEdit}
          disabled={!onEdit}
          accessibilityRole={onEdit ? 'button' : 'text'}
          accessibilityLabel={answer ? `${q.name}: ${answer}. Change` : q.name}
          style={({ pressed }) => ({ height: ROW, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.5 : 1 })}
        >
          <RNText maxFontSizeMultiplier={1.2} style={{ color: tone, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 }}>{q.name}</RNText>
          {answer ? (
            <RNText maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ flex: 1, textAlign: 'right', color: c.secondaryLabel, fontSize: 15, letterSpacing: -0.25 }}>
              {answer}
            </RNText>
          ) : null}
        </Pressable>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width: 18, height: 18, transformOrigin: 'top left' }, icon]}>
        <Animated.View style={[StyleSheet.absoluteFill, cold]}><Icon name={q.icon} size={18} color={tone} /></Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, hot]}><Icon name={q.icon} size={18} color={c.tint} /></Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

export const heading = { fontSize: 29, lineHeight: 34, fontWeight: '700', letterSpacing: -1 } as const;

/** The open step while it's asking: the question, then the answers. */
export function Ask({ q, picked, onTap, onDone }: { q: Question; picked: string[]; onTap: (key: string) => void; onDone: () => void }) {
  const { c } = usePage();
  const reduce = useReducedMotion();
  const chips = q.choices.length > 4;
  const rule = !q.multi ? null : q.multi >= q.choices.length ? 'Pick any' : `Pick up to ${q.multi}`;
  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 5 }}>
        <RNText accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[heading, { color: c.label }]}>{q.title}</RNText>
        {q.hint ? <RNText maxFontSizeMultiplier={1.4} style={{ color: c.secondaryLabel, fontSize: 16, letterSpacing: -0.3 }}>{q.hint}</RNText> : null}
      </View>
      <View style={{ flexDirection: chips ? 'row' : 'column', flexWrap: chips ? 'wrap' : 'nowrap', gap: 8 }} accessibilityRole={q.multi ? undefined : 'radiogroup'}>
        {q.choices.map((ch, i) => (
          <Animated.View key={ch.key} entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(140 + stagger(i)).easing(EASE_IN)}>
            <Answer ch={ch} chip={chips} multi={!!q.multi} on={picked.includes(ch.key)} onPress={() => onTap(ch.key)} />
          </Animated.View>
        ))}
      </View>
      {rule ? <Button title={picked.length ? 'Continue' : rule} disabled={!picked.length} onPress={onDone} /> : null}
    </View>
  );
}

/** One answer: a row with an icon, or a chip. */
export function Answer({ ch, chip, multi, on, onPress }: { ch: Choice; chip: boolean; multi: boolean; on: boolean; onPress: () => void }) {
  const { c } = usePage();
  const t = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    t.set(withTiming(on ? 1 : 0, { duration: DUR.fast, easing: EASE_IN }));
  }, [on, t]);
  const fill = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(t.get(), [0, 1], [c.fill, c.tint]) }));
  const ink = on ? '#FFFFFF' : c.label;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: on } : { selected: on }}
      accessibilityLabel={ch.label}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, borderCurve: 'continuous' }, chip ? { minHeight: 44, paddingHorizontal: 16, borderRadius: 22 } : { minHeight: 56, paddingVertical: 9, paddingHorizontal: 17, borderRadius: 19 }, fill]}>
        {!chip && ch.icon ? <Icon name={ch.icon} size={19} color={on ? '#FFFFFF' : c.tint} /> : null}
        <View style={chip ? undefined : { flex: 1, gap: 1 }}>
          <RNText maxFontSizeMultiplier={1.3} style={{ color: ink, fontSize: chip ? 15.5 : 17, fontWeight: '600', letterSpacing: -0.35 }}>{ch.label}</RNText>
          {!chip && ch.detail ? <RNText maxFontSizeMultiplier={1.3} style={{ color: on ? 'rgba(255,255,255,0.88)' : c.secondaryLabel, fontSize: 13.5, letterSpacing: -0.1 }}>{ch.detail}</RNText> : null}
        </View>
        {!chip && on ? (
          <Animated.View entering={ZoomIn.duration(DUR.fast)}>
            <Icon name="check" size={16} color="#FFFFFF" weight="bold" />
          </Animated.View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

/** The open step once it's answered: Alárinà's reply, word by word, before it folds away. */
export function Reply({ q, text, onNext, wait }: { q: Question; text: string; onNext: () => void; wait: boolean }) {
  const { c } = usePage();
  const reduce = useReducedMotion();
  return (
    <View style={{ gap: 20 }} accessibilityLiveRegion="polite">
      {q.key === 'meet' ? <Stat /> : <Words text={text} />}
      {wait ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.base).delay(500)}>
          <Button title="Continue" onPress={onNext} />
        </Animated.View>
      ) : (
        <RNText style={{ color: c.tertiaryLabel, fontSize: 14 }}>Tap to continue</RNText>
      )}
    </View>
  );
}

function Words({ text }: { text: string }) {
  const { c } = usePage();
  const reduce = useReducedMotion();
  return (
    <View accessible accessibilityLabel={text} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 7 }}>
      {text.split(' ').map((w, i) => (
        <Animated.Text key={`${i}${w}`} maxFontSizeMultiplier={1.3} entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(120 + Math.min(i, 16) * 32).easing(EASE_IN)} style={[heading, { color: c.label }]}>
          {w}
        </Animated.Text>
      ))}
    </View>
  );
}

/** A real number, as big as it deserves (Zikoko State of Love 2026, 10,000+ people). */
function Stat() {
  const { c } = usePage();
  const reduce = useReducedMotion();
  return (
    <View style={{ gap: 12 }}>
      <RNText accessibilityRole="header" maxFontSizeMultiplier={1.1} style={{ color: c.label, fontSize: 76, lineHeight: 80, fontWeight: '700', letterSpacing: -4 }}>
        4<RNText style={{ color: c.tertiaryLabel, fontSize: 38, letterSpacing: -1.2 }}> in </RNText>10
      </RNText>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessible={false}>
        {Array.from({ length: 10 }, (_, i) => (
          <Animated.View key={i} entering={reduce ? undefined : ZoomIn.duration(DUR.base).delay(200 + i * 50).easing(EASE_IN)}>
            <Icon name="person" size={26} color={i < 4 ? c.tint : c.tertiaryLabel} />
          </Animated.View>
        ))}
      </View>
      <RNText maxFontSizeMultiplier={1.3} style={{ color: c.label, fontSize: 19, lineHeight: 25, fontWeight: '600', letterSpacing: -0.5 }}>
        Nigerians met their partner through friends or events. That’s exactly how this works.
      </RNText>
      <RNText style={{ color: c.secondaryLabel, fontSize: 13 }}>Only 1 in 10 met on an app. Zikoko State of Love 2026</RNText>
    </View>
  );
}

/** The last row: a spinner while the plan is put together, then a tick. */
export function Making({ ready }: { ready: boolean }) {
  const { c } = usePage();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.set(ready || reduce ? withTiming(1, { duration: DUR.fast }) : withRepeat(withTiming(0.45, { duration: 620 }), -1, true));
  }, [ready, reduce, pulse]);
  const shimmer = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(260).easing(EASE_IN)} style={{ height: 52, flexDirection: 'row', alignItems: 'center', gap: 12 }} accessibilityLiveRegion="polite">
      <View style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}>
        {ready ? (
          <Animated.View entering={reduce ? undefined : ZoomIn.duration(DUR.base).easing(EASE_IN)}><Icon name="checkCircle" size={22} color={c.green} /></Animated.View>
        ) : (
          <ActivityIndicator size="small" color={c.tint} />
        )}
      </View>
      <Animated.View key={ready ? 'ready' : 'making'} entering={reduce ? undefined : FadeIn.duration(DUR.base)} style={shimmer}>
        <RNText maxFontSizeMultiplier={1.2} style={{ color: c.label, fontSize: 18, fontWeight: '700', letterSpacing: -0.45 }}>{ready ? 'Your plan is ready' : 'Putting your plan together'}</RNText>
      </Animated.View>
    </Animated.View>
  );
}

/* ─────────────────────────── Your plan ─────────────────────────── */

export function Plan({ lines, friend }: { lines: PlanLine[]; friend: boolean }) {
  const { c } = usePage();
  const reduce = useReducedMotion();
  return (
    <View style={{ gap: 28 }}>
      <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(120).easing(EASE_IN)}>
        <RNText accessibilityRole="header" maxFontSizeMultiplier={1.3} style={{ color: c.label, fontSize: 36, lineHeight: 40, fontWeight: '700', letterSpacing: -1.4 }}>
          {friend ? 'Here’s how you’ll help ' : 'Here’s how we’ll find '}
          <RNText style={{ color: c.tint }}>{friend ? 'your people' : 'your person'}</RNText>
        </RNText>
      </Animated.View>
      <View style={{ gap: 20 }}>
        {lines.map((l, i) => (
          <Animated.View key={l.title} entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(260 + i * 90).easing(EASE_IN)} style={{ flexDirection: 'row', gap: 16 }}>
            <RNText style={{ width: 20, color: c.tint, fontSize: 19, lineHeight: 24, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{i + 1}</RNText>
            <View style={{ flex: 1, gap: 2 }}>
              <RNText maxFontSizeMultiplier={1.3} style={{ color: c.label, fontSize: 19, lineHeight: 24, fontWeight: '600', letterSpacing: -0.5 }}>{l.title}</RNText>
              <RNText maxFontSizeMultiplier={1.3} style={{ color: c.secondaryLabel, fontSize: 15, lineHeight: 20, letterSpacing: -0.2 }}>{l.detail}</RNText>
            </View>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

/** The one button that sits on the glow: white, so it reads on coral. */
export function GlowButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ height: 58, borderRadius: 29, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <RNText maxFontSizeMultiplier={1.3} style={{ color: '#111114', fontSize: 17, fontWeight: '700', letterSpacing: -0.4 }}>{title}</RNText>
    </Pressable>
  );
}

export const goodbye = (reduce: boolean) => (reduce ? undefined : FadeOut.duration(exitMs(DUR.slow)));
