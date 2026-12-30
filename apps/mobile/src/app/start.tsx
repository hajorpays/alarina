import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, Text as RNText, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  ZoomIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthButton } from '@/features/auth-ui';
import { planFor, questionsFor, replyFor, saveAnswers, type Answers, type PlanLine, type Question } from '@/features/start-flow';
import { WelcomeBlur } from '@/features/welcome-video';
import { ForceScheme } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN, exitMs, stagger } from '@/ui/motion';
import { haptic } from '@/ui/primitives';

/**
 * Before sign-up (ADR 0082), as a conversation with Alárinà ("matchmaker"). The welcome couple
 * carries on behind it, blurred. She types, asks one question at a time, reacts to what you send
 * and answers it, sometimes with a picture card (a real statistic, the safety checklist, your
 * qualities), and ends with your plan. You tap a quick reply; it lands on the right in coral.
 */

const PEOPLE = {
  adaeze: require('../../assets/images/people/w-adaeze.jpg'),
  tunde: require('../../assets/images/people/m-tunde.jpg'),
  kemi: require('../../assets/images/people/w-kemi.jpg'),
};

const CORAL = '#FF4F55';
const INK = '#0A0A0D';
const GREEN = '#34D399';
const BUBBLE = 'rgba(255,255,255,0.1)';
const EDGE = 'rgba(255,255,255,0.09)';
const HAIR = 'rgba(255,255,255,0.16)';
const W70 = 'rgba(255,255,255,0.72)';
const W50 = 'rgba(255,255,255,0.5)';

type Card = 'hello' | 'how' | 'stat' | 'safe';
type Msg =
  | { id: number; from: 'her'; text: string; big?: boolean; hint?: string }
  | { id: number; from: 'me'; text: string; liked?: boolean }
  | { id: number; from: 'her'; card: Card; picked?: string[] }
  | { id: number; from: 'her'; tags: string[] }
  | { id: number; from: 'her'; plan: PlanLine[] };
type Said =
  | { from: 'her'; text: string; big?: boolean; hint?: string }
  | { from: 'her'; card: Card; picked?: string[] }
  | { from: 'her'; tags: string[] }
  | { from: 'her'; plan: PlanLine[] };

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

  const push = useCallback((m: Said | { from: 'me'; text: string }) => {
    const id = nextId.current++;
    setLog((l) => [...l, { ...m, id } as Msg]);
    return id;
  }, []);

  /** She types, then each line lands, one after another, like a friend texting. */
  const say = useCallback(
    async (lines: Said[]) => {
      for (const line of lines) {
        if (!alive.current) return;
        setTyping(true);
        const length = 'text' in line ? line.text.length : 70;
        await wait(reduce ? 120 : Math.min(1150, 420 + length * 11));
        if (!alive.current) return;
        setTyping(false);
        push(line);
        await wait(reduce ? 60 : 280);
      }
    },
    [reduce, push],
  );

  const ask = useCallback(
    async (q: Question) => {
      await say([{ from: 'her', text: q.title, big: true, hint: q.hint }]);
      if (alive.current) setAsking(q);
    },
    [say],
  );

  // Her card, hello, how it works, then the first question.
  useEffect(() => {
    void (async () => {
      push({ from: 'her', card: 'hello' });
      await wait(reduce ? 0 : 500);
      await say([
        { from: 'her', text: 'Hi, I’m Alárinà. It means matchmaker.' },
        { from: 'her', card: 'how' },
        { from: 'her', text: 'A few quick questions, then I’ll show you your plan. It takes a minute.' },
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
    const mine = push({ from: 'me', text: labels.join(', ') });
    // She "reads" it and reacts, like a tapback.
    await wait(reduce ? 0 : 520);
    if (!alive.current) return;
    setLog((l) => l.map((m) => (m.id === mine && m.from === 'me' ? { ...m, liked: true } : m)));
    haptic.tap();
    await wait(reduce ? 0 : 260);

    const reply = replyFor(q, keys);
    const extra: Said[] = [];
    if (q.key === 'meet') extra.push({ from: 'her', card: 'stat' });
    if (q.key === 'safe') extra.push({ from: 'her', card: 'safe', picked: keys });
    if (q.key === 'matters') extra.push({ from: 'her', tags: labels });
    // The statistic speaks for itself; the reply text is what follows it.
    await say(q.key === 'meet' ? [...extra, ...(reply ? [{ from: 'her' as const, text: 'That’s exactly how this works.' }] : [])] : [...(reply ? [{ from: 'her' as const, text: reply }] : []), ...extra]);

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
        <WelcomeBlur />

        <Header top={insets.top} progress={progress} typing={typing} />

        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14, gap: 6 }}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: !reduce })}
          showsVerticalScrollIndicator={false}
        >
          {log.map((m, i) => (
            <Line key={m.id} m={m} first={i === 0 || log[i - 1]!.from !== m.from} typing={typing} />
          ))}
          {typing ? <TypingDots /> : null}
        </ScrollView>

        <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 10, paddingTop: 4, minHeight: 64 }}>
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

function Header({ top, progress, typing }: { top: number; progress: number; typing: boolean }) {
  const reduce = useReducedMotion();
  const fill = useSharedValue(progress);
  useEffect(() => {
    fill.value = reduce ? progress : withTiming(progress, { duration: DUR.slow, easing: EASE_IN });
  }, [progress, reduce, fill]);
  const bar = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <View style={{ paddingTop: top + 2 }}>
      <View style={{ height: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 }}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
          <Icon name="back" size={18} color="#FFFFFF" />
        </Pressable>
        <Avatar size={34} live={typing} />
        <View style={{ flex: 1 }}>
          <RNText style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700', letterSpacing: -0.3 }}>Alárinà</RNText>
          <RNText style={{ color: typing ? CORAL : W50, fontSize: 12, marginTop: 1 }}>{typing ? 'typing…' : 'Your matchmaker'}</RNText>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingHorizontal: 10, borderRadius: 13, borderWidth: 0.5, borderColor: HAIR }}>
          <Icon name="lockLine" size={11} color={W70} />
          <RNText style={{ color: W70, fontSize: 11.5, fontWeight: '600' }}>Private</RNText>
        </View>
      </View>
      <View style={{ height: 2, marginHorizontal: 14, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
        <Animated.View style={[{ height: 2, borderRadius: 1, backgroundColor: CORAL }, bar]} />
      </View>
    </View>
  );
}

/** Alárinà: a coral disc with her initial; a soft halo breathes while she types. */
function Avatar({ size, live }: { size: number; live?: boolean }) {
  const reduce = useReducedMotion();
  const halo = useSharedValue(0);
  useEffect(() => {
    if (reduce || !live) {
      halo.value = withTiming(0, { duration: DUR.base });
      return;
    }
    halo.value = withRepeat(withSequence(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.sin) }), withTiming(0.25, { duration: 900, easing: Easing.inOut(Easing.sin) })), -1);
  }, [live, reduce, halo]);
  const ring = useAnimatedStyle(() => ({ opacity: halo.value * 0.55, transform: [{ scale: 1 + halo.value * 0.28 }] }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: CORAL }, ring]} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: CORAL, alignItems: 'center', justifyContent: 'center' }}>
        <RNText style={{ color: '#FFFFFF', fontWeight: '800', fontSize: size * 0.46, letterSpacing: -0.5 }}>A</RNText>
      </View>
    </View>
  );
}

/* ─────────────────────────── Messages ─────────────────────────── */

function Line({ m, first, typing }: { m: Msg; first: boolean; typing: boolean }) {
  const reduce = useReducedMotion();
  const enter = reduce ? undefined : m.from === 'me' ? FadeInDown.duration(DUR.base).easing(EASE_IN) : FadeInDown.duration(DUR.slow).easing(EASE_IN);
  if ('card' in m && m.card === 'hello') return <Hello typing={typing} />;
  return (
    <Animated.View entering={enter} style={{ marginTop: first ? 10 : 0 }}>
      {m.from === 'me' ? (
        <Mine text={m.text} liked={!!m.liked} />
      ) : 'card' in m ? (
        <Her wide>{m.card === 'how' ? <HowCard /> : m.card === 'stat' ? <StatCard /> : <SafeCard picked={m.picked ?? []} />}</Her>
      ) : 'tags' in m ? (
        <Her wide>
          <TagsCard tags={m.tags} />
        </Her>
      ) : 'plan' in m ? (
        <Her wide>
          <PlanCard lines={m.plan} />
        </Her>
      ) : (
        <Her>
          <RNText style={m.big ? { color: '#FFFFFF', fontSize: 23, lineHeight: 28, fontWeight: '800', letterSpacing: -0.7 } : { color: '#FFFFFF', fontSize: 16.5, lineHeight: 22, letterSpacing: -0.25 }}>{m.text}</RNText>
          {m.big && m.hint ? <RNText style={{ color: W50, fontSize: 13.5, marginTop: 5 }}>{m.hint}</RNText> : null}
        </Her>
      )}
    </Animated.View>
  );
}

/** Her contact card, at the top of the chat, the way a new conversation opens. */
function Hello({ typing }: { typing: boolean }) {
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.slow)} style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 18, gap: 10 }}>
      <Avatar size={72} live={typing} />
      <View style={{ alignItems: 'center', gap: 3 }}>
        <RNText style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '800', letterSpacing: -0.6 }}>Alárinà</RNText>
        <RNText style={{ color: W50, fontSize: 13.5 }}>Your matchmaker · about a minute</RNText>
      </View>
    </Animated.View>
  );
}

/** Her bubble, on the left: frosted glass over the blurred couple. */
function Her({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <View style={{ alignSelf: 'flex-start', maxWidth: wide ? '90%' : '84%', borderRadius: 22, borderBottomLeftRadius: 7, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: BUBBLE, borderWidth: 0.5, borderColor: EDGE }}>
      <BlurView intensity={24} tint="dark" style={{ paddingHorizontal: wide ? 12 : 15, paddingVertical: wide ? 12 : 10 }}>
        {children}
      </BlurView>
    </View>
  );
}

/** Your answer, on the right in coral, with her reaction once she's read it. */
function Mine({ text, liked }: { text: string; liked: boolean }) {
  const reduce = useReducedMotion();
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '80%', marginTop: liked ? 4 : 0 }}>
      <View style={{ backgroundColor: CORAL, borderRadius: 22, borderBottomRightRadius: 7, borderCurve: 'continuous', paddingHorizontal: 15, paddingVertical: 10 }}>
        <RNText style={{ color: '#FFFFFF', fontSize: 16.5, lineHeight: 22, fontWeight: '600', letterSpacing: -0.25 }}>{text}</RNText>
      </View>
      {liked ? (
        <Animated.View
          entering={reduce ? undefined : ZoomIn.duration(DUR.base).easing(EASE_IN)}
          accessibilityLabel="Alárinà liked this"
          style={{ position: 'absolute', top: -10, left: -10, width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: INK, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="heart" size={12} color={CORAL} />
        </Animated.View>
      ) : null}
    </View>
  );
}

function TypingDots() {
  return (
    <Animated.View entering={FadeIn.duration(DUR.fast)} exiting={FadeOut.duration(exitMs(DUR.fast))} style={{ alignSelf: 'flex-start', marginTop: 4, flexDirection: 'row', gap: 5, paddingHorizontal: 16, height: 40, alignItems: 'center', borderRadius: 20, borderBottomLeftRadius: 7, backgroundColor: BUBBLE, borderWidth: 0.5, borderColor: EDGE }}>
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

/* ─────────────────────────── Cards in the chat ─────────────────────────── */

/** How it works, in one picture: two people who fit, matched through the friend who knows them. */
function HowCard() {
  const reduce = useReducedMotion();
  const photo = { width: 100, height: 130, borderRadius: 18, borderCurve: 'continuous' as const, overflow: 'hidden' as const };
  return (
    <View style={{ width: 262, gap: 12 }}>
      <View style={{ height: 158, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(120).easing(EASE_IN)} style={[photo, { transform: [{ rotate: '-5deg' }] }]}>
            <Image source={PEOPLE.adaeze} contentFit="cover" style={{ flex: 1 }} accessible={false} />
            <PhotoTag text="Wants marriage" />
          </Animated.View>
          <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(240).easing(EASE_IN)} style={[photo, { transform: [{ rotate: '5deg' }] }]}>
            <Image source={PEOPLE.tunde} contentFit="cover" style={{ flex: 1 }} accessible={false} />
            <PhotoTag text="Wants marriage" />
          </Animated.View>
        </View>
        <Animated.View entering={reduce ? undefined : ZoomIn.duration(DUR.slow).delay(560).easing(EASE_IN)} style={{ position: 'absolute', bottom: -2, flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingLeft: 3, paddingRight: 11, borderRadius: 15, backgroundColor: '#FFFFFF' }}>
          <Image source={PEOPLE.kemi} contentFit="cover" style={{ width: 24, height: 24, borderRadius: 12 }} accessible={false} />
          <RNText style={{ color: INK, fontSize: 12.5, fontWeight: '700', letterSpacing: -0.2 }}>Matched through Kemi</RNText>
        </Animated.View>
      </View>
      <RNText style={{ color: '#FFFFFF', fontSize: 15.5, lineHeight: 21, letterSpacing: -0.2, paddingHorizontal: 3 }}>
        Friends vouch for each other here. You meet people who want what you want, through someone you both trust.
      </RNText>
    </View>
  );
}

function PhotoTag({ text }: { text: string }) {
  return (
    <View style={{ position: 'absolute', top: 7, left: 7, height: 19, paddingHorizontal: 7, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.9)', justifyContent: 'center' }}>
      <RNText style={{ color: INK, fontSize: 9.5, fontWeight: '700' }}>{text}</RNText>
    </View>
  );
}

/** A real number, big: where Nigerians actually meet (Zikoko State of Love 2026, 10,000+ people). */
function StatCard() {
  const reduce = useReducedMotion();
  return (
    <View style={{ width: 262, paddingHorizontal: 4, paddingVertical: 2, gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 6 }} accessible={false}>
        {Array.from({ length: 10 }, (_, i) => (
          <Animated.View key={i} entering={reduce ? undefined : ZoomIn.duration(DUR.base).delay(120 + i * 50).easing(EASE_IN)}>
            <Icon name="person" size={19} color={i < 4 ? CORAL : 'rgba(255,255,255,0.22)'} />
          </Animated.View>
        ))}
      </View>
      <RNText style={{ color: '#FFFFFF', fontSize: 40, lineHeight: 42, fontWeight: '800', letterSpacing: -1.6 }}>
        4 <RNText style={{ color: W50, fontSize: 26, fontWeight: '700' }}>in</RNText> 10
      </RNText>
      <RNText style={{ color: '#FFFFFF', fontSize: 15.5, lineHeight: 21, letterSpacing: -0.2 }}>Nigerians met their partner through friends or events. Only 1 in 10 on an app.</RNText>
      <RNText style={{ color: W50, fontSize: 12 }}>Zikoko State of Love 2026</RNText>
    </View>
  );
}

const SAFETY: { key: string; title: string; detail: string }[] = [
  { key: 'vouch', title: 'A friend vouches', detail: 'Everyone comes through someone' },
  { key: 'id', title: 'Verified ID', detail: 'Checked before anyone sees you' },
  { key: 'private', title: 'Staying private', detail: 'Nothing public, nothing searchable' },
  { key: 'date', title: 'Date check-ins', detail: 'A friend knows, and checks you’re home' },
];

/** The safety checklist: every line is already on. */
function SafeCard({ picked }: { picked: string[] }) {
  const reduce = useReducedMotion();
  return (
    <View style={{ width: 268, paddingHorizontal: 4 }}>
      <RNText style={{ color: GREEN, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.2, marginBottom: 2 }}>Built in, for everyone</RNText>
      {SAFETY.map((s, i) => (
        <Animated.View
          key={s.key}
          entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(160 + i * 110).easing(EASE_IN)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: i < SAFETY.length - 1 ? 0.5 : 0, borderBottomColor: HAIR }}
        >
          <Icon name="checkCircle" size={20} color={GREEN} />
          <View style={{ flex: 1 }}>
            <RNText style={{ color: '#FFFFFF', fontSize: 15.5, fontWeight: picked.includes(s.key) ? '800' : '600', letterSpacing: -0.3 }}>{s.title}</RNText>
            <RNText style={{ color: W50, fontSize: 13, marginTop: 1 }}>{s.detail}</RNText>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/** What you said matters, set as tags she'll match on. */
function TagsCard({ tags }: { tags: string[] }) {
  const reduce = useReducedMotion();
  return (
    <View style={{ maxWidth: 268, paddingHorizontal: 4, gap: 10 }}>
      <RNText style={{ color: CORAL, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.2 }}>What I’ll look for</RNText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {tags.map((t, i) => (
          <Animated.View key={t} entering={reduce ? undefined : ZoomIn.duration(DUR.base).delay(140 + i * 90).easing(EASE_IN)} style={{ height: 32, paddingHorizontal: 13, borderRadius: 16, borderWidth: 1, borderColor: CORAL, justifyContent: 'center' }}>
            <RNText style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700', letterSpacing: -0.2 }}>{t}</RNText>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

/** Your plan, as a card in the chat: only lines that follow from what you said. */
function PlanCard({ lines }: { lines: PlanLine[] }) {
  const reduce = useReducedMotion();
  return (
    <View style={{ width: 272, paddingHorizontal: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
        <RNText style={{ color: CORAL, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.2 }}>Your plan</RNText>
        <RNText style={{ color: W50, fontSize: 12 }}>Made for you</RNText>
      </View>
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
  const count = picked.length;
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
                  height: 44,
                  paddingLeft: ch.icon ? 13 : 17,
                  paddingRight: 17,
                  borderRadius: 22,
                  borderCurve: 'continuous',
                  borderWidth: 1,
                  borderColor: on ? CORAL : HAIR,
                  backgroundColor: on ? CORAL : pressed ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 7,
                  transform: [{ scale: pressed ? 0.96 : 1 }],
                })}
              >
                {ch.icon ? <Icon name={ch.icon} size={15} color={on ? '#FFFFFF' : W70} /> : null}
                <RNText style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600', letterSpacing: -0.25 }}>{ch.label}</RNText>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
      {q.multi ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.base).delay(stagger(q.choices.length))}>
          <AuthButton kind="white" title={count ? `Send${q.multi < 6 ? ` · ${count} of ${q.multi}` : ''}` : 'Pick any that fit'} disabled={!count} onPress={onSend} />
        </Animated.View>
      ) : null}
    </View>
  );
}

