import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text as RNText, View } from 'react-native';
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
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { planFor, questionsFor, replyFor, saveAnswers, type Answers, type PlanLine, type Question } from '@/features/start-flow';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN, exitMs, stagger } from '@/ui/motion';
import { Button, haptic } from '@/ui/primitives';

/**
 * Before sign-up (ADR 0082), as a native iOS-style conversation with Alárinà ("matchmaker"):
 * grey bubbles for her and coral for you, tails on the last bubble of a group, a frosted header
 * with her avatar, a tapback when she reads you, "Read" under your latest message. She asks one
 * question at a time and answers what you said, sometimes with a card. Follows light and dark.
 */

const PEOPLE = {
  adaeze: require('../../assets/images/people/w-adaeze.jpg'),
  tunde: require('../../assets/images/people/m-tunde.jpg'),
  kemi: require('../../assets/images/people/w-kemi.jpg'),
};

/** The Messages palette, in the app's coral. */
function useChat() {
  const dark = useIsDark();
  const c = useColors();
  return useMemo(
    () =>
      dark
        ? { dark, bg: '#000000', her: '#262629', herText: '#FFFFFF', me: c.tint, sub: '#8E8E93', hair: 'rgba(84,84,88,0.6)', pill: 'rgba(255,79,85,0.16)', tint: c.tint, card: '#1C1C1E', row: '#2C2C2E', green: '#30D158' }
        : { dark, bg: '#FFFFFF', her: '#E9E9EB', herText: '#000000', me: c.tint, sub: '#8E8E93', hair: 'rgba(60,60,67,0.18)', pill: 'rgba(242,69,75,0.1)', tint: c.tint, card: '#F2F2F7', row: '#FFFFFF', green: '#34C759' },
    [dark, c.tint],
  );
}

type Card = 'how' | 'stat' | 'safe';
type Msg =
  | { id: number; from: 'her'; text: string; strong?: boolean }
  | { id: number; from: 'me'; text: string; seen?: boolean }
  | { id: number; from: 'her'; card: Card; picked?: string[] }
  | { id: number; from: 'her'; tags: string[] }
  | { id: number; from: 'her'; plan: PlanLine[] };
type Said =
  | { from: 'her'; text: string; strong?: boolean }
  | { from: 'her'; card: Card; picked?: string[] }
  | { from: 'her'; tags: string[] }
  | { from: 'her'; plan: PlanLine[] };

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const HEADER = 92;

export default function Start() {
  const k = useChat();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const alive = useRef(true);
  const nextId = useRef(0);
  const [startedAt] = useState(() => new Date());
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
        await wait(reduce ? 60 : 240);
      }
    },
    [reduce, push],
  );

  const ask = useCallback(
    async (q: Question) => {
      // "Pick any." belongs on the answer panel; any context before it stays in the chat.
      const context = (q.hint ?? '').replace(/\s*Pick (any|up to \d+)\.?$/, '').trim();
      await say([{ from: 'her', text: q.title, strong: true }, ...(context ? [{ from: 'her' as const, text: context }] : [])]);
      if (alive.current) setAsking(q);
    },
    [say],
  );

  // Hello, how it works, then the first question.
  useEffect(() => {
    void (async () => {
      await wait(reduce ? 0 : 450);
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
    // She reads it: "Read" appears under your message.
    await wait(reduce ? 0 : 560);
    if (!alive.current) return;
    setLog((l) => l.map((m) => (m.id === mine && m.from === 'me' ? { ...m, seen: true } : m)));
    haptic.tap();
    await wait(reduce ? 0 : 240);

    const reply = replyFor(q, keys);
    const text = reply ? [{ from: 'her' as const, text: reply }] : [];
    const lines: Said[] =
      q.key === 'meet'
        ? [{ from: 'her', card: 'stat' }, { from: 'her', text: 'That’s exactly how this works.' }]
        : q.key === 'safe'
          ? [...text, { from: 'her', card: 'safe', picked: keys }]
          : q.key === 'matters'
            ? [...text, { from: 'her', tags: labels }]
            : text;
    await say(lines);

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
    if (!q.multi) {
      if (picked.length) return;
      haptic.tap();
      setPicked([key]);
      void wait(reduce ? 0 : 220).then(() => answer(q, [key]));
      return;
    }
    haptic.tap();
    const max = q.multi;
    setPicked((cur) => {
      if (cur.includes(key)) return cur.filter((x) => x !== key);
      if (key === 'none') return ['none'];
      const without = cur.filter((x) => x !== 'none');
      return without.length >= max ? without : [...without, key];
    });
  }

  const list = questionsFor(answers);
  const progress = asking === 'done' ? 1 : list.length ? list.filter((q) => answers[q.key]).length / list.length : 0;
  const lastMine = [...log].reverse().find((m) => m.from === 'me')?.id;

  return (
    <View style={{ flex: 1, backgroundColor: k.bg }}>
      <StatusBar style={k.dark ? 'light' : 'dark'} />

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', paddingTop: insets.top + HEADER + 8, paddingHorizontal: 16, paddingBottom: 12 }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: !reduce })}
        // The answer panel makes this shorter: keep her question in view above it.
        onLayout={() => scroll.current?.scrollToEnd({ animated: !reduce })}
        showsVerticalScrollIndicator={false}
      >
        <RNText style={{ alignSelf: 'center', color: k.sub, fontSize: 12, fontWeight: '500', marginBottom: 14 }}>
          <RNText style={{ fontWeight: '700' }}>Today</RNText> {startedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </RNText>
        {log.map((m, i) => {
          const next = log[i + 1];
          const tail = next ? next.from !== m.from : !(typing && m.from === 'her');
          const first = i === 0 || log[i - 1]!.from !== m.from;
          return <Line key={m.id} m={m} tail={tail} first={first} read={m.id === lastMine && m.from === 'me' && !!m.seen} />;
        })}
        {typing ? <TypingBubble first={!log.length || log[log.length - 1]!.from !== 'her'} /> : null}
      </ScrollView>

      <Header top={insets.top} progress={progress} typing={typing} />

      {asking === 'done' ? (
        <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.slow).easing(EASE_IN)} style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 12 }}>
          <Button title="Create My Account" size="large" onPress={() => void finish()} />
        </Animated.View>
      ) : asking ? (
        <AnswerPanel key={asking.key} q={asking} picked={picked} inset={insets.bottom} onTap={(x) => tap(asking, x)} onSend={() => void answer(asking, picked)} />
      ) : (
        <View style={{ height: insets.bottom + 12 }} />
      )}
    </View>
  );
}

/* ─────────────────────────── Header and bottom bar ─────────────────────────── */

/** The Messages header: back on the left, her avatar and name centred, frosted, a hairline under. */
function Header({ top, progress, typing }: { top: number; progress: number; typing: boolean }) {
  const k = useChat();
  const reduce = useReducedMotion();
  const fill = useSharedValue(progress);
  useEffect(() => {
    fill.value = reduce ? progress : withTiming(progress, { duration: DUR.slow, easing: EASE_IN });
  }, [progress, reduce, fill]);
  const bar = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
      <Frost style={{ paddingTop: top }}>
        <View style={{ height: HEADER, alignItems: 'center', justifyContent: 'center' }}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => ({ position: 'absolute', left: 8, top: 14, width: 40, height: 40, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.4 : 1 })}
          >
            <Icon name="back" size={22} color={k.tint} weight="medium" />
          </Pressable>
          <Avatar size={50} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 5 }}>
            <RNText style={{ color: k.herText, fontSize: 12, fontWeight: '500' }}>{typing ? 'Alárinà is typing…' : 'Alárinà'}</RNText>
            {typing ? null : <Icon name="chevron" size={9} color={k.sub} />}
          </View>
        </View>
        <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: k.hair }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
          <Animated.View style={[{ height: 2, backgroundColor: k.tint, marginTop: -1 }, bar]} />
        </View>
      </Frost>
    </View>
  );
}

/** iOS chrome material: frosted on the phone, solid on the web. */
function Frost({ children, style }: { children: ReactNode; style?: object }) {
  const k = useChat();
  if (Platform.OS === 'web') return <View style={[{ backgroundColor: k.dark ? 'rgba(22,22,24,0.94)' : 'rgba(249,249,249,0.94)' }, style]}>{children}</View>;
  return (
    <BlurView intensity={100} tint={k.dark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'} style={style}>
      {children}
    </BlurView>
  );
}

/** Alárinà: a contact monogram in coral. */
function Avatar({ size }: { size: number }) {
  const k = useChat();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: k.tint, alignItems: 'center', justifyContent: 'center' }}>
      <RNText style={{ color: '#FFFFFF', fontWeight: '600', fontSize: size * 0.44, letterSpacing: -0.3 }}>A</RNText>
    </View>
  );
}

/* ─────────────────────────── Bubbles ─────────────────────────── */

/**
 * A Messages bubble. The tail is the classic pair: a bubble-coloured curl, then a background
 * coloured bite out of it, so it reads as the real thing in light and dark.
 */
function Bubble({ side, tail, children, flush, maxWidth = '78%' }: { side: 'her' | 'me'; tail: boolean; children: ReactNode; flush?: boolean; maxWidth?: `${number}%` }) {
  const k = useChat();
  const color = side === 'me' ? k.me : k.her;
  const mine = side === 'me';
  return (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth }}>
      {tail ? (
        <>
          <View style={[{ position: 'absolute', bottom: 0, width: 20, height: 20, backgroundColor: color }, mine ? { right: -7, borderBottomLeftRadius: 16 } : { left: -7, borderBottomRightRadius: 16 }]} />
          <View style={[{ position: 'absolute', bottom: 0, width: 26, height: 20, backgroundColor: k.bg }, mine ? { right: -26, borderBottomLeftRadius: 10 } : { left: -26, borderBottomRightRadius: 10 }]} />
        </>
      ) : null}
      <View style={{ backgroundColor: color, borderRadius: 19, borderCurve: 'continuous', overflow: 'hidden', paddingHorizontal: flush ? 0 : 13, paddingVertical: flush ? 0 : 8 }}>{children}</View>
    </View>
  );
}

function Line({ m, tail, first, read }: { m: Msg; tail: boolean; first: boolean; read: boolean }) {
  const k = useChat();
  const reduce = useReducedMotion();
  const enter = reduce ? undefined : FadeInDown.duration(DUR.base).easing(EASE_IN);
  const body = { fontSize: 17, lineHeight: 22, letterSpacing: -0.4 } as const;
  return (
    <Animated.View entering={enter} style={{ marginTop: first ? 10 : 2 }}>
      {m.from === 'me' ? (
        <View style={{ alignItems: 'flex-end' }}>
          <View style={{ maxWidth: '78%' }}>
            <Bubble side="me" tail={tail} maxWidth="100%">
              <RNText style={[body, { color: '#FFFFFF' }]}>{m.text}</RNText>
            </Bubble>
          </View>
          {read ? (
            <Animated.Text entering={reduce ? undefined : FadeIn.duration(DUR.base)} style={{ color: k.sub, fontSize: 11, fontWeight: '500', marginTop: 3, marginRight: 4 }}>
              <RNText style={{ fontWeight: '700' }}>Read</RNText> just now
            </Animated.Text>
          ) : null}
        </View>
      ) : 'card' in m ? (
        <Bubble side="her" tail={tail} flush maxWidth="82%">
          {m.card === 'how' ? <HowCard /> : m.card === 'stat' ? <StatCard /> : <SafeCard picked={m.picked ?? []} />}
        </Bubble>
      ) : 'tags' in m ? (
        <Bubble side="her" tail={tail} maxWidth="82%">
          <TagsCard tags={m.tags} />
        </Bubble>
      ) : 'plan' in m ? (
        <Bubble side="her" tail={tail} flush maxWidth="86%">
          <PlanCard lines={m.plan} />
        </Bubble>
      ) : (
        <Bubble side="her" tail={tail}>
          <RNText style={[body, { color: k.herText, fontWeight: m.strong ? '600' : '400' }]}>{m.text}</RNText>
        </Bubble>
      )}
    </Animated.View>
  );
}

/** The typing bubble, with its two little trailing dots. */
function TypingBubble({ first }: { first: boolean }) {
  const k = useChat();
  return (
    <Animated.View entering={FadeIn.duration(DUR.fast)} exiting={FadeOut.duration(exitMs(DUR.fast))} style={{ alignSelf: 'flex-start', marginTop: first ? 10 : 2, marginLeft: 4 }}>
      <View style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 14, height: 36, alignItems: 'center', borderRadius: 18, backgroundColor: k.her }}>
        {[0, 1, 2].map((i) => (
          <Bounce key={i} i={i} />
        ))}
      </View>
      <View style={{ position: 'absolute', left: -3, bottom: -1, width: 11, height: 11, borderRadius: 6, backgroundColor: k.her }} />
      <View style={{ position: 'absolute', left: -9, bottom: -7, width: 5, height: 5, borderRadius: 3, backgroundColor: k.her }} />
    </Animated.View>
  );
}

function Bounce({ i }: { i: number }) {
  const k = useChat();
  const reduce = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    v.value = withDelay(i * 160, withRepeat(withTiming(1, { duration: 420, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [i, reduce, v]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + v.value * 0.65 }));
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: k.sub }, style]} />;
}

/* ─────────────────────────── Cards in the chat ─────────────────────────── */

/** How it works: the friend who knows you both, then three plain steps. */
function HowCard() {
  const k = useChat();
  const reduce = useReducedMotion();
  const face = (size: number) => ({ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' as const });
  const steps = [
    { title: 'Your friends vouch for you', detail: 'No strangers, no fake profiles' },
    { title: 'You meet people who fit', detail: 'Same intentions, private circles' },
    { title: 'You both say yes first', detail: 'Then you chat. A no stays private' },
  ];
  return (
    <View style={{ width: 272, padding: 14, gap: 14 }}>
      <RNText style={{ color: k.herText, fontSize: 17, fontWeight: '600', letterSpacing: -0.4 }}>How MyAlárinà works</RNText>
      <View style={{ alignItems: 'center', gap: 8 }} accessible accessibilityLabel="Adaeze and Tunde, matched through their friend Kemi">
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Animated.View entering={reduce ? undefined : ZoomIn.duration(DUR.slow).delay(100).easing(EASE_IN)} style={face(70)}>
            <Image source={PEOPLE.adaeze} contentFit="cover" style={{ flex: 1 }} accessible={false} />
          </Animated.View>
          <Animated.View entering={reduce ? undefined : ZoomIn.duration(DUR.slow).delay(420).easing(EASE_IN)} style={{ marginHorizontal: -12, zIndex: 2, padding: 3, borderRadius: 30, backgroundColor: k.her }}>
            <View style={[face(48), { borderWidth: 2.5, borderColor: k.tint }]}>
              <Image source={PEOPLE.kemi} contentFit="cover" style={{ flex: 1 }} accessible={false} />
            </View>
          </Animated.View>
          <Animated.View entering={reduce ? undefined : ZoomIn.duration(DUR.slow).delay(220).easing(EASE_IN)} style={face(70)}>
            <Image source={PEOPLE.tunde} contentFit="cover" style={{ flex: 1 }} accessible={false} />
          </Animated.View>
        </View>
        <RNText style={{ color: k.sub, fontSize: 13 }}>
          <RNText style={{ color: k.tint, fontWeight: '600' }}>Kemi</RNText> knows them both
        </RNText>
      </View>
      <View style={{ gap: 12 }}>
        {steps.map((st, i) => (
          <Animated.View key={st.title} entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(600 + i * 140).easing(EASE_IN)} style={{ flexDirection: 'row', gap: 11 }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: k.tint, alignItems: 'center', justifyContent: 'center' }}>
              <RNText style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>{i + 1}</RNText>
            </View>
            <View style={{ flex: 1 }}>
              <RNText style={{ color: k.herText, fontSize: 15, fontWeight: '600', letterSpacing: -0.3 }}>{st.title}</RNText>
              <RNText style={{ color: k.sub, fontSize: 13, marginTop: 1 }}>{st.detail}</RNText>
            </View>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

/** A real number, big: where Nigerians actually meet (Zikoko State of Love 2026, 10,000+ people). */
function StatCard() {
  const k = useChat();
  const reduce = useReducedMotion();
  return (
    <View style={{ width: 264, padding: 14, gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 5 }} accessible={false}>
        {Array.from({ length: 10 }, (_, i) => (
          <Animated.View key={i} entering={reduce ? undefined : ZoomIn.duration(DUR.base).delay(120 + i * 50).easing(EASE_IN)}>
            <Icon name="person" size={18} color={i < 4 ? k.tint : k.sub} />
          </Animated.View>
        ))}
      </View>
      <RNText style={{ color: k.herText, fontSize: 38, lineHeight: 42, fontWeight: '700', letterSpacing: -1.4, marginTop: 2 }}>
        4 <RNText style={{ color: k.sub, fontSize: 24, fontWeight: '600' }}>in</RNText> 10
      </RNText>
      <RNText style={{ color: k.herText, fontSize: 15, lineHeight: 20, letterSpacing: -0.25 }}>Nigerians met their partner through friends or events. Only 1 in 10 on an app.</RNText>
      <RNText style={{ color: k.sub, fontSize: 11.5 }}>Zikoko State of Love 2026</RNText>
    </View>
  );
}

const SAFETY: { key: string; title: string; detail: string }[] = [
  { key: 'vouch', title: 'A friend vouches', detail: 'Everyone comes through someone' },
  { key: 'id', title: 'Verified ID', detail: 'Checked before anyone sees you' },
  { key: 'private', title: 'Staying private', detail: 'Nothing public, nothing searchable' },
  { key: 'date', title: 'Date check-ins', detail: 'A friend knows, and checks you’re home' },
];

/** The safety checklist, like an inset grouped list: every line is already on. */
function SafeCard({ picked }: { picked: string[] }) {
  const k = useChat();
  const reduce = useReducedMotion();
  return (
    <View style={{ width: 270, paddingHorizontal: 13, paddingVertical: 8 }}>
      <RNText style={{ color: k.sub, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.3, marginTop: 2, marginBottom: 2 }}>Built in, for everyone</RNText>
      {SAFETY.map((s, i) => (
        <Animated.View
          key={s.key}
          entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(160 + i * 110).easing(EASE_IN)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 9, borderBottomWidth: i < SAFETY.length - 1 ? StyleSheet.hairlineWidth : 0, borderBottomColor: k.hair }}
        >
          <Icon name="checkCircle" size={22} color={k.green} />
          <View style={{ flex: 1 }}>
            <RNText style={{ color: k.herText, fontSize: 15, fontWeight: picked.includes(s.key) ? '600' : '400', letterSpacing: -0.3 }}>{s.title}</RNText>
            <RNText style={{ color: k.sub, fontSize: 12.5, marginTop: 1 }}>{s.detail}</RNText>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/** What you said matters, set as tags she'll match on. */
function TagsCard({ tags }: { tags: string[] }) {
  const k = useChat();
  const reduce = useReducedMotion();
  return (
    <View style={{ maxWidth: 260, paddingVertical: 2, gap: 8 }}>
      <RNText style={{ color: k.herText, fontSize: 17, letterSpacing: -0.4 }}>Here’s what I’ll look for:</RNText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {tags.map((t, i) => (
          <Animated.View key={t} entering={reduce ? undefined : ZoomIn.duration(DUR.base).delay(140 + i * 90).easing(EASE_IN)} style={{ height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: k.tint, justifyContent: 'center' }}>
            <RNText style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '600', letterSpacing: -0.2 }}>{t}</RNText>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

/** Your plan, as a card in the chat: only lines that follow from what you said. */
function PlanCard({ lines }: { lines: PlanLine[] }) {
  const k = useChat();
  const reduce = useReducedMotion();
  return (
    <View style={{ width: 284 }}>
      <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, backgroundColor: k.tint }}>
        <RNText style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.3 }}>Made for you</RNText>
        <RNText style={{ color: '#FFFFFF', fontSize: 19, fontWeight: '700', letterSpacing: -0.5, marginTop: 2 }}>Your plan</RNText>
      </View>
      <View style={{ paddingHorizontal: 14, paddingVertical: 4 }}>
        {lines.map((l, i) => (
          <Animated.View
            key={l.title}
            entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(200 + i * 140).easing(EASE_IN)}
            style={{ flexDirection: 'row', gap: 11, paddingVertical: 10, borderBottomWidth: i < lines.length - 1 ? StyleSheet.hairlineWidth : 0, borderBottomColor: k.hair }}
          >
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: k.tint, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
              <RNText style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{i + 1}</RNText>
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <RNText style={{ color: k.herText, fontSize: 15, fontWeight: '600', letterSpacing: -0.3 }}>{l.title}</RNText>
              <RNText style={{ color: k.sub, fontSize: 13 }}>{l.detail}</RNText>
            </View>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

/* ─────────────────────────── Your replies ─────────────────────────── */

/**
 * Your answer: a raised panel under her question, so it's clear she's waiting for you. Each answer
 * is a full row with a tick; many answers sit in two columns. One tap answers; where you can pick
 * several, pick them, then Send.
 */
function AnswerPanel({ q, picked, inset, onTap, onSend }: { q: Question; picked: string[]; inset: number; onTap: (key: string) => void; onSend: () => void }) {
  const k = useChat();
  const reduce = useReducedMotion();
  const count = picked.length;
  const grid = q.choices.length > 4;
  const rule = !q.multi ? 'Pick one' : q.multi >= q.choices.length ? 'Pick any' : `Pick up to ${q.multi}`;
  return (
    <Animated.View
      entering={reduce ? undefined : FadeInDown.duration(DUR.slow).easing(EASE_IN)}
      style={{
        backgroundColor: k.card,
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        borderCurve: 'continuous',
        paddingTop: 16,
        paddingHorizontal: 14,
        paddingBottom: inset + 12,
        gap: 12,
        shadowColor: '#000',
        shadowOpacity: k.dark ? 0.5 : 0.08,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: -4 },
        elevation: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <Icon name="reply" size={14} color={k.tint} />
          <RNText style={{ color: k.herText, fontSize: 15, fontWeight: '700', letterSpacing: -0.3 }}>Your answer</RNText>
        </View>
        <RNText style={{ color: k.sub, fontSize: 13, fontWeight: '500' }}>{rule}</RNText>
      </View>
      <View style={{ flexDirection: grid ? 'row' : 'column', flexWrap: grid ? 'wrap' : 'nowrap', gap: 8 }} accessibilityRole={q.multi ? undefined : 'radiogroup'}>
        {q.choices.map((ch, i) => {
          const on = picked.includes(ch.key);
          return (
            <Animated.View key={ch.key} entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(120 + stagger(i)).easing(EASE_IN)} style={grid ? { width: '48.8%' } : undefined}>
              <Pressable
                onPress={() => onTap(ch.key)}
                accessibilityRole={q.multi ? 'checkbox' : 'radio'}
                accessibilityState={q.multi ? { checked: on } : { selected: on }}
                style={({ pressed }) => ({
                  // Two side by side share a height, even when one label wraps.
                  flexGrow: grid ? 1 : 0,
                  minHeight: grid ? 48 : 52,
                  paddingVertical: 10,
                  paddingLeft: 14,
                  paddingRight: 12,
                  borderRadius: 14,
                  borderCurve: 'continuous',
                  borderWidth: 1,
                  borderColor: on ? k.tint : k.hair,
                  backgroundColor: on ? k.tint : k.row,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                })}
              >
                {ch.icon ? <Icon name={ch.icon} size={17} color={on ? '#FFFFFF' : k.tint} /> : null}
                <RNText numberOfLines={2} style={{ flex: 1, color: on ? '#FFFFFF' : k.herText, fontSize: grid ? 14.5 : 16, fontWeight: '600', letterSpacing: -0.3 }}>
                  {ch.label}
                </RNText>
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: q.multi ? 7 : 11,
                    borderWidth: on ? 0 : 1.5,
                    borderColor: k.dark ? 'rgba(255,255,255,0.3)' : 'rgba(60,60,67,0.3)',
                    backgroundColor: on ? '#FFFFFF' : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {on ? <Icon name="check" size={12} color={k.tint} weight="bold" /> : null}
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
      {q.multi ? (
        <Button title={count ? `Send ${count === 1 ? '1 answer' : `${count} answers`}` : 'Pick at least one'} size="large" disabled={!count} onPress={onSend} />
      ) : null}
    </Animated.View>
  );
}
