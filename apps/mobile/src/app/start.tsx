import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { answerLabel, planFor, questionsFor, replyFor, saveAnswers, type Answers, type Question } from '@/features/start-flow';
import { Ask, Glow, GLOW_H, GlowButton, goodbye, Making, PeopleWheel, Plan, Reply, ROW, Step, usePage } from '@/features/start-scenes';
import { useScreen } from '@/lib/screen';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN, EASE_MORPH } from '@/ui/motion';
import { haptic } from '@/ui/primitives';

/**
 * Before sign-up (ADR 0082): a hello, then the questions as one list of steps that open and fold
 * in place, then your plan. Nothing changes page: the coral glow sweeps, the list moves.
 * Answers stay on this phone.
 */
type Stage = 'hello' | 'steps' | 'making' | 'ready' | 'plan';

const SWEEP = Easing.bezier(0.5, 0, 0.15, 1);

export default function Start() {
  const { c, dark, page } = usePage();
  const insets = useSafeAreaInsets();
  const { height } = useScreen();
  const reduce = useReducedMotion();
  const [stage, setStage] = useState<Stage>('hello');
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [picked, setPicked] = useState<string[]>([]);
  /** Whether each step is showing Alárinà's reply rather than its question. */
  const [replied, setReplied] = useState<Record<string, boolean>>({});
  const [openH, setOpenH] = useState(300);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const list = questionsFor(answers);
  const q = list[Math.min(index, list.length - 1)]!;
  const replying = stage === 'steps' && !!replied[q.key];
  const waits = q.key === 'meet' || reduce;
  const reply = replyFor(q, answers[q.key] ?? []) ?? '';

  // How much of the list to keep around the open step, by how tall the phone is.
  const before = height < 720 ? 1 : 3;
  const after = height < 720 ? 0 : 2;
  const rows = Math.min(index, before) + Math.min(list.length - 1 - index, after);
  const bottomPad = Math.max(insets.bottom, 12) + 10;

  /* ───── The glow: under the hello, over the top of the steps, back under the plan ───── */
  const helloY = height * 0.34;
  const edge = Math.max(height * 0.2, Math.min(height * 0.5, height - bottomPad - openH - rows * ROW + 26));
  const stepsY = edge - height * GLOW_H;
  const planY = height - bottomPad - (height < 720 ? 150 : 270);
  const y = useSharedValue(helloY);
  useEffect(() => {
    const go = (to: number, duration: number, easing = EASE_MORPH) => withTiming(to, { duration: reduce ? 0 : duration, easing });
    if (stage === 'hello') y.set(go(helloY, DUR.sweep, SWEEP));
    // The first time, it crosses the whole screen; after that it only follows the list.
    else if (stage === 'steps') y.set(go(stepsY, y.get() > -height * 0.6 ? DUR.sweep : DUR.morph, y.get() > -height * 0.6 ? SWEEP : EASE_MORPH));
    else if (stage === 'making' || stage === 'ready') y.set(go(-height * (GLOW_H + 0.05), DUR.morph * 1.5));
    else y.set(withSequence(withTiming(height * 1.05, { duration: 0 }), withDelay(reduce ? 0 : 200, go(planY, DUR.sweep, SWEEP))));
  }, [stage, helloY, stepsY, planY, height, reduce, y]);
  const onGlow = stage === 'steps' && edge > height * 0.3;
  const chrome = onGlow ? '#FFFFFF' : c.label;

  /** The gathered list lifts off the bottom to the middle of the screen. */
  const lift = useSharedValue(0);
  const gathered = stage === 'making' || stage === 'ready';
  useEffect(() => {
    lift.set(withTiming(gathered ? Math.max(0, (height - list.length * ROW - 52) / 2 - bottomPad) : 0, { duration: reduce ? 0 : DUR.morph * 1.4, easing: EASE_MORPH }));
  }, [gathered, height, list.length, bottomPad, reduce, lift]);
  const lifted = useAnimatedStyle(() => ({ height: lift.get() }));

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);

  function open(i: number) {
    clear();
    const next = list[i];
    if (!next) return;
    setPicked(answers[next.key] ?? []);
    setReplied((r) => ({ ...r, [next.key]: false }));
    setIndex(i);
    setStage('steps');
  }

  function onward() {
    haptic.tap();
    clear();
    if (index + 1 < list.length) open(index + 1);
    else setStage('making');
  }

  function answer(at: Question, keys: string[]) {
    if (!keys.length) return;
    clear();
    haptic.impact();
    setAnswers((a) => ({ ...a, [at.key]: keys }));
    setReplied((r) => ({ ...r, [at.key]: true }));
  }

  function tap(at: Question, key: string) {
    if (timer.current) return; // Already answered; it's on its way.
    haptic.tap();
    if (!at.multi) {
      setPicked([key]);
      timer.current = setTimeout(() => answer(at, [key]), reduce ? 0 : 260);
      return;
    }
    const max = at.multi;
    setPicked((cur) => {
      if (cur.includes(key)) return cur.filter((x) => x !== key);
      if (key === 'none') return ['none'];
      const without = cur.filter((x) => x !== 'none');
      return without.length >= max ? without : [...without, key];
    });
  }

  // Things that happen by themselves: a short reply moves on once there's been time to read it
  // (never with reduced motion), and the plan arrives.
  const next = useRef(onward);
  useEffect(() => {
    next.current = onward;
  });
  const auto = replying && !waits;
  const readMs = Math.min(4200, 1300 + reply.length * 30);
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => next.current(), readMs);
    return () => clearTimeout(t);
  }, [auto, readMs, q.key]);
  useEffect(() => {
    if (stage !== 'making' && stage !== 'ready') return;
    const t = setTimeout(
      () => {
        if (stage === 'making') haptic.success();
        setStage(stage === 'making' ? 'ready' : 'plan');
      },
      stage === 'making' ? 1700 : 950,
    );
    return () => clearTimeout(t);
  }, [stage]);

  /** One step back; false when there's nothing before this. */
  const back = () => {
    clear();
    if (stage === 'hello') return false;
    if (stage !== 'steps') open(list.length - 1);
    else if (replying) open(index);
    else if (index > 0) open(index - 1);
    else setStage('hello');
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

  const enter = (delay: number) => (reduce ? undefined : FadeInDown.duration(DUR.slow).delay(delay).easing(EASE_IN));
  const friend = answers.for?.[0] === 'friend';
  const listed = stage === 'steps' || gathered;

  return (
    <View style={{ flex: 1, backgroundColor: page, overflow: 'hidden' }}>
      <StatusBar style={onGlow || dark ? 'light' : 'dark'} animated />
      <Glow y={y} hue={stage === 'steps' ? index : 0} />

      {stage === 'hello' ? (
        <Animated.View exiting={goodbye(reduce)} style={[StyleSheet.absoluteFill, { paddingHorizontal: 26, paddingTop: insets.top + 56, paddingBottom: bottomPad }]}>
          <View style={{ height: helloY - insets.top - 40, justifyContent: 'center' }}>
            <PeopleWheel />
          </View>
          <View style={{ flex: 1 }} />
          <Animated.View entering={enter(80)} style={{ gap: 14 }}>
            <RNText accessibilityRole="header" maxFontSizeMultiplier={1.2} style={{ color: '#FFFFFF', fontSize: 38, lineHeight: 41, fontWeight: '700', letterSpacing: -1.5 }}>
              Love finds you through your people
            </RNText>
            <RNText maxFontSizeMultiplier={1.3} style={{ color: 'rgba(255,255,255,0.92)', fontSize: 16.5, lineHeight: 23, letterSpacing: -0.3 }}>
              Friends vouch for you. You meet people who fit. You both say yes first.
            </RNText>
          </Animated.View>
          <Animated.View entering={enter(180)} style={{ marginTop: 26 }}>
            <GlowButton
              title="Let’s Go"
              onPress={() => {
                haptic.impact();
                open(0);
              }}
            />
          </Animated.View>
        </Animated.View>
      ) : null}

      {listed ? (
        <Animated.View exiting={goodbye(reduce)} entering={reduce ? undefined : FadeIn.duration(DUR.slow).delay(stage === 'steps' ? 420 : 0)} style={{ flex: 1, paddingTop: insets.top + 56 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 26, paddingBottom: bottomPad }} alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>
            {list.map((s, i) => {
              const now = stage === 'steps' && i === index;
              const text = replyFor(s, answers[s.key] ?? []) ?? '';
              return (
                <Step key={s.key} q={s} now={now} shown={gathered || (i >= index - before && i <= index + after)} answer={answerLabel(s, answers[s.key])} onEdit={!now && stage === 'steps' && answers[s.key] ? () => (haptic.tap(), open(i)) : undefined} onHeight={setOpenH}>
                  {replied[s.key] ? <Reply q={s} text={text} wait={waits} onNext={onward} /> : <Ask q={s} picked={now ? picked : (answers[s.key] ?? [])} onTap={(k) => tap(s, k)} onDone={() => answer(s, picked)} />}
                </Step>
              );
            })}
            {gathered ? <Making ready={stage === 'ready'} /> : null}
            <Animated.View style={lifted} />
          </ScrollView>
          {auto ? <Pressable onPress={onward} accessibilityRole="button" accessibilityLabel="Continue" style={StyleSheet.absoluteFill} /> : null}
        </Animated.View>
      ) : null}

      {stage === 'plan' ? (
        <View style={{ flex: 1, paddingTop: insets.top + 64, paddingBottom: bottomPad }}>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 26, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
            <Plan lines={planFor(answers)} friend={friend} />
          </ScrollView>
          <Animated.View entering={enter(700)} style={{ paddingHorizontal: 26 }}>
            <GlowButton title="Create My Account" onPress={() => void finish()} />
          </Animated.View>
        </View>
      ) : null}

      {gathered ? null : (
        <View style={{ position: 'absolute', top: insets.top + 6, left: 14, right: 26, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable
            onPress={() => {
              haptic.tap();
              if (back()) return;
              if (router.canGoBack()) router.back();
              else router.replace('/sign-in');
            }}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={6}
            style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}
          >
            <Icon name="back" size={21} color={chrome} weight="semibold" />
          </Pressable>
          {stage === 'steps' ? (
            <RNText accessibilityLabel={`Question ${index + 1} of ${list.length}`} style={{ color: chrome, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
              {index + 1} of {list.length}
            </RNText>
          ) : null}
        </View>
      )}
    </View>
  );
}
