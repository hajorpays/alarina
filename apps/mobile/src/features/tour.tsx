import { router, type Href } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Pressable, type ScrollView, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Mask, Rect } from 'react-native-svg';
import { usePush } from '@/lib/push';
import { useScreen } from '@/lib/screen';
import { prefs } from '@/lib/storage';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { Glass } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

/**
 * The app tour (ADR 0035): a spotlight on the real screens, one short step at a time, moving
 * across the tabs. Shown once, the first time someone reaches Discover, and again from the You
 * tab. It fits who you are: a single with people to see, a single still getting set up, or
 * someone who's here to help friends (married, engaged, in a relationship). Pointing at things,
 * never collecting anything.
 */
type TargetId = 'discover.deck' | 'discover.actions' | 'discover.pulse' | 'discover.quick' | 'circles.header' | 'chats.header' | 'you.open';

interface Step {
  route: Href;
  target?: TargetId;
  icon: IconName;
  title: string;
  body: string;
}

/** Who the tour is for, from what the person can do today. */
export interface TourFor {
  /** Not single: here to help friends, never browsed or matched (ADR 0048). */
  helper: boolean;
  /** People are waiting in Discover right now. */
  people?: boolean;
  /** Set up and in matchmaking, so "Be open" is on the You tab. */
  active?: boolean;
}

function stepsFor(who: TourFor): Step[] {
  const done: Step = { route: '/discover', icon: 'checkCircle', title: 'You’re all set', body: 'Replay this tour anytime from the You tab.' };
  const chats: Step = { route: '/chats', target: 'chats.header', icon: 'bubble', title: 'Chats', body: who.helper ? 'Talk with friends here. Only the people in a chat can read it.' : 'When you both say yes, a private chat opens here.' };
  if (who.helper) {
    return [
      { route: '/discover', icon: 'heartHand', title: 'Welcome, matchmaker', body: 'You’re here to help single friends meet. Nobody can browse you or match with you.' },
      { route: '/discover', target: 'discover.pulse', icon: 'people', title: 'Your friends', body: 'See your friends and how your circles are doing. Tap + to add a friend.' },
      { route: '/discover', target: 'discover.quick', icon: 'sparkles', title: 'Quick actions', body: 'Add friends, match two singles, or ask another matchmaker for help.' },
      { route: '/circles', target: 'circles.header', icon: 'people', title: 'Your circles', body: 'A circle is a group of your single friends. Bring people in and answer requests here.' },
      chats,
      done,
    ];
  }
  return [
    { route: '/discover', icon: 'heart', title: 'Welcome to MyAlárinà', body: 'You meet people through friends, not strangers. Here’s a 30-second look around.' },
    ...(who.people
      ? [
          { route: '/discover', target: 'discover.deck', icon: 'heart', title: 'Swipe to meet', body: 'Swipe right if you’re interested, left to pass. Nobody is ever told you passed.' } as Step,
          { route: '/discover', target: 'discover.actions', icon: 'hand', title: 'Or tap a button', body: 'Interested, Not Now, or Later to save them. Changed your mind? Tap Undo.' } as Step,
        ]
      : [{ route: '/discover', icon: 'search', title: 'Discover', body: 'People from your circles show up here, one at a time. Join a circle to start.' } as Step]),
    { route: '/circles', target: 'circles.header', icon: 'people', title: 'Circles', body: 'Groups of single friends run by someone you know. Join one or start your own.' },
    chats,
    ...(who.active ? [{ route: '/profile', target: 'you.open', icon: 'eye', title: 'Be open', body: 'Also meet singles who fit you outside your circles. Turn it off anytime.' } as Step] : []),
    done,
  ];
}

const DONE_KEY = 'alarina.tour.v1';
const PAD = 10;

interface Rect4 {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Box = ComponentRef<typeof View>;
type Scroller = RefObject<ScrollView | null>;
interface Target {
  view: Box;
  /** The page's scroll view, so the tour can bring the target into view. */
  scroll?: Scroller;
}

interface TourValue {
  register: (id: TargetId, view: Box | null, scroll?: Scroller) => void;
  start: (who: TourFor) => void;
  /** Starts the tour once, the first time this is called on this phone. */
  offer: (who: TourFor) => void;
}

const TourContext = createContext<TourValue | undefined>(undefined);

export function TourProvider({ children }: { children: ReactNode }) {
  const targets = useRef(new Map<TargetId, Target>());
  const insets = useSafeAreaInsets();
  const { height } = useScreen();
  const [step, setStep] = useState<number | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [rect, setRect] = useState<Rect4 | null>(null);
  /** The step's target never showed up: the card is shown on its own, centred. */
  const [lost, setLost] = useState(false);
  const offered = useRef(false);

  const register = useCallback((id: TargetId, view: Box | null, scroll?: Scroller) => {
    if (view) targets.current.set(id, { view, scroll });
    else targets.current.delete(id);
  }, []);

  /** Moves to a step; its spotlight is measured once its screen is up. */
  const go = useCallback((n: number) => {
    setRect(null);
    setLost(false);
    setStep(n);
  }, []);
  const start = useCallback(
    (who: TourFor) => {
      setSteps(stepsFor(who));
      go(0);
    },
    [go],
  );
  const offer = useCallback(
    (who: TourFor) => {
      if (offered.current) return;
      offered.current = true;
      void prefs.get(DONE_KEY).then((done) => {
        if (done !== '1') setTimeout(() => start(who), 900);
      });
    },
    [start],
  );

  const finish = useCallback(() => {
    setStep(null);
    setRect(null);
    void prefs.set(DONE_KEY, '1');
    router.navigate('/discover');
  }, []);

  // Each step: go to its screen, find the thing to point at (it may still be mounting), bring it
  // into view if it's scrolled away, then keep following it while the screen settles.
  useEffect(() => {
    if (step === null) return;
    const s = steps[step];
    if (!s) return;
    router.navigate(s.route);
    if (!s.target) return;
    let tries = 0;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (fn: () => void, ms: number) => {
      timer = setTimeout(() => !cancelled && fn(), ms);
    };
    // The visible band: below the status bar, above the tab bar.
    const top = insets.top + 8;
    const bottom = height - insets.bottom - 64;
    const measure = (then: (r: Rect4 | null) => void) => {
      const t = targets.current.get(s.target!);
      if (!t) return then(null);
      t.view.measureInWindow((x, y, w, h) => !cancelled && then(w > 0 && h > 0 ? { x, y, w, h } : null));
    };
    const show = (r: Rect4) =>
      setRect((prev) => (prev && Math.abs(prev.x - r.x) < 2 && Math.abs(prev.y - r.y) < 2 && Math.abs(prev.w - r.w) < 2 && Math.abs(prev.h - r.h) < 2 ? prev : r));
    // Keep up with late layout (a banner arriving, photos loading) until the step changes.
    const follow = () =>
      measure((r) => {
        if (r) show(r);
        later(follow, 300);
      });
    const place = (r: Rect4, scrolled: boolean) => {
      const scroll = targets.current.get(s.target!)?.scroll?.current as unknown as { scrollTo: (o: { y: number; animated?: boolean }) => void } | null | undefined;
      const visible = r.y >= top && r.y + Math.min(r.h, bottom - top) <= bottom;
      if (visible || !scroll || scrolled) {
        show(r);
        later(follow, 300);
        return;
      }
      // Scroll to the top first (a known position), then down so the target sits a third of the way
      // down the screen.
      scroll.scrollTo({ y: 0, animated: false });
      later(
        () =>
          measure((r0) => {
            if (!r0) return find();
            const offset = Math.max(0, r0.y - top - (bottom - top) / 3);
            if (offset > 0) scroll.scrollTo({ y: offset, animated: false });
            later(() => measure((r1) => (r1 ? place(r1, true) : find())), 120);
          }),
        120,
      );
    };
    const find = () =>
      measure((r) => {
        if (r) place(r, false);
        // Screens may still be loading their data; give them a moment, then show the card alone.
        else if (tries++ < 25) later(find, 100);
        else setLost(true);
      });
    later(find, 380);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [step, steps, insets.top, insets.bottom, height]);

  const value = useMemo(() => ({ register, start, offer }), [register, start, offer]);
  return (
    <TourContext.Provider value={value}>
      {children}
      {step !== null && steps[step] ? (
        <Overlay
          key={step}
          steps={steps}
          step={step}
          rect={rect}
          lost={lost}
          onNext={() => (step + 1 < steps.length ? go(step + 1) : finish())}
          onSkip={finish}
        />
      ) : null}
    </TourContext.Provider>
  );
}

export function useTour(): TourValue {
  const v = useContext(TourContext);
  if (!v) throw new Error('useTour must be used inside TourProvider');
  return v;
}

/** Marks something the tour can point at. It measures the box around its children. */
export function TourTarget({ id, scroll, children }: { id: TargetId; /** The page's scroll view, if the target can be scrolled away. */ scroll?: Scroller; children: ReactNode }) {
  const tour = useContext(TourContext);
  const register = tour?.register;
  const ref = useCallback((v: Box | null) => register?.(id, v, scroll), [id, register, scroll]);
  return (
    <View ref={ref} collapsable={false}>
      {children}
    </View>
  );
}

function Overlay({ steps, step, rect, lost, onNext, onSkip }: { steps: Step[]; step: number; rect: Rect4 | null; lost: boolean; onNext: () => void; onSkip: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useScreen();
  const reduce = useReducedMotion();
  const push = usePush();
  const s = steps[step]!;
  const last = step === steps.length - 1;
  const waiting = !!s.target && !rect && !lost;

  // The pulse around the spotlight.
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    pulse.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1, false));
  }, [pulse, reduce]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.9 * (1 - pulse.get()), transform: [{ scale: 1 + pulse.get() * 0.08 }] }));

  const hole = rect ? { x: rect.x - PAD, y: rect.y - PAD, w: rect.w + PAD * 2, h: rect.h + PAD * 2 } : null;
  const r = hole ? Math.min(28, hole.h / 2) : 0;
  // The card goes below the spotlight, else above it, else (a tall target) inside its bottom edge.
  const CARD = 240;
  const roomBelow = hole ? height - insets.bottom - (hole.y + hole.h) - 18 : 0;
  const roomAbove = hole ? hole.y - insets.top - 18 : 0;
  const cardPos = !hole
    ? { top: height / 2 - CARD / 2 }
    : roomBelow >= CARD
      ? { top: hole.y + hole.h + 18 }
      : roomAbove >= CARD
        ? { bottom: height - hole.y + 18 }
        : { bottom: Math.max(height - (hole.y + hole.h) + 24, insets.bottom + 16) };

  return (
    <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={[StyleSheet.absoluteFill, { zIndex: 1000 }]}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <Mask id="tour-hole">
            <Rect x={0} y={0} width={width} height={height} fill="#fff" />
            {hole ? <Rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx={r} ry={r} fill="#000" /> : null}
          </Mask>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="rgba(6,6,10,0.74)" mask="url(#tour-hole)" />
      </Svg>
      {/* Taps outside the card go nowhere: the tour is the only thing on screen. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => undefined} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />

      {hole ? (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', left: hole.x, top: hole.y, width: hole.w, height: hole.h, borderRadius: r, borderWidth: 2, borderColor: c.tint }} />
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: hole.x - 6, top: hole.y - 6, width: hole.w + 12, height: hole.h + 12, borderRadius: r + 6, borderWidth: 2, borderColor: c.tint }, ring]} />
        </>
      ) : null}

      {waiting ? null : (
        <Animated.View entering={reduce ? undefined : FadeInDown.duration(320)} style={[{ position: 'absolute', left: space.lg, right: space.lg }, cardPos]}>
          <Glass style={{ borderRadius: 30, padding: space.lg, gap: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Icon name={s.icon} size={26} color={c.tint} />
              <View style={{ flex: 1 }}>
                <Text variant="title3" weight="800">
                  {s.title}
                </Text>
                <Dots at={step} of={steps.length} />
              </View>
              {last ? null : (
                <Pressable onPress={onSkip} hitSlop={10} accessibilityRole="button" accessibilityLabel="Skip the tour">
                  <Text variant="subheadline" weight="700" color="secondaryLabel">
                    Skip
                  </Text>
                </Pressable>
              )}
            </View>
            <Text variant="callout" color="secondaryLabel" style={{ lineHeight: 22 }}>
              {s.body}
            </Text>
            {last && push.status === 'off' ? (
              <Pressable
                onPress={() => {
                  haptic.tap();
                  void push.enable();
                }}
                disabled={push.busy}
                accessibilityRole="button"
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, paddingHorizontal: space.md, borderRadius: 24, backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
              >
                <Icon name="bell" size={16} color={c.tint} />
                <Text variant="subheadline" weight="700" style={{ flex: 1 }}>
                  Nudge me now and then
                </Text>
                <Icon name="chevron" size={12} color={c.secondaryLabel} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                haptic.tap();
                onNext();
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, backgroundColor: c.tint, opacity: pressed ? 0.85 : 1 })}
            >
              <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
                {last ? 'Got It' : step === 0 ? 'Show Me' : 'Next'}
              </Text>
              {last ? null : <Icon name="arrowRight" size={14} color="#FFFFFF" />}
            </Pressable>
          </Glass>
        </Animated.View>
      )}
    </Animated.View>
  );
}

function Dots({ at, of }: { at: number; of: number }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 5, marginTop: 5 }} accessibilityLabel={`Step ${at + 1} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <View key={i} style={{ width: i === at ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i <= at ? c.tint : c.fillStrong, opacity: i < at ? 0.5 : 1 }} />
      ))}
    </View>
  );
}
