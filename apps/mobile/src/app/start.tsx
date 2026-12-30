import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, Text as RNText, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthButton } from '@/features/auth-ui';
import { planFor, questionsFor, replyFor, saveAnswers, type Answers, type PlanLine, type Question } from '@/features/start-flow';
import { ForceScheme } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN, exitMs, stagger } from '@/ui/motion';
import { haptic } from '@/ui/primitives';

/**
 * Before sign-up (ADR 0082), as a conversation: Alárinà ("matchmaker") explains how it works, asks
 * one question at a time, answers what you said, and ends with your plan. You tap a reply; it
 * lands on the right in coral. Dark, over a warm blur, like the welcome video before it.
 */

const PEOPLE = {
  adaeze: require('../../assets/images/people/w-adaeze.jpg'),
  tunde: require('../../assets/images/people/m-tunde.jpg'),
  kemi: require('../../assets/images/people/w-kemi.jpg'),
};
const WALL = require('../../assets/images/words/warm-blur.jpg');

const CORAL = '#FF4F55';
const INK = '#0A0A0D';
const BUBBLE = 'rgba(255,255,255,0.11)';
const HAIR = 'rgba(255,255,255,0.16)';
const W70 = 'rgba(255,255,255,0.7)';
const W50 = 'rgba(255,255,255,0.5)';

type Msg =
  | { id: number; from: 'her'; text: string; big?: boolean; hint?: string }
  | { id: number; from: 'me'; text: string }
  | { id: number; from: 'her'; card: 'how' }
  | { id: number; from: 'her'; plan: PlanLine[] };
type Said = { from: 'her'; text: string; big?: boolean; hint?: string } | { from: 'her'; card: 'how' } | { from: 'her'; plan: PlanLine[] };

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export default function Start() {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const alive = useRef(true);
  const nextId = useRef(0);
  const [log, setLog] = useState<Msg[]>([]);
  const [typing, setTyping] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  /** The question waiting for your reply, or 'done' once the plan is out. */
  const [asking, setAsking] = useState<Question | 'done' | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** She types, then each line lands, one after another, like a friend texting. */
  const say = useCallback(
    async (lines: Said[]) => {
      for (const line of lines) {
        if (!alive.current) return;
        setTyping(true);
        const length = 'text' in line ? line.text.length : 60;
        await wait(reduce ? 120 : Math.min(1100, 380 + length * 11));
        if (!alive.current) return;
        setTyping(false);
        setLog((l) => [...l, { ...line, id: nextId.current++ }]);
        await wait(reduce ? 60 : 260);
      }
    },
    [reduce],
  );

  const ask = useCallback(
    async (q: Question) => {
      await say([{ from: 'her', text: q.title, big: true, hint: q.hint }]);
      if (alive.current) setAsking(q);
    },
    [say],
  );

  // Hello, how it works, then the first question.
  useEffect(() => {
    void (async () => {
      await wait(reduce ? 0 : 350);
      await say([
        { from: 'her', text: 'Hi, I’m Alárinà. It means matchmaker.' },
        { from: 'her', card: 'how' },
        { from: 'her', text: 'A few quick questions, then I’ll show you your plan.' },
      ]);
      const first = questionsFor({})[0];
      if (first) await ask(first);
    })();
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function answer(q: Question, keys: string[]) {
    if (!keys.length) return;
    haptic.impact();
    const labels = q.choices.filter((c) => keys.includes(c.key)).map((c) => c.label);
    const next = { ...answers, [q.key]: keys };
    setAnswers(next);
    setAsking(null);
    setPicked([]);
    setLog((l) => [...l, { id: nextId.current++, from: 'me', text: labels.join(', ') }]);
    await wait(reduce ? 0 : 300);
    const reply = replyFor(q, keys);
    if (reply) await say([{ from: 'her', text: reply }]);
    const list = questionsFor(next);
    const after = list[list.findIndex((x) => x.key === q.key) + 1];
    if (after) return ask(after);
    const friend = next.for?.[0] === 'friend';
    await say([
      { from: 'her', text: friend ? 'That’s everything. Here’s how you’ll help your people.' : 'That’s everything. Here’s how we’ll find your person.' },
      { from: 'her', plan: planFor(next) },
    ]);
    if (alive.current) {
      haptic.success();
      setAsking('done');
    }
  }

  async function finish() {
    await saveAnswers(answers);
    router.replace({ pathname: '/sign-in', params: { ready: '1' } });
  }

  function tap(q: Question, key: string) {
    if (!q.multi) return void answer(q, [key]);
    haptic.tap();
    const max = q.multi;
    setPicked((cur) => {
      if (cur.includes(key)) return cur.filter((k) => k !== key);
      if (key === 'none') return ['none'];
      const without = cur.filter((k) => k !== 'none');
      return without.length >= max ? without : [...without, key];
    });
  }

  const list = questionsFor(answers);
  const progress = asking === 'done' ? 1 : list.length ? list.filter((q) => answers[q.key]).length / list.length : 0;

  return (
    <ForceScheme scheme="dark">
      <View style={{ flex: 1, backgroundColor: INK }}>
        <StatusBar style="light" />
        <Image source={WALL} contentFit="cover" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.55 }} accessible={false} />
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,10,13,0.45)' }} />

        <Header top={insets.top} progress={progress} />

        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, gap: 6 }}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: !reduce })}
          showsVerticalScrollIndicator={false}
        >
          {log.map((m, i) => (
            <Line key={m.id} m={m} gapAbove={i > 0 && log[i - 1]!.from !== m.from} />
          ))}
          {typing ? <TypingDots /> : null}
        </ScrollView>

        <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 12, paddingTop: 6, minHeight: 72 }}>
          {asking === 'done' ? (
            <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).easing(EASE_IN)}>
              <AuthButton kind="white" title="Create My Account" arrow onPress={() => void finish()} />
            </Animated.View>
          ) : asking ? (
            <Replies key={asking.key} q={asking} picked={picked} onTap={(k) => tap(asking, k)} onSend={() => void answer(asking, picked)} />
          ) : null}
        </View>
      </View>
    </ForceScheme>
  );
}

/* ─────────────────────────── Header ─────────────────────────── */

function Header({ top, progress }: { top: number; progress: number }) {
  const reduce = useReducedMotion();
  const fill = useSharedValue(progress);
  useEffect(() => {
    fill.value = reduce ? progress : withTiming(progress, { duration: DUR.slow, easing: EASE_IN });
  }, [progress, reduce, fill]);
  const bar = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <BlurView intensity={40} tint="dark" style={{ paddingTop: top + 4 }}>
      <View style={{ height: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 }}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => ({ width: 34, height: 34, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
          <Icon name="back" size={18} color="#FFFFFF" />
        </Pressable>
        <Avatar size={36} />
        <View style={{ flex: 1 }}>
          <RNText style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700', letterSpacing: -0.3 }}>Alárinà</RNText>
          <RNText style={{ color: W50, fontSize: 12, marginTop: 1 }}>Your matchmaker</RNText>
        </View>
      </View>
      <View style={{ height: 2, backgroundColor: 'rgba(255,255,255,0.08)' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
        <Animated.View style={[{ height: 2, backgroundColor: CORAL }, bar]} />
      </View>
    </BlurView>
  );
}

/** Alárinà: a coral disc with her initial. */
function Avatar({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: CORAL, alignItems: 'center', justifyContent: 'center' }}>
      <RNText style={{ color: '#FFFFFF', fontWeight: '800', fontSize: size * 0.46, letterSpacing: -0.5 }}>A</RNText>
    </View>
  );
}

/* ─────────────────────────── Messages ─────────────────────────── */

function Line({ m, gapAbove }: { m: Msg; gapAbove: boolean }) {
  const reduce = useReducedMotion();
  const enter = reduce ? undefined : FadeInDown.duration(DUR.base).easing(EASE_IN);
  return (
    <Animated.View entering={enter} style={{ marginTop: gapAbove ? 10 : 0 }}>
      {m.from === 'me' ? (
        <View style={{ alignSelf: 'flex-end', maxWidth: '80%', backgroundColor: CORAL, borderRadius: 22, borderBottomRightRadius: 7, borderCurve: 'continuous', paddingHorizontal: 15, paddingVertical: 10 }}>
          <RNText style={{ color: '#FFFFFF', fontSize: 16.5, lineHeight: 22, fontWeight: '600', letterSpacing: -0.25 }}>{m.text}</RNText>
        </View>
      ) : 'card' in m ? (
        <Her wide>
          <HowCard />
        </Her>
      ) : 'plan' in m ? (
        <Her wide>
          <PlanCard lines={m.plan} />
        </Her>
      ) : (
        <Her>
          <RNText style={m.big ? { color: '#FFFFFF', fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.6 } : { color: '#FFFFFF', fontSize: 16.5, lineHeight: 22, letterSpacing: -0.25 }}>{m.text}</RNText>
          {m.big && m.hint ? <RNText style={{ color: W50, fontSize: 13.5, marginTop: 4 }}>{m.hint}</RNText> : null}
        </Her>
      )}
    </Animated.View>
  );
}

/** Her bubble, on the left: frosted glass over the warm wall. */
function Her({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <View style={{ alignSelf: 'flex-start', maxWidth: wide ? '88%' : '82%', borderRadius: 22, borderBottomLeftRadius: 7, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: BUBBLE, borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.08)' }}>
      <BlurView intensity={30} tint="dark" style={{ paddingHorizontal: wide ? 12 : 15, paddingVertical: wide ? 12 : 10 }}>
        {children}
      </BlurView>
    </View>
  );
}

function TypingDots() {
  return (
    <Animated.View entering={FadeIn.duration(DUR.fast)} exiting={FadeOut.duration(exitMs(DUR.fast))} style={{ alignSelf: 'flex-start', marginTop: 4, flexDirection: 'row', gap: 5, paddingHorizontal: 16, height: 40, alignItems: 'center', borderRadius: 20, borderBottomLeftRadius: 7, backgroundColor: BUBBLE }}>
      {[0, 1, 2].map((i) => (
        <Bounce key={i} i={i} />
      ))}
    </Animated.View>
  );
}

function Bounce({ i }: { i: number }) {
  const reduce = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    v.value = withDelay(i * 140, withRepeat(withTiming(1, { duration: 360, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [i, reduce, v]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + v.value * 0.65, transform: [{ translateY: -v.value * 3 }] }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: W70 }, style]} />;
}

/** How it works, in one picture: two people who fit, matched through the friend who knows them. */
function HowCard() {
  const reduce = useReducedMotion();
  const photo = { width: 96, height: 124, borderRadius: 18, borderCurve: 'continuous' as const, overflow: 'hidden' as const };
  return (
    <View style={{ width: 252, gap: 12 }}>
      <View style={{ height: 150, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(120).easing(EASE_IN)} style={[photo, { transform: [{ rotate: '-5deg' }] }]}>
            <Image source={PEOPLE.adaeze} contentFit="cover" style={{ flex: 1 }} accessible={false} />
            <Tag text="Wants marriage" />
          </Animated.View>
          <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(220).easing(EASE_IN)} style={[photo, { transform: [{ rotate: '5deg' }] }]}>
            <Image source={PEOPLE.tunde} contentFit="cover" style={{ flex: 1 }} accessible={false} />
            <Tag text="Wants marriage" />
          </Animated.View>
        </View>
        <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.slow).delay(520)} style={{ position: 'absolute', bottom: -2, flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingLeft: 3, paddingRight: 11, borderRadius: 15, backgroundColor: '#FFFFFF' }}>
          <Image source={PEOPLE.kemi} contentFit="cover" style={{ width: 24, height: 24, borderRadius: 12 }} accessible={false} />
          <RNText style={{ color: INK, fontSize: 12.5, fontWeight: '700', letterSpacing: -0.2 }}>Matched through Kemi</RNText>
        </Animated.View>
      </View>
      <RNText style={{ color: '#FFFFFF', fontSize: 15.5, lineHeight: 21, letterSpacing: -0.2, paddingHorizontal: 3 }}>
        Here, friends vouch for each other. You meet people who want what you want, through someone you both trust.
      </RNText>
    </View>
  );
}

function Tag({ text }: { text: string }) {
  return (
    <View style={{ position: 'absolute', top: 7, left: 7, height: 19, paddingHorizontal: 7, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.9)', justifyContent: 'center' }}>
      <RNText style={{ color: INK, fontSize: 9.5, fontWeight: '700' }}>{text}</RNText>
    </View>
  );
}

/** Your plan, as a card in the chat: only lines that follow from what you said. */
function PlanCard({ lines }: { lines: PlanLine[] }) {
  const reduce = useReducedMotion();
  return (
    <View style={{ width: 268, paddingHorizontal: 4 }}>
      <RNText style={{ color: CORAL, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.2, marginBottom: 2 }}>Your plan</RNText>
      {lines.map((l, i) => (
        <Animated.View
          key={l.title}
          entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(200 + i * 140).easing(EASE_IN)}
          style={{ flexDirection: 'row', gap: 12, paddingVertical: 11, borderBottomWidth: i < lines.length - 1 ? 0.5 : 0, borderBottomColor: HAIR }}
        >
          <RNText style={{ width: 20, color: CORAL, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{String(i + 1).padStart(2, '0')}</RNText>
          <View style={{ flex: 1, gap: 2 }}>
            <RNText style={{ color: '#FFFFFF', fontSize: 15.5, fontWeight: '700', letterSpacing: -0.3 }}>{l.title}</RNText>
            <RNText style={{ color: W50, fontSize: 13 }}>{l.detail}</RNText>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/* ─────────────────────────── Your replies ─────────────────────────── */

/** Quick replies, right-aligned like the next thing you'd send. Pick several where it says so. */
function Replies({ q, picked, onTap, onSend }: { q: Question; picked: string[]; onTap: (key: string) => void; onSend: () => void }) {
  const reduce = useReducedMotion();
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }} accessibilityRole={q.multi ? undefined : 'radiogroup'}>
        {q.choices.map((ch, i) => {
          const on = picked.includes(ch.key);
          return (
            <Animated.View key={ch.key} entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(stagger(i)).easing(EASE_IN)}>
              <Pressable
                onPress={() => onTap(ch.key)}
                accessibilityRole={q.multi ? 'checkbox' : 'button'}
                accessibilityState={q.multi ? { checked: on } : undefined}
                style={({ pressed }) => ({
                  height: 42,
                  paddingHorizontal: 16,
                  borderRadius: 21,
                  borderCurve: 'continuous',
                  borderWidth: 1,
                  borderColor: on ? CORAL : HAIR,
                  backgroundColor: on ? CORAL : pressed ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)',
                  justifyContent: 'center',
                  transform: [{ scale: pressed ? 0.96 : 1 }],
                })}
              >
                <RNText style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600', letterSpacing: -0.25 }}>{ch.label}</RNText>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
      {q.multi ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.base).delay(stagger(q.choices.length))}>
          <AuthButton kind="white" title={picked.length ? 'Send' : 'Pick any that fit'} disabled={!picked.length} onPress={onSend} />
        </Animated.View>
      ) : null}
    </View>
  );
}
