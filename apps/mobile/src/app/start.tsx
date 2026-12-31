import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming, ZoomIn } from 'react-native-reanimated';
import type { ContactChannels } from '@alarina/shared';
import { goalFor, pathFor, planFor, questionsFor, replyFor, saidBy, saveAnswers, type Answers, type PathStep, type PlanLine, type Question, type Said } from '@/features/start-flow';
import { api } from '@/lib/api';
import { Answer, MoveOn, Rise, Stage, useDissolve, WhiteButton } from '@/features/scene';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN } from '@/ui/motion';
import { Button, haptic } from '@/ui/primitives';

/**
 * Before sign-up (ADR 0082): your goal, a few questions, each answered back, then the ending:
 * everything you told us, our answer to it, and the path from today to your goal. Type and a
 * sheet throughout, no pictures. Tapping an answer moves on; a page that only says something has a button.
 * Answers stay on this phone.
 */
type Stop = 'hello' | 'heard' | 'plan' | 'path' | `ask:${string}` | `reply:${string}`;

export default function Start() {
  const [at, setAt] = useState<Stop>('hello');
  const [answers, setAnswers] = useState<Answers>({});
  const [picked, setPicked] = useState<string[]>([]);
  /** The question whose one answer was just tapped. */
  const [tapped, setTapped] = useState<string | null>(null);
  const { shown, veil } = useDissolve<Stop>(at);
  // Plus is only mentioned while it's really on offer (ADR 0065).
  const [plus, setPlus] = useState(false);
  useEffect(() => {
    api<ContactChannels>('/auth/channels')
      .then((ch) => setPlus(!!ch.plus))
      .catch(() => undefined);
  }, []);
  /** Every answer has been ticked off on the "We heard you" page. */
  const [heard, setHeard] = useState(false);

  const list = questionsFor(answers);
  const find = (s: Stop) => list.findIndex((q) => s === `ask:${q.key}` || s === `reply:${q.key}`);
  const index = find(at);
  const friend = answers.for?.[0] === 'friend';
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
    else {
      setHeard(false);
      setAt(friend ? 'plan' : 'heard'); // One answer isn't worth a list.
    }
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

  /** One step back; false when there's nothing before this. */
  const back = () => {
    setTapped(null);
    if (at === 'hello') return false;
    if (at === 'path') setAt('plan');
    else if (at === 'plan' && !friend) setAt('heard');
    else if (index < 0) ask(list.length - 1);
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

  const goal = goalFor(answers);
  const go = (to: Stop) => {
    haptic.tap();
    setAt(to);
  };
  const view = (): { over?: string; title: string; sub?: string; body?: React.ReactNode; foot?: React.ReactNode } => {
    if (shown === 'hello')
      return {
        title: 'Love finds you through your people.',
        sub: 'Tell us where you want to be. We’ll show you the way there.',
        foot: (
          <>
            <Button title="Let’s Go" onPress={() => ask(0)} />
            <WhiteButton title="I Have an Account" onPress={() => router.push('/sign-in?from=have' as Href)} />
          </>
        ),
      };
    if (shown === 'heard')
      return {
        title: 'We heard you. Every word.',
        body: <Heard said={saidBy(answers)} done={heard} onDone={() => setHeard(true)} />,
        foot: <Button title="Show Me What’s Inside" busy={!heard} onPress={() => go('plan')} />,
      };
    if (shown === 'plan')
      return {
        over: goal ?? undefined,
        title: friend ? 'Here’s how you’ll do it.' : 'You asked. We’re ready.',
        sub: friend ? undefined : 'Here’s our answer to what matters most to you.',
        body: <Plan lines={planFor(answers, plus)} />,
        foot: <Button title={friend ? 'See the Path' : 'See My Path'} onPress={() => go('path')} />,
      };
    if (shown === 'path')
      return {
        title: friend ? 'Their story starts with you.' : 'You’ve already started.',
        sub: friend ? 'You’re just the person to do it.' : 'Saying what you want is the hard part. You just did it.',
        body: <Path steps={pathFor(answers)} goal={goal ?? ''} friend={friend} />,
        foot: <Button title="Create My Account" onPress={() => void finish()} />,
      };
    if (!q) return { title: '' };
    if (shown.startsWith('reply:')) {
      return { over: q.key === 'looking' || q.key === 'story' ? undefined : (goal ?? undefined), title: replyFor(q, answers[q.key] ?? [], plus), foot: <Button title="Continue" onPress={onward} /> };
    }
    const chips = q.choices.length > 4;
    const on = at === shown ? picked : (answers[q.key] ?? []);
    const rule = !q.multi ? null : q.multi >= q.choices.length ? 'Pick Any' : `Pick Up to ${q.multi}`;
    return {
      over: q.key === 'for' || q.key === 'looking' || q.key === 'story' ? undefined : (goal ?? undefined),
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
        over={v.over}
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

/** Everything they told us, in their own words, ticked off one after another. */
function Heard({ said, done, onDone }: { said: Said[]; done: boolean; onDone: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [n, setN] = useState(done || reduce ? said.length : 0);
  const finished = useRef(onDone);
  useEffect(() => {
    finished.current = onDone;
  });
  useEffect(() => {
    if (n >= said.length) {
      if (!done) {
        haptic.success();
        finished.current();
      }
      return;
    }
    const t = setTimeout(() => {
      haptic.tap();
      setN(n + 1);
    }, n ? DUR.slow : DUR.morph + DUR.slow); // The first waits for the sheet to land.
    return () => clearTimeout(t);
  }, [n, said.length, done]);
  return (
    <View style={{ gap: 13 }}>
      {said.map((x, i) => {
        const on = i < n;
        return (
          <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }} accessible accessibilityLabel={`${x.label}: ${x.words}`}>
            <Icon name={x.icon} size={19} color={on ? c.tint : c.tertiaryLabel} />
            <View style={{ flex: 1, gap: 1, opacity: on ? 1 : 0.4 }}>
              <RNText maxFontSizeMultiplier={1.3} style={{ color: c.secondaryLabel, fontSize: 13.5, letterSpacing: -0.1 }}>{x.label}</RNText>
              <RNText maxFontSizeMultiplier={1.3} numberOfLines={2} style={{ color: c.label, fontSize: 16.5, lineHeight: 21, fontWeight: '600', letterSpacing: -0.35 }}>{x.words}</RNText>
            </View>
            <View style={{ width: 22, alignItems: 'center' }}>
              {on ? (
                <Animated.View entering={reduce ? undefined : ZoomIn.duration(DUR.base).easing(EASE_IN)}>
                  <Icon name="checkCircle" size={21} color={c.tint} />
                </Animated.View>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Their words, quietly, then our answer to them. */
function Plan({ lines }: { lines: PlanLine[] }) {
  const c = useColors();
  return (
    <View style={{ gap: 18 }}>
      {lines.map((l, i) => (
        <Rise key={l.title} i={i}>
          <View style={{ gap: 2 }}>
            {l.said ? <RNText maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ color: c.secondaryLabel, fontSize: 14, letterSpacing: -0.15 }}>{`“${l.said.replace(/[“”]/g, '')}”`}</RNText> : null}
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <RNText maxFontSizeMultiplier={1.3} style={{ flexShrink: 1, color: c.label, fontSize: 19, lineHeight: 25, fontWeight: '600', letterSpacing: -0.5 }}>{l.title}</RNText>
              {l.plus ? <RNText style={{ color: c.tint, fontSize: 13, fontWeight: '700' }}>Plus</RNText> : null}
            </View>
            <RNText maxFontSizeMultiplier={1.3} style={{ color: c.secondaryLabel, fontSize: 14.5, lineHeight: 19, letterSpacing: -0.15 }}>{l.detail}</RNText>
          </View>
        </Rise>
      ))}
    </View>
  );
}

const DOT = 14;

/** From today to their goal: a line that draws itself, the first step already done. */
function Path({ steps, goal, friend }: { steps: PathStep[]; goal: string; friend: boolean }) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <View>
      {steps.map((st, i) => (
        <View key={st.title} style={{ flexDirection: 'row', gap: 16 }}>
          <View style={{ width: 24, alignItems: 'center' }}>
            <View style={{ height: 24, justifyContent: 'center' }}>
              {i === 0 ? <Icon name="checkCircle" size={24} color={c.tint} /> : <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 2.5, borderColor: c.tint }} />}
            </View>
            <Draw i={i} />
          </View>
          <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.slow).delay(DUR.morph + i * DUR.base)} style={{ flex: 1, gap: 1, paddingBottom: 18 }}>
            <RNText maxFontSizeMultiplier={1.3} style={{ color: c.label, fontSize: 17, lineHeight: 23, fontWeight: '600', letterSpacing: -0.4 }}>{st.title}</RNText>
            <RNText maxFontSizeMultiplier={1.3} style={{ color: i === 0 ? c.tint : c.secondaryLabel, fontSize: 14.5, lineHeight: 19, fontWeight: i === 0 ? '600' : '400', letterSpacing: -0.15 }}>{st.detail}</RNText>
          </Animated.View>
        </View>
      ))}
      <Animated.View entering={reduce ? undefined : ZoomIn.duration(DUR.slow).delay(DUR.morph + steps.length * DUR.base).easing(EASE_IN)} style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={{ width: 24, alignItems: 'center' }}>
          <Icon name="heart" size={26} color={c.tint} />
        </View>
        <View style={{ flex: 1 }}>
          <RNText maxFontSizeMultiplier={1.3} style={{ color: c.secondaryLabel, fontSize: 14, letterSpacing: -0.15 }}>{friend ? 'What you’re here for' : 'Your goal'}</RNText>
          <RNText maxFontSizeMultiplier={1.2} style={{ color: c.tint, fontSize: 24, lineHeight: 29, fontWeight: '700', letterSpacing: -0.9 }}>{goal}</RNText>
        </View>
      </Animated.View>
    </View>
  );
}

/** One stretch of the path, drawn downwards after the one before it. */
function Draw({ i }: { i: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const t = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (!reduce) t.set(withDelay(DUR.morph + i * DUR.base, withTiming(1, { duration: DUR.base, easing: EASE_IN })));
  }, [i, reduce, t]);
  const style = useAnimatedStyle(() => ({ height: `${t.get() * 100}%` }));
  return (
    <View style={{ flex: 1, width: 2.5, marginVertical: 3, borderRadius: 2, backgroundColor: c.fill }}>
      <Animated.View style={[{ width: 2.5, borderRadius: 2, backgroundColor: c.tint, opacity: i === 0 ? 1 : 0.35 }, style]} />
    </View>
  );
}
