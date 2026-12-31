import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { planFor, questionsFor, replyFor, saveAnswers, type Answers, type PlanLine, type Question } from '@/features/start-flow';
import { Answer, MoveOn, Rise, Stage, useDissolve, WhiteButton } from '@/features/scene';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN } from '@/ui/motion';
import { Button, haptic } from '@/ui/primitives';

/**
 * Before sign-up (ADR 0082): a few questions, each answered back, then your plan. Type and a
 * sheet throughout, no pictures. Tapping an answer moves on; a page that only says something has a button.
 * Answers stay on this phone.
 */
type Stop = 'hello' | 'making' | 'ready' | 'plan' | `ask:${string}` | `reply:${string}`;

export default function Start() {
  const [at, setAt] = useState<Stop>('hello');
  const [answers, setAnswers] = useState<Answers>({});
  const [picked, setPicked] = useState<string[]>([]);
  /** The question whose one answer was just tapped. */
  const [tapped, setTapped] = useState<string | null>(null);
  const { shown, veil } = useDissolve<Stop>(at);

  const list = questionsFor(answers);
  const find = (s: Stop) => list.findIndex((q) => s === `ask:${q.key}` || s === `reply:${q.key}`);
  const index = find(at);
  const q = list[find(shown)];
  const replying = at.startsWith('reply:');

  function ask(i: number) {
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
    setTapped(null);
    if (!keys.length) return;
    haptic.impact();
    setAnswers((a) => ({ ...a, [to.key]: keys }));
    setAt(`reply:${to.key}`);
  }
  function tap(to: Question, key: string) {
    if (at !== shown) return; // Already on its way.
    haptic.tap();
    if (!to.multi) {
      setPicked([key]);
      setTapped(to.key);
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

  // The one thing that happens by itself: the plan is ready.
  useEffect(() => {
    if (at !== 'making') return;
    const t = setTimeout(() => {
      haptic.success();
      setAt('ready');
    }, 1800);
    return () => clearTimeout(t);
  }, [at]);

  /** One step back; false when there's nothing before this. */
  const back = () => {
    setTapped(null);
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
    // Pushed, so Back returns to the plan with everything still picked.
    router.push('/sign-in?from=create' as Href);
  }

  const friend = answers.for?.[0] === 'friend';
  const view = (): { title: string; sub?: string; body?: React.ReactNode; foot?: React.ReactNode } => {
    if (shown === 'hello')
      return {
        title: 'Love finds you through your people.',
        sub: 'A few quick questions, then a plan made for you.',
        foot: (
          <>
            <Button title="Let’s Go" onPress={() => ask(0)} />
            <WhiteButton title="I Have an Account" onPress={() => router.push('/sign-in?from=have' as Href)} />
          </>
        ),
      };
    if (shown === 'making' || shown === 'ready')
      return {
        title: shown === 'making' ? 'Putting your plan together…' : 'Your plan is ready.',
        foot: <Button title="See My Plan" busy={shown === 'making'} onPress={() => setAt('plan')} />,
      };
    if (shown === 'plan') return { title: friend ? 'Here’s how you’ll help your people.' : 'Here’s how we’ll find your person.', body: <Plan lines={planFor(answers)} />, foot: <Button title="Create My Account" onPress={() => void finish()} /> };
    if (!q) return { title: '' };
    if (shown.startsWith('reply:')) {
      const text = replyFor(q, answers[q.key] ?? []) ?? '';
      if (q.key === 'meet') return { title: 'You’re in good company.', body: <Stat />, foot: <Button title="Continue" onPress={onward} /> };
      return { title: text, foot: <Button title="Continue" onPress={onward} /> };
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
      {q && tapped === q.key && at === shown ? <MoveOn go={() => answer(q, picked)} /> : null}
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
