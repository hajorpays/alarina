import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';
import { planFor, questionsFor, replyFor, saveAnswers, type Answers, type PlanLine, type Question } from '@/features/start-flow';
import { Answer, Rise, Stage, useDissolve, WhiteButton } from '@/features/scene';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { poke } from '@/ui/mascot';
import { DUR, EASE_IN, EASE_MORPH } from '@/ui/motion';
import { Button, haptic } from '@/ui/primitives';

/**
 * Before sign-up (ADR 0082): Obi and Phebe say hello, ask a few questions from the edge of a sheet,
 * answer back, then hand over your plan. One scene throughout. Answers stay on this phone.
 */
type Stop = 'hello' | 'making' | 'ready' | 'plan' | `ask:${string}` | `reply:${string}`;

const BOTH = ['Obi', 'Phebe'] as const;

export default function Start() {
  const c = useColors();
  const reduce = useReducedMotion();
  const [at, setAt] = useState<Stop>('hello');
  const [answers, setAnswers] = useState<Answers>({});
  const [picked, setPicked] = useState<string[]>([]);
  const { shown, veil } = useDissolve<Stop>(at);
  /** A single tap shows as chosen for a moment, then answers. */
  const [pending, setPending] = useState<string | null>(null);

  const list = questionsFor(answers);
  const find = (s: Stop) => list.findIndex((q) => s === `ask:${q.key}` || s === `reply:${q.key}`);
  const index = find(at);
  const q = list[find(shown)];
  const replying = at.startsWith('reply:');
  const reply = replying && list[index] ? (replyFor(list[index], answers[list[index].key] ?? []) ?? '') : '';
  // The statistic is worth a longer look, and with reduced motion nothing moves by itself.
  const waits = at === 'reply:meet' || reduce;

  function ask(i: number) {
    setPending(null);
    const next = list[i];
    if (!next) return;
    setPicked(answers[next.key] ?? []);
    setAt(`ask:${next.key}`);
  }
  function onward() {
    haptic.tap();
    if (index + 1 < list.length) ask(index + 1);
    else setAt('making');
  }
  function answer(to: Question, keys: string[]) {
    if (!keys.length) return;
    setPending(null);
    haptic.impact();
    setAnswers((a) => ({ ...a, [to.key]: keys }));
    setAt(`reply:${to.key}`);
  }
  function tap(to: Question, key: string) {
    if (pending || replying) return; // Already answered; it's on its way.
    haptic.tap();
    if (!to.multi) {
      setPicked([key]);
      setPending(key);
      return;
    }
    const max = to.multi;
    setPicked((cur) => {
      if (cur.includes(key)) return cur.filter((x) => x !== key);
      if (key === 'none') return ['none'];
      const without = cur.filter((x) => x !== 'none');
      return without.length >= max ? without : [...without, key];
    });
  }

  // What happens by itself: a short reply moves on once there's been time to read it, and the plan
  // arrives.
  const next = useRef({ onward, answer });
  useEffect(() => {
    next.current = { onward, answer };
  });
  const asking = index >= 0 && !replying ? list[index] : undefined;
  useEffect(() => {
    if (!pending || !asking) return;
    const t = setTimeout(() => next.current.answer(asking, [pending]), reduce ? 0 : 240);
    return () => clearTimeout(t);
  }, [pending, asking, reduce]);
  const auto = replying && !waits;
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => next.current.onward(), Math.min(4600, 1700 + reply.length * 32));
    return () => clearTimeout(t);
  }, [auto, at, reply.length]);
  useEffect(() => {
    if (at !== 'making' && at !== 'ready') return;
    const t = setTimeout(
      () => {
        if (at === 'making') haptic.success();
        setAt(at === 'making' ? 'ready' : 'plan');
      },
      at === 'making' ? 2000 : 1300,
    );
    return () => clearTimeout(t);
  }, [at]);

  /** One step back; false when there's nothing before this. */
  const back = () => {
    setPending(null);
    if (at === 'hello') return false;
    if (index < 0) ask(list.length - 1);
    else if (replying) ask(index);
    else if (index > 0) ask(index - 1);
    else setAt('hello');
    return true;
  };
  const backRef = useRef(back);
  useEffect(() => {
    backRef.current = back;
  });
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => backRef.current());
    return () => sub.remove();
  }, []);

  async function finish() {
    await saveAnswers(answers);
    router.replace({ pathname: '/sign-in', params: { ready: '1' } });
  }

  const friend = answers.for?.[0] === 'friend';
  const view = (): { title: string; sub?: string; body?: React.ReactNode; foot?: React.ReactNode } => {
    if (shown === 'hello')
      return {
        title: 'Hello, we’re Obi and Phebe.',
        sub: 'Love finds you through your people. We help it along.',
        foot: (
          <>
            <Button title="Let’s Go" onPress={() => ask(0)} />
            <WhiteButton title="I Have an Account" onPress={() => router.replace('/sign-in')} />
          </>
        ),
      };
    if (shown === 'making' || shown === 'ready')
      return {
        title: shown === 'making' ? 'Putting your plan together…' : 'Your plan is ready.',
        foot: (
          <View style={{ height: 56, alignItems: 'center', justifyContent: 'center' }} accessibilityLiveRegion="polite">
            {shown === 'making' ? <Making /> : <Animated.View entering={reduce ? undefined : ZoomIn.duration(DUR.base).easing(EASE_IN)}><Icon name="checkCircle" size={34} color={c.tint} /></Animated.View>}
          </View>
        ),
      };
    if (shown === 'plan') return { title: friend ? 'Here’s how you’ll help your people.' : 'Here’s how we’ll find your person.', body: <Plan lines={planFor(answers)} />, foot: <Button title="Create My Account" onPress={() => void finish()} /> };
    if (!q) return { title: '' };
    if (shown.startsWith('reply:')) {
      const text = replyFor(q, answers[q.key] ?? []) ?? '';
      if (q.key === 'meet') return { title: 'You’re in good company.', body: <Stat />, foot: <Button title="Continue" onPress={onward} /> };
      return { title: text, foot: waits ? <Button title="Continue" onPress={onward} /> : <View style={{ height: 56 }} /> };
    }
    const chips = q.choices.length > 4;
    const on = at === shown ? picked : (answers[q.key] ?? []);
    const rule = !q.multi ? null : q.multi >= q.choices.length ? 'Pick Any' : `Pick Up to ${q.multi}`;
    return {
      title: q.title,
      sub: q.hint,
      body: (
        <View style={{ flexDirection: chips ? 'row' : 'column', flexWrap: chips ? 'wrap' : 'nowrap', gap: 8 }} accessibilityRole={q.multi ? undefined : 'radiogroup'}>
          {q.choices.map((ch, i) => (
            <Rise key={ch.key} i={i}>
              <Answer ch={ch} chip={chips} multi={!!q.multi} on={on.includes(ch.key)} onPress={() => tap(q, ch.key)} />
            </Rise>
          ))}
        </View>
      ),
      foot: rule ? <Button title={on.length ? 'Continue' : rule} disabled={!on.length} onPress={() => answer(q, picked)} /> : null,
    };
  };
  const v = view();
  const bars = at === 'hello' ? undefined : list.map((_, i) => (index < 0 || i < index || (i === index && replying) ? 1 : 0));

  return (
    <View style={{ flex: 1 }}>
      <Stage
        k={shown}
        veil={veil}
        title={v.title}
        sub={v.sub}
        who={BOTH}
        footer={v.foot}
        bars={bars}
        barsLabel={index >= 0 ? `Question ${index + 1} of ${list.length}` : undefined}
        onBack={() => {
          haptic.tap();
          if (back()) return;
          if (router.canGoBack()) router.back();
          else router.replace('/sign-in');
        }}
      >
        {v.body}
      </Stage>
      {auto && shown === at ? <Pressable onPress={onward} accessibilityRole="button" accessibilityLabel="Continue" style={[StyleSheet.absoluteFill, { top: 120 }]} /> : null}
    </View>
  );
}

/** The plan being put together: a line that fills. */
function Making() {
  const c = useColors();
  const w = useSharedValue(0);
  useEffect(() => {
    w.set(withTiming(1, { duration: 1900, easing: EASE_MORPH }));
    const hops = [500, 1300].map((ms) => setTimeout(poke, ms));
    return () => hops.forEach(clearTimeout);
  }, [w]);
  const style = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  return (
    <View style={{ width: 180, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: c.fill }}>
      <Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: c.tint }, style]} />
    </View>
  );
}

/** A real number, as big as it deserves (Zikoko State of Love 2026, 10,000+ people). */
function Stat() {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <View style={{ gap: 12 }}>
      <RNText maxFontSizeMultiplier={1.1} style={{ color: c.label, fontSize: 68, lineHeight: 72, fontWeight: '600', letterSpacing: -4 }}>
        4<RNText style={{ color: c.secondaryLabel, fontSize: 34, letterSpacing: -1.2 }}> in </RNText>10
      </RNText>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessible={false}>
        {Array.from({ length: 10 }, (_, i) => (
          <Animated.View key={i} entering={reduce ? undefined : ZoomIn.duration(DUR.base).delay(200 + i * 50).easing(EASE_IN)}>
            <Icon name="person" size={25} color={i < 4 ? c.tint : c.tertiaryLabel} />
          </Animated.View>
        ))}
      </View>
      <RNText maxFontSizeMultiplier={1.3} style={{ color: c.label, fontSize: 18, lineHeight: 24, fontWeight: '500', letterSpacing: -0.4 }}>
        Nigerians met their partner through friends or events. That’s exactly how this works.
      </RNText>
      <RNText style={{ color: c.secondaryLabel, fontSize: 13 }}>Only 1 in 10 met on an app. Zikoko State of Love 2026</RNText>
    </View>
  );
}

function Plan({ lines }: { lines: PlanLine[] }) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.base)} style={{ gap: 18 }}>
      {lines.map((l, i) => (
        <Rise key={l.title} i={i}>
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <RNText style={{ width: 20, color: c.tint, fontSize: 24, lineHeight: 27, fontWeight: '300', fontVariant: ['tabular-nums'] }}>{i + 1}</RNText>
            <View style={{ flex: 1, gap: 2 }}>
              <RNText maxFontSizeMultiplier={1.3} style={{ color: c.label, fontSize: 17.5, lineHeight: 23, fontWeight: '600', letterSpacing: -0.4 }}>{l.title}</RNText>
              <RNText maxFontSizeMultiplier={1.3} style={{ color: c.secondaryLabel, fontSize: 15, lineHeight: 20, letterSpacing: -0.2 }}>{l.detail}</RNText>
            </View>
          </View>
        </Rise>
      ))}
    </Animated.View>
  );
}
