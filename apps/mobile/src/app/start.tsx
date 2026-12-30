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
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { planFor, questionsFor, replyFor, saveAnswers, type Answers, type Question } from '@/features/start-flow';
import { useScreen } from '@/lib/screen';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN, exitMs, stagger } from '@/ui/motion';
import { haptic } from '@/ui/primitives';

/**
 * Before sign-up (ADR 0082): how it works, then one question per screen, then their plan.
 * Crisp on purpose: system type, heavy tight headlines, hairline rows that invert when picked,
 * one coral accent, a solid main button. No gradients, no sparkles.
 */

const PEOPLE = {
  adaeze: require('../../assets/images/people/w-adaeze.jpg'),
  tunde: require('../../assets/images/people/m-tunde.jpg'),
  kemi: require('../../assets/images/people/w-kemi.jpg'),
};
const CORAL = '#F2454B';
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
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top + 8 }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <TopBar step={step} total={questions.length} onBack={back} />

      <Animated.View key={`${step}-${q?.key ?? ''}`} entering={enter} exiting={leave} style={{ flex: 1 }}>
        {step === 0 ? (
          <HowItWorks />
        ) : q ? (
          <QuestionView q={q} picked={picked} onPick={(k) => pick(q, k)} />
        ) : (
          <PlanView answers={answers} />
        )}
      </Animated.View>

      <View style={{ paddingHorizontal: PAD, paddingBottom: insets.bottom + 12, paddingTop: 8 }}>
        <Cta
          title={step === 0 ? 'Get Started' : step === last ? 'Create My Account' : 'Continue'}
          disabled={!ready}
          onPress={() => (step === last ? void finish() : go(step + 1))}
        />
      </View>
    </View>
  );
}

/* ─────────────────────────── Chrome ─────────────────────────── */

function TopBar({ step, total, onBack }: { step: number; total: number; onBack: () => void }) {
  const c = useColors();
  return (
    <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD - 8, gap: 10 }}>
      <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => ({ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
        <Icon name="back" size={18} color={c.label} />
      </Pressable>
      {step > 0 ? (
        <View style={{ flex: 1, flexDirection: 'row', gap: 4, paddingRight: 8 }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total + 1, now: step }}>
          {Array.from({ length: total + 1 }, (_, i) => (
            <Segment key={i} on={i < step} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** One piece of the progress bar: fills left to right as you arrive. */
function Segment({ on }: { on: boolean }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const fill = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    fill.value = reduce ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: DUR.slow, easing: EASE_IN });
  }, [on, reduce, fill]);
  const style = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: c.separator, overflow: 'hidden' }}>
      <Animated.View style={[{ height: 3, borderRadius: 2, backgroundColor: c.label }, style]} />
    </View>
  );
}

function Cta({ title, disabled, onPress }: { title: string; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        haptic.impact();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({
        height: 56,
        borderRadius: 28,
        borderCurve: 'continuous',
        backgroundColor: c.label,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.25 : 1,
        transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
      })}
    >
      <RNText style={{ color: c.background, fontSize: 17, fontWeight: '600', letterSpacing: -0.3 }}>{title}</RNText>
    </Pressable>
  );
}

/** A heavy, tight headline with one word in coral. */
function Headline({ text, accent, size = 32 }: { text: string; accent?: string; size?: number }) {
  const c = useColors();
  const i = accent ? text.lastIndexOf(accent) : -1;
  const head = i >= 0 ? text.slice(0, i) : text;
  const tail = i >= 0 ? text.slice(i) : '';
  return (
    <RNText accessibilityRole="header" maxFontSizeMultiplier={1.25} style={{ color: c.label, fontSize: size, lineHeight: size * 1.06, fontWeight: '800', letterSpacing: -size * 0.042 }}>
      {head}
      {tail ? <RNText style={{ color: CORAL }}>{tail}</RNText> : null}
    </RNText>
  );
}

/* ─────────────────────────── A question ─────────────────────────── */

function QuestionView({ q, picked, onPick }: { q: Question; picked: string[]; onPick: (key: string) => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const reply = replyFor(q, picked);
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 28, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
      <Headline text={q.title} accent={q.accent} />
      {q.hint ? <RNText style={{ color: c.secondaryLabel, fontSize: 15, marginTop: 10, letterSpacing: -0.2 }}>{q.hint}</RNText> : null}
      <View style={{ marginTop: 26, gap: 8 }} accessibilityRole={q.multi ? undefined : 'radiogroup'}>
        {q.choices.map((ch, i) => (
          <Animated.View key={ch.key} entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(120 + stagger(i)).easing(EASE_IN)}>
            <Row label={ch.label} on={picked.includes(ch.key)} builtIn={!!ch.builtIn && picked.includes(ch.key)} multi={!!q.multi} onPress={() => onPick(ch.key)} />
          </Animated.View>
        ))}
      </View>
      {reply ? (
        // Keyed on the words: a new reply replaces the old one, never stacks.
        <Animated.View key={reply} entering={reduce ? undefined : FadeInDown.duration(DUR.base).easing(EASE_IN)} style={{ flexDirection: 'row', gap: 12, marginTop: 22 }}>
          <View style={{ width: 2, borderRadius: 1, backgroundColor: CORAL }} />
          <RNText style={{ flex: 1, color: c.label, fontSize: 15, lineHeight: 21, letterSpacing: -0.2 }}>{reply}</RNText>
        </Animated.View>
      ) : null}
    </ScrollView>
  );
}

/** An answer: a hairline row that inverts when picked. */
function Row({ label, on, builtIn, multi, onPress }: { label: string; on: boolean; builtIn: boolean; multi: boolean; onPress: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: on } : { selected: on }}
      style={({ pressed }) => ({
        minHeight: 56,
        paddingVertical: 14,
        paddingLeft: 18,
        paddingRight: 14,
        borderRadius: 16,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: on ? c.label : c.separator,
        backgroundColor: on ? c.label : pressed ? c.fill : 'transparent',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      <RNText style={{ flex: 1, color: on ? c.background : c.label, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 }}>{label}</RNText>
      {builtIn ? (
        <Animated.Text entering={reduce ? undefined : FadeIn.duration(DUR.fast)} style={{ color: '#34C77B', fontSize: 12, fontWeight: '700' }}>
          Built in
        </Animated.Text>
      ) : null}
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: multi ? 7 : 11,
          borderWidth: on ? 0 : 1.5,
          borderColor: c.tertiaryLabel,
          backgroundColor: on ? c.background : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {on ? <Icon name="check" size={12} color={c.label} weight="bold" /> : null}
      </View>
    </Pressable>
  );
}

/* ─────────────────────────── Your plan ─────────────────────────── */

function PlanView({ answers }: { answers: Answers }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const lines = planFor(answers);
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 28, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
      <RNText style={{ color: c.tertiaryLabel, fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 10 }}>Made for you</RNText>
      <Headline text={answers.for?.[0] === 'friend' ? 'How you’ll help your people' : 'How we’ll find your person'} accent={answers.for?.[0] === 'friend' ? 'your people' : 'your person'} />
      <View style={{ marginTop: 22 }}>
        {lines.map((l, i) => (
          <Animated.View
            key={l.title}
            entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(200 + i * 140).easing(EASE_IN)}
            style={{ flexDirection: 'row', gap: 14, paddingVertical: 16, borderBottomWidth: i < lines.length - 1 ? 0.5 : 0, borderBottomColor: c.separator }}
          >
            <RNText style={{ width: 22, color: CORAL, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{String(i + 1).padStart(2, '0')}</RNText>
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
              stroke={CORAL}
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
        {scene >= 1 ? <Chip text="Wants marriage" /> : null}
      </Animated.View>
      <Animated.View style={[card, shadow, right]}>
        <Image source={PEOPLE.tunde} contentFit="cover" style={{ flex: 1 }} accessible={false} />
        <Name text="Tunde" />
        {scene >= 1 ? <Chip text="Wants marriage" /> : null}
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
          <View style={{ backgroundColor: CORAL, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 9, maxWidth: width * 0.72 }}>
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

function Chip({ text }: { text: string }) {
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
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: CORAL }} /> : null}
      <RNText style={{ color: c.background, fontSize: 13, fontWeight: '600', letterSpacing: -0.2 }}>{text}</RNText>
    </View>
  );
}
