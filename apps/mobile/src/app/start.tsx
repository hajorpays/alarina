import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text as RNText, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  interpolate,
  SlideInRight,
  SlideOutLeft,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { planFor, questionsFor, replyFor, saveAnswers, type Answers, type Art, type Question } from '@/features/start-flow';
import { useScreen } from '@/lib/screen';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN, exitMs, stagger } from '@/ui/motion';
import { Button, haptic } from '@/ui/primitives';
import { radius } from '@/theme/tokens';

/**
 * Before sign-up (ADR 0082): how it works, then one question per screen, then their plan.
 * Editorial: a small line drawing that draws itself in, a heavy tight headline with its last words
 * in coral, answers as chips, a one-line reply, the app's coral button. Follows light and dark.
 */

const PEOPLE = {
  adaeze: require('../../assets/images/people/w-adaeze.jpg'),
  tunde: require('../../assets/images/people/m-tunde.jpg'),
  kemi: require('../../assets/images/people/w-kemi.jpg'),
};
const PAD = 24;

export default function Start() {
  const c = useColors();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [answers, setAnswers] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const questions = useMemo(() => questionsFor(answers), [answers]);
  // 0: how it works · 1..n: the questions · n + 1: the plan.
  const last = questions.length + 1;
  const q = step >= 1 && step <= questions.length ? questions[step - 1]! : null;
  const picked = q ? (answers[q.key] ?? []) : [];

  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(to);
  };
  const back = () => (step === 0 ? router.back() : go(step - 1));
  function pick(question: Question, key: string) {
    haptic.tap();
    setAnswers((a) => {
      const cur = a[question.key] ?? [];
      if (!question.multi) return { ...a, [question.key]: [key] };
      if (cur.includes(key)) return { ...a, [question.key]: cur.filter((k) => k !== key) };
      if (key === 'none') return { ...a, [question.key]: ['none'] };
      const without = cur.filter((k) => k !== 'none');
      return { ...a, [question.key]: without.length >= question.multi ? without : [...without, key] };
    });
  }
  async function finish() {
    haptic.success();
    await saveAnswers(answers);
    router.replace({ pathname: '/sign-in', params: { ready: '1' } });
  }

  const enter = reduce ? undefined : (dir > 0 ? SlideInRight : FadeIn).duration(DUR.slow).easing(EASE_IN);
  const leave = reduce ? undefined : (dir > 0 ? SlideOutLeft : FadeOut).duration(exitMs(DUR.slow));
  const ready = step === 0 || step === last || picked.length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top + 6 }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <TopBar step={step} total={last} onBack={back} />

      <Animated.View key={`${step}-${q?.key ?? ''}`} entering={enter} exiting={leave} style={{ flex: 1 }}>
        {step === 0 ? <HowItWorks /> : q ? <QuestionView q={q} picked={picked} onPick={(k) => pick(q, k)} /> : <PlanView answers={answers} />}
      </Animated.View>

      <View style={{ paddingHorizontal: PAD, paddingBottom: insets.bottom + 12, paddingTop: 10 }}>
        <Button
          title={step === 0 ? 'Get Started' : step === last ? 'Create My Account' : 'Continue'}
          size="large"
          disabled={!ready}
          onPress={() => (step === last ? void finish() : go(step + 1))}
        />
      </View>
    </View>
  );
}

/* ─────────────────────────── Chrome ─────────────────────────── */

/** Back, and a quiet "03 / 09" counter. */
function TopBar({ step, total, onBack }: { step: number; total: number; onBack: () => void }) {
  const c = useColors();
  return (
    <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: PAD - 8, paddingRight: PAD }}>
      <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => ({ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
        <Icon name="back" size={18} color={c.label} />
      </Pressable>
      {step > 0 ? (
        <RNText accessibilityLabel={`Step ${step} of ${total}`} style={{ fontSize: 13, fontWeight: '700', letterSpacing: 0.4, fontVariant: ['tabular-nums'], color: c.tertiaryLabel }}>
          <RNText style={{ color: c.label }}>{String(step).padStart(2, '0')}</RNText>
          {` / ${String(total).padStart(2, '0')}`}
        </RNText>
      ) : null}
    </View>
  );
}

/** A heavy, tight headline with its last words in coral. */
function Headline({ text, accent, size = 36 }: { text: string; accent?: string; size?: number }) {
  const c = useColors();
  const i = accent ? text.lastIndexOf(accent) : -1;
  const head = i >= 0 ? text.slice(0, i) : text;
  const tail = i >= 0 ? text.slice(i) : '';
  return (
    <RNText accessibilityRole="header" maxFontSizeMultiplier={1.25} style={{ color: c.label, fontSize: size, lineHeight: Math.round(size * 1.05), fontWeight: '800', letterSpacing: -size * 0.045 }}>
      {head}
      {tail ? <RNText style={{ color: c.tint }}>{tail}</RNText> : null}
    </RNText>
  );
}

/* ─────────────────────────── A question ─────────────────────────── */

function QuestionView({ q, picked, onPick }: { q: Question; picked: string[]; onPick: (key: string) => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const reply = replyFor(q, picked);
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: PAD, paddingTop: 22, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
      <Drawing art={q.art} />
      <View style={{ marginTop: 22 }}>
        <Headline text={q.title} accent={q.accent} />
      </View>
      {q.hint ? <RNText style={{ color: c.secondaryLabel, fontSize: 15, marginTop: 10, letterSpacing: -0.2 }}>{q.hint}</RNText> : null}
      <View style={{ marginTop: 26, flexDirection: 'row', flexWrap: 'wrap', gap: 9 }} accessibilityRole={q.multi ? undefined : 'radiogroup'}>
        {q.choices.map((ch, i) => (
          <Animated.View key={ch.key} entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(140 + stagger(i)).easing(EASE_IN)}>
            <Chip label={ch.label} on={picked.includes(ch.key)} multi={!!q.multi} onPress={() => onPick(ch.key)} />
          </Animated.View>
        ))}
      </View>
      <View style={{ flex: 1, minHeight: 24 }} />
      {reply ? (
        // Keyed on the words: a new reply replaces the old one, never stacks.
        <Animated.View key={reply} entering={reduce ? undefined : FadeInDown.duration(DUR.base).easing(EASE_IN)} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ width: 2, borderRadius: 1, backgroundColor: c.tint }} />
          <RNText style={{ flex: 1, color: c.label, fontSize: 16, lineHeight: 22, letterSpacing: -0.25 }}>{reply}</RNText>
        </Animated.View>
      ) : null}
    </ScrollView>
  );
}

/** An answer chip: hairline when off, solid coral when picked. */
function Chip({ label, on, multi, onPress }: { label: string; on: boolean; multi: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: on } : { selected: on }}
      style={({ pressed }) => ({
        height: 46,
        paddingHorizontal: 19,
        borderRadius: radius.capsule,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: on ? c.tint : c.separator,
        backgroundColor: on ? c.tint : pressed ? c.surfacePressed : c.surface,
        justifyContent: 'center',
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <RNText style={{ color: on ? c.onTint : c.label, fontSize: 15.5, fontWeight: '600', letterSpacing: -0.3 }}>{label}</RNText>
    </Pressable>
  );
}

/* ─────────────────────────── The small drawings ─────────────────────────── */

const APath = Animated.createAnimatedComponent(Path);
type Tone = 'ink' | 'dim' | 'coral';
interface Stroke {
  d: string;
  /** About as long as the line (longer is fine): how far the pen travels. */
  len: number;
  tone: Tone;
  dotted?: boolean;
}
const ring = (cx: number, cy: number, r: number): Stroke['d'] => `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`;
const around = (r: number) => Math.ceil(2 * Math.PI * r) + 2;

/** 132 × 72, one idea each; the coral part is what we do for you. */
const DRAWINGS: Record<Art, { strokes: Stroke[]; dot?: [number, number] }> = {
  // You, and the friend you're here for.
  for: { strokes: [{ d: ring(48, 36, 22), len: around(22), tone: 'ink' }, { d: ring(84, 36, 22), len: around(22), tone: 'coral' }] },
  // One road that splits: the clear one is yours.
  looking: {
    strokes: [
      { d: 'M 6 50 H 50 C 68 50 70 60 90 60 H 120', len: 130, tone: 'dim' },
      { d: 'M 6 50 H 50 C 70 50 72 18 94 18 H 120', len: 140, tone: 'coral' },
    ],
    dot: [124, 18],
  },
  // A tangle that comes out as one clear line.
  lately: {
    strokes: [
      { d: 'M 6 40 C 16 40 20 20 30 22 C 42 24 28 56 40 54 C 50 52 50 38 56 38', len: 110, tone: 'dim' },
      { d: 'M 56 38 C 58 44 64 44 70 40', len: 20, tone: 'ink' },
      { d: 'M 70 40 H 118', len: 50, tone: 'coral' },
    ],
    dot: [124, 40],
  },
  // A home with the door open, and two at the door.
  introduce: {
    strokes: [
      { d: 'M 34 68 V 32 L 66 8 L 98 32 V 68', len: 160, tone: 'ink' },
      { d: 'M 22 68 H 110', len: 90, tone: 'dim' },
      { d: 'M 56 68 V 52 A 10 10 0 0 1 76 52 V 68', len: 70, tone: 'ink' },
      { d: ring(61.5, 60, 3.5), len: around(3.5), tone: 'ink' },
      { d: ring(70.5, 60, 3.5), len: around(3.5), tone: 'coral' },
    ],
  },
  // Circles that overlap: friends of friends.
  meet: {
    strokes: [
      { d: ring(50, 28, 19), len: around(19), tone: 'dim' },
      { d: ring(82, 28, 19), len: around(19), tone: 'dim' },
      { d: ring(66, 48, 19), len: around(19), tone: 'coral' },
    ],
  },
  // A shield, with the tick in coral.
  safe: {
    strokes: [
      { d: 'M 66 4 L 94 14 V 34 C 94 52 82 62 66 68 C 50 62 38 52 38 34 V 14 Z', len: 190, tone: 'ink' },
      { d: 'M 54 36 L 63 45 L 79 27', len: 40, tone: 'coral' },
    ],
  },
  // What sits at the centre.
  matters: {
    strokes: [
      { d: ring(66, 36, 32), len: around(32), tone: 'dim' },
      { d: ring(66, 36, 20), len: around(20), tone: 'ink' },
      { d: ring(66, 36, 8), len: around(8), tone: 'coral' },
    ],
  },
  // The friend between you and someone new.
  knows: {
    strokes: [
      { d: ring(22, 52, 12), len: around(12), tone: 'ink' },
      { d: 'M 34 48 C 44 16 88 16 98 48', len: 90, tone: 'dim', dotted: true },
      { d: ring(66, 22, 8), len: around(8), tone: 'ink' },
      { d: ring(110, 52, 12), len: around(12), tone: 'coral' },
    ],
  },
};

function Drawing({ art }: { art: Art }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const { strokes, dot } = DRAWINGS[art];
  const color: Record<Tone, string> = { ink: c.label, dim: c.tertiaryLabel, coral: c.tint };
  // The coral line is drawn last, so it lands as the point of the picture.
  const order = [...strokes.filter((s) => s.tone !== 'coral'), ...strokes.filter((s) => s.tone === 'coral')];
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={132} height={72} viewBox="0 0 132 72">
        {order.map((s, i) => (
          <Pen key={i} stroke={s} color={color[s.tone]} delay={reduce ? 0 : 60 + i * 140} reduce={!!reduce} />
        ))}
        {dot ? <Dot at={dot} color={c.tint} delay={reduce ? 0 : 60 + order.length * 140} reduce={!!reduce} /> : null}
      </Svg>
    </View>
  );
}

/** One line, drawn in like a pen (dotted lines fade in instead). */
function Pen({ stroke, color, delay, reduce }: { stroke: Stroke; color: string; delay: number; reduce: boolean }) {
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => {
      p.value = withTiming(1, { duration: stroke.dotted ? DUR.slow : 520, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    }, delay);
    return () => clearTimeout(t);
  }, [delay, reduce, p, stroke.dotted]);
  const props = useAnimatedProps<{ strokeDashoffset: number; opacity: number }>(() =>
    stroke.dotted ? { strokeDashoffset: 0, opacity: p.value } : { strokeDashoffset: stroke.len * (1 - p.value), opacity: p.value > 0 ? 1 : 0 },
  );
  return (
    <APath
      d={stroke.d}
      stroke={color}
      strokeWidth={stroke.tone === 'coral' ? 2 : 1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      strokeDasharray={stroke.dotted ? [1, 6] : [stroke.len, stroke.len]}
      animatedProps={props}
    />
  );
}

const ACircle = Animated.createAnimatedComponent(Circle);
function Dot({ at, color, delay, reduce }: { at: [number, number]; color: string; delay: number; reduce: boolean }) {
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => (p.value = withTiming(1, { duration: DUR.base, easing: EASE_IN })), delay);
    return () => clearTimeout(t);
  }, [delay, reduce, p]);
  const props = useAnimatedProps(() => ({ r: 4 * p.value }));
  return <ACircle cx={at[0]} cy={at[1]} fill={color} animatedProps={props} />;
}

/* ─────────────────────────── Your plan ─────────────────────────── */

function PlanView({ answers }: { answers: Answers }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const lines = planFor(answers);
  const friend = answers.for?.[0] === 'friend';
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 22, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
      <RNText style={{ color: c.tint, fontSize: 13, fontWeight: '700', letterSpacing: 0.2, marginBottom: 12 }}>Made for you</RNText>
      <Headline text={friend ? 'How you’ll help your people' : 'How we’ll find your person'} accent={friend ? 'your people' : 'your person'} />
      <View style={{ marginTop: 26, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, paddingHorizontal: 18 }}>
        {lines.map((l, i) => (
          <Animated.View
            key={l.title}
            entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(200 + i * 140).easing(EASE_IN)}
            style={{ flexDirection: 'row', gap: 14, paddingVertical: 16, borderBottomWidth: i < lines.length - 1 ? 0.5 : 0, borderBottomColor: c.separator }}
          >
            <RNText style={{ width: 24, color: c.tint, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{String(i + 1).padStart(2, '0')}</RNText>
            <View style={{ flex: 1, gap: 3 }}>
              <RNText style={{ color: c.label, fontSize: 17, fontWeight: '700', letterSpacing: -0.35 }}>{l.title}</RNText>
              <RNText style={{ color: c.secondaryLabel, fontSize: 14, letterSpacing: -0.15 }}>{l.detail}</RNText>
            </View>
          </Animated.View>
        ))}
      </View>
    </ScrollView>
  );
}

/* ─────────────────────────── How it works ─────────────────────────── */

const SCENES = [
  { title: 'A friend vouches for you.', accent: 'vouches', sub: 'Someone who knows you says you’re real, and ready.' },
  { title: 'You meet people who fit.', accent: 'who fit.', sub: 'Same intentions, every hard rule. Nothing public.' },
  { title: 'Matched through people you trust.', accent: 'you trust.', sub: 'You both say yes first. Nobody ever sees a no.' },
  { title: 'Then it’s just you two.', accent: 'you two.', sub: 'A private chat, and a friend on standby for the date.' },
];
const SCENE_MS = 2600;

/** A short loop with fictional people (stock models): vouch → fit → matched → chat. */
function HowItWorks() {
  const c = useColors();
  const reduce = useReducedMotion();
  const { width } = useScreen();
  const [scene, setScene] = useState(reduce ? 2 : 0);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setScene((s) => (s + 1) % SCENES.length), SCENE_MS);
    return () => clearInterval(t);
  }, [reduce]);
  const s = SCENES[scene]!;
  return (
    <View style={{ flex: 1, paddingTop: 8 }}>
      <Stage scene={scene} width={Math.min(width, 440)} />
      <View style={{ flexDirection: 'row', gap: 5, paddingHorizontal: PAD, marginTop: 8 }} accessible={false}>
        {SCENES.map((_, i) => (
          <View key={i} style={{ width: i === scene ? 18 : 5, height: 5, borderRadius: 3, backgroundColor: i === scene ? c.label : c.separator }} />
        ))}
      </View>
      <Animated.View key={scene} entering={reduce ? undefined : FadeIn.duration(DUR.slow)} exiting={reduce ? undefined : FadeOut.duration(exitMs(DUR.base))} style={{ paddingHorizontal: PAD, marginTop: 22, gap: 10 }}>
        <Headline text={s.title} accent={s.accent} size={34} />
        <RNText style={{ color: c.secondaryLabel, fontSize: 16, lineHeight: 22, letterSpacing: -0.2 }}>{s.sub}</RNText>
      </Animated.View>
    </View>
  );
}

function Stage({ scene, width }: { scene: number; width: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const H = 300;
  const cardW = Math.round(Math.min(132, width * 0.34));
  const cardH = Math.round(cardW * 1.36);
  const off = Math.round(width * 0.2);
  const split = useSharedValue(scene >= 1 ? 1 : 0);
  useEffect(() => {
    const to = scene >= 1 ? 1 : 0;
    split.value = reduce ? to : withTiming(to, { duration: 520, easing: Easing.bezier(0.22, 1, 0.36, 1) });
  }, [scene, reduce, split]);
  const left = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(split.value, [0, 1], [0, -off]) }, { rotate: `${interpolate(split.value, [0, 1], [0, -6])}deg` }],
  }));
  const right = useAnimatedStyle(() => ({
    opacity: split.value,
    transform: [{ translateX: interpolate(split.value, [0, 1], [width * 0.6, off]) }, { rotate: `${interpolate(split.value, [0, 1], [12, 6])}deg` }],
  }));
  const top = 22;
  const card = { position: 'absolute' as const, top, left: (width - cardW) / 2, width: cardW, height: cardH, borderRadius: 26, borderCurve: 'continuous' as const, overflow: 'hidden' as const, backgroundColor: c.fill };
  const shadow = { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 22, shadowOffset: { width: 0, height: 14 }, elevation: 8 };
  return (
    <View style={{ height: H, width, alignSelf: 'center' }} accessible accessibilityLabel={SCENES[scene]!.title}>
      {/* The thread between them, once they're matched through a friend. */}
      {scene >= 2 ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.slow)} style={{ position: 'absolute', inset: 0 }} pointerEvents="none">
          <Svg width={width} height={H}>
            <Path
              d={`M ${width / 2 - off} ${top + cardH - 6} C ${width / 2 - off + 14} ${top + cardH + 58}, ${width / 2 - 30} ${top + cardH + 40}, ${width / 2} ${top + cardH + 40} C ${width / 2 + 30} ${top + cardH + 40}, ${width / 2 + off - 14} ${top + cardH + 58}, ${width / 2 + off} ${top + cardH - 6}`}
              stroke={c.tint}
              strokeWidth={2}
              strokeDasharray="1 7"
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
      ) : null}
      <Animated.View style={[card, shadow, left]}>
        <Image source={PEOPLE.adaeze} contentFit="cover" style={{ flex: 1 }} accessible={false} />
        <Name text="Adaeze" />
        {scene >= 1 ? <Tag text="Wants marriage" /> : null}
      </Animated.View>
      <Animated.View style={[card, shadow, right]}>
        <Image source={PEOPLE.tunde} contentFit="cover" style={{ flex: 1 }} accessible={false} />
        <Name text="Tunde" />
        {scene >= 1 ? <Tag text="Wants marriage" /> : null}
      </Animated.View>

      {/* Scene 1: Kemi vouches, beside Adaeze's card. */}
      {scene === 0 ? (
        <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(250).easing(EASE_IN)} exiting={reduce ? undefined : FadeOut.duration(exitMs(DUR.base))} style={{ position: 'absolute', top: top + cardH - 18, left: 0, right: 0, alignItems: 'center' }}>
          <Badge text="Kemi vouches for her" photo />
        </Animated.View>
      ) : null}
      {/* Scenes 3–4: matched through Kemi. */}
      {scene >= 2 ? (
        <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(150).easing(EASE_IN)} style={{ position: 'absolute', top: top + cardH + 20, left: 0, right: 0, alignItems: 'center', gap: 8 }}>
          <Avatar />
          {scene === 2 ? <Badge text="Matched through Kemi" dot /> : null}
        </Animated.View>
      ) : null}
      {scene === 3 ? (
        <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(120).easing(EASE_IN)} style={{ position: 'absolute', top: top + cardH + 72, left: 0, right: 0, alignItems: 'center' }}>
          <View style={{ backgroundColor: c.tint, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 9, maxWidth: width * 0.72 }}>
            <RNText style={{ color: '#FFFFFF', fontSize: 14.5, fontWeight: '500', letterSpacing: -0.2 }}>Hi Adaeze! Kemi says we’d get along.</RNText>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

function Name({ text }: { text: string }) {
  return (
    <RNText style={{ position: 'absolute', left: 12, bottom: 10, color: '#FFFFFF', fontSize: 16, fontWeight: '800', letterSpacing: -0.4, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 8 }}>{text}</RNText>
  );
}

function Tag({ text }: { text: string }) {
  return (
    <Animated.View entering={FadeIn.duration(DUR.base).delay(260)} style={{ position: 'absolute', top: 10, left: 10, height: 22, paddingHorizontal: 9, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.9)', justifyContent: 'center' }}>
      <RNText style={{ color: '#0B0B0F', fontSize: 10.5, fontWeight: '700' }}>{text}</RNText>
    </Animated.View>
  );
}

function Avatar() {
  const c = useColors();
  return (
    <View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 3, borderColor: c.background, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
      <Image source={PEOPLE.kemi} contentFit="cover" style={{ flex: 1 }} accessible={false} />
    </View>
  );
}

function Badge({ text, dot, photo }: { text: string; dot?: boolean; photo?: boolean }) {
  const c = useColors();
  return (
    <View style={{ height: 32, paddingLeft: photo ? 4 : 12, paddingRight: 13, borderRadius: 16, backgroundColor: c.label, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      {photo ? <Image source={PEOPLE.kemi} contentFit="cover" style={{ width: 24, height: 24, borderRadius: 12 }} accessible={false} /> : null}
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.tint }} /> : null}
      <RNText style={{ color: c.background, fontSize: 13, fontWeight: '600', letterSpacing: -0.2 }}>{text}</RNText>
    </View>
  );
}
