import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { prefs } from '@/lib/storage';

/**
 * Motion tokens and helpers (docs/motion.md). Use these, never ad-hoc numbers: crisp in, quicker
 * out, 50 ms between rows, less motion the more something is used, none with reduced motion.
 */
export const DUR = { instant: 100, fast: 160, base: 220, slow: 320, morph: 420, sweep: 900 } as const;
export const STAGGER = 50;
export const STAGGER_CAP = 8;
export const EASE_IN = Easing.out(Easing.cubic);
export const EASE_OUT = Easing.in(Easing.cubic);
/** Quick to leave, long soft landing: for one thing turning into another (`morph`). */
export const EASE_MORPH = Easing.bezier(0.22, 0.9, 0.24, 1);

/** Leaving is always quicker than arriving: 70% of the entrance. */
export const exitMs = (enter: number) => Math.round(enter * 0.7);

/** The delay for row `i` of a list: 50 ms apart, capped so long lists don't drag. */
export const stagger = (i: number) => Math.min(Math.max(i, 0), STAGGER_CAP) * STAGGER;

/** Standard entrance/exit pair for a list row or card (fade, with the exit shorter). */
export function rowIn(i: number, reduce: boolean) {
  return reduce ? undefined : FadeIn.delay(stagger(i)).duration(DUR.base).easing(EASE_IN);
}
export function rowOut(reduce: boolean) {
  return reduce ? undefined : FadeOut.duration(exitMs(DUR.fast));
}

/* ───────────── Frequency of use: the more it's used, the less it moves ───────────── */

const uses = new Map<string, number>();
let loaded = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const KEY = 'motion.uses';

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw: unknown = JSON.parse((await prefs.get(KEY)) ?? '{}');
    if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (typeof v === 'number') uses.set(k, v);
  } catch {
    // A fresh count is fine.
  }
}

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void prefs.set(KEY, JSON.stringify(Object.fromEntries(uses))).catch(() => undefined);
  }, 1500);
}

/** 1 for the first few uses, 0.5 once familiar (5+), 0.15 once routine (20+). */
export const familiarity = (n: number) => (n >= 20 ? 0.15 : n >= 5 ? 0.5 : 1);

/**
 * `const { scale, used } = useFamiliar('tabs.circles')`: multiply durations by `scale`, call
 * `used()` each time the control is used. Counts are kept on this device only.
 */
export function useFamiliar(key: string): { scale: number; used: () => void } {
  const [n, setN] = useState(() => uses.get(key) ?? 0);
  useEffect(() => {
    let live = true;
    void load().then(() => live && setN(uses.get(key) ?? 0));
    return () => {
      live = false;
    };
  }, [key]);
  const used = useCallback(() => {
    const next = (uses.get(key) ?? 0) + 1;
    uses.set(key, next);
    setN(next);
    save();
  }, [key]);
  return { scale: familiarity(n), used };
}

/* ───────────── Pulse to confirm ───────────── */

/**
 * Wrap anything that just succeeded; bump `beat` (a counter) to pulse it: 1 → 1.06 → 1, quick.
 * Pair it with `haptic.success()` so success is felt, not just read.
 */
export function Pulse({ beat, children, style }: { beat: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    if (!beat || reduce) return;
    s.set(withSequence(withTiming(1.06, { duration: DUR.fast * 0.6, easing: EASE_IN }), withTiming(1, { duration: DUR.fast, easing: Easing.out(Easing.quad) })));
  }, [beat, reduce, s]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

/* ───────────── Delete collapse ───────────── */

/**
 * `exiting={foldAway}` on a list row: it fades and folds its height to nothing (quick), and the
 * rows below close the gap (give them `layout={closeGap}`). Never a jump.
 */
export const foldAway = (values: { currentHeight: number }) => {
  'worklet';
  return {
    initialValues: { height: values.currentHeight, opacity: 1 },
    animations: { height: withTiming(0, { duration: DUR.fast, easing: EASE_OUT }), opacity: withTiming(0, { duration: exitMs(DUR.fast) }) },
  };
};
export const closeGap = LinearTransition.duration(DUR.base).easing(EASE_IN);

/* ───────────── Liquid heart ───────────── */

/**
 * The heart behaves like liquid in glass (docs/motion.md): bump `beat` and it swells, sloshes
 * side to side with a decaying tilt and a little squash, then settles. The one allowed wobble.
 */
export function Liquid({ beat, children }: { beat: number; children: ReactNode }) {
  const reduce = useReducedMotion();
  const tilt = useSharedValue(0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  useEffect(() => {
    if (!beat || reduce) return;
    const t = (to: number, ms: number) => withTiming(to, { duration: ms, easing: Easing.inOut(Easing.sin) });
    tilt.set(withSequence(t(-14, 90), t(11, 140), t(-7, 130), t(4, 120), t(-1.5, 110), t(0, 100)));
    sx.set(withSequence(t(1.22, 110), t(0.94, 140), t(1.06, 130), t(0.98, 120), t(1, 120)));
    sy.set(withSequence(t(1.16, 110), t(1.02, 140), t(0.96, 130), t(1.02, 120), t(1, 120)));
  }, [beat, reduce, tilt, sx, sy]);
  const a = useAnimatedStyle(() => ({ transform: [{ rotate: `${tilt.get()}deg` }, { scaleX: sx.get() }, { scaleY: sy.get() }] }));
  return <Animated.View style={a}>{children}</Animated.View>;
}
