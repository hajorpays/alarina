import { Image } from 'expo-image';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { DUR, EASE_IN } from '@/ui/motion';
import { haptic } from '@/ui/primitives';

export type MascotName = 'Obi' | 'Phebe';

export const mascotName = (name: string | undefined | null): MascotName => (name === 'Obi' ? 'Obi' : 'Phebe');

/**
 * The companion (ADR 0039): a furry coral speech bubble, because MyAlárinà means "go-between".
 * Obi wears a fila, Phebe a gele. Modelled and rendered in 3D (`docs/mascot/`); not AI images.
 *
 * The pictures are key poses. All the movement is made here, at the screen's own frame rate:
 * breathing, hopping, ducking behind a sheet, waving an arm, turning to look, blinking.
 */
const ART = {
  Obi: {
    peek: [
      require('../../assets/images/mascot/obi-peek-open.webp'),
      require('../../assets/images/mascot/obi-peek-blink.webp'),
      require('../../assets/images/mascot/obi-peek-wink.webp'),
      require('../../assets/images/mascot/obi-peek-happy.webp'),
      require('../../assets/images/mascot/obi-peek-left1.webp'),
      require('../../assets/images/mascot/obi-peek-left2.webp'),
      require('../../assets/images/mascot/obi-peek-right1.webp'),
      require('../../assets/images/mascot/obi-peek-right2.webp'),
    ],
    body: [require('../../assets/images/mascot/obi-body-open.webp'), require('../../assets/images/mascot/obi-body-blink.webp')],
    arm: require('../../assets/images/mascot/obi-arm.webp'),
    stand: require('../../assets/images/mascot/obi-stand.webp'),
    face: require('../../assets/images/mascot/obi-face.webp'),
  },
  Phebe: {
    peek: [
      require('../../assets/images/mascot/phebe-peek-open.webp'),
      require('../../assets/images/mascot/phebe-peek-blink.webp'),
      require('../../assets/images/mascot/phebe-peek-wink.webp'),
      require('../../assets/images/mascot/phebe-peek-happy.webp'),
      require('../../assets/images/mascot/phebe-peek-left1.webp'),
      require('../../assets/images/mascot/phebe-peek-left2.webp'),
      require('../../assets/images/mascot/phebe-peek-right1.webp'),
      require('../../assets/images/mascot/phebe-peek-right2.webp'),
    ],
    body: [require('../../assets/images/mascot/phebe-body-open.webp'), require('../../assets/images/mascot/phebe-body-blink.webp')],
    arm: require('../../assets/images/mascot/phebe-arm.webp'),
    stand: require('../../assets/images/mascot/phebe-stand.webp'),
    face: require('../../assets/images/mascot/phebe-face.webp'),
  },
} as const;

/** Where each pose sits in `peek`. */
const F = { open: 0, blink: 1, wink: 2, happy: 3, left1: 4, left2: 5, right1: 6, right2: 7 } as const;

/** How far down the `peek` picture the sheet's edge sits, and the floor in the standing ones. */
export const LEDGE = 0.75;
/** The shoulder the waving arm turns on, in the picture. */
const SHOULDER = '75.9% 59.3%';

const SPRING = { damping: 11, stiffness: 260, mass: 0.7 } as const;

const pokes = new Set<() => void>();
/** You did something they can see (picked an answer): whoever is on screen hops. */
export function poke() {
  for (const p of pokes) p();
}

/** One picture of the stack, shown when it's the face they're making. */
function Face({ src, i, face, size }: { src: number; i: number; face: SharedValue<number>; size: number }) {
  const style = useAnimatedStyle(() => ({ opacity: face.get() === i ? 1 : 0 }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Image source={src} contentFit="contain" transition={0} style={{ width: size, height: size }} accessible={false} />
    </Animated.View>
  );
}

/**
 * Obi or Phebe, alive. `peek` holds a sheet's edge and ducks behind it as `hide` goes to 1;
 * `wave` stands in the open and waves. They hop when you pick something or touch them.
 * With reduced motion they simply stand there.
 */
export function Fuzzy({ name, pose, size, hide, late = 0 }: { name: MascotName; pose: 'peek' | 'wave'; size: number; hide?: SharedValue<number>; /** The second of a pair starts a moment later. */ late?: number }) {
  const reduce = useReducedMotion();
  const peeks = pose === 'peek';
  const face = useSharedValue(0);
  const breath = useSharedValue(0);
  const tilt = useSharedValue(0);
  const jump = useSharedValue(0); // 1 = top of the hop, below 0 = squashed
  const arm = useSharedValue(0);
  const land = useSharedValue(peeks || reduce ? 0 : 1);

  useEffect(() => {
    if (reduce) return;
    breath.set(withDelay(late, withRepeat(withTiming(1, { duration: 1150, easing: Easing.inOut(Easing.sin) }), -1, true)));
    tilt.set(withDelay(late, withRepeat(withSequence(withTiming(1, { duration: 1700, easing: Easing.inOut(Easing.sin) }), withTiming(-1, { duration: 1700, easing: Easing.inOut(Easing.sin) })), -1, true)));
    // In the open they drop in, squash and spring back.
    land.set(withDelay(late, withTiming(0, { duration: DUR.base, easing: Easing.in(Easing.quad) })));
    if (!peeks) jump.set(withDelay(late + DUR.base, withSequence(withTiming(-1, { duration: 70 }), withSpring(0, SPRING))));
    return () => {
      for (const v of [breath, tilt, jump, arm, land]) cancelAnimation(v);
    };
  }, [reduce, peeks, late, breath, tilt, jump, arm, land]);

  // What they do on their own: blink, look about, wink, wave. Never two alike in a row by timing.
  useEffect(() => {
    if (reduce) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const after = (ms: number, fn: () => void) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };
    const show = (steps: readonly (readonly [number, number])[], done?: () => void) => {
      const [first, ...rest] = steps;
      if (!first) {
        face.set(F.open);
        done?.();
        return;
      }
      face.set(first[0]);
      after(first[1], () => show(rest, done));
    };
    let turn = late ? 1 : 0;
    const live = () => {
      const wait = 1100 + Math.random() * 1300;
      after(wait, () => {
        turn += 1;
        if (!peeks) return show([[F.blink, 110]], live);
        const looks = [
          [[F.blink, 110]],
          [[F.left1, 55], [F.left2, 800], [F.left1, 55]],
          [[F.wink, 420]],
          [[F.right1, 55], [F.right2, 800], [F.right1, 55]],
          [[F.blink, 90], [F.open, 110], [F.blink, 90]],
        ] as const;
        show(looks[turn % looks.length]!, live);
      });
    };
    const wave = () => {
      arm.set(withSequence(withRepeat(withSequence(withTiming(1, { duration: 150, easing: Easing.inOut(Easing.sin) }), withTiming(-0.7, { duration: 190, easing: Easing.inOut(Easing.sin) })), 4), withSpring(0, SPRING)));
      after(3200, wave);
    };
    live();
    if (!peeks) after(late + 380, wave);

    const hop = () => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      jump.set(withDelay(late ? 60 : 0, withSequence(withTiming(-0.8, { duration: 70, easing: EASE_IN }), withTiming(1, { duration: 150, easing: Easing.out(Easing.quad) }), withSpring(0, SPRING))));
      if (peeks) show([[F.happy, 720]], live);
      else {
        wave();
        live();
      }
    };
    pokes.add(hop);
    return () => {
      pokes.delete(hop);
      for (const t of timers) clearTimeout(t);
    };
  }, [reduce, peeks, late, face, arm, jump]);

  const floor = peeks ? LEDGE : 0.95;
  const body = useAnimatedStyle(() => {
    const h = hide ? hide.get() : 0;
    const j = jump.get();
    // A sheet's edge can't show a gap, so there they stretch where in the open they leave the floor.
    const over = Math.max(0, -h) * 0.8;
    const tall = 1 + breath.get() * 0.022 + j * (j < 0 ? 0.14 : peeks ? 0.15 : 0.07) + over;
    return {
      opacity: peeks ? 1 : 1 - land.get(),
      transform: [
        { translateY: Math.max(0, h) * size * LEDGE - (peeks ? 0 : Math.max(0, j) * size * 0.13 + land.get() * size * 0.3) },
        { rotate: `${tilt.get() * (peeks ? 1.1 : 2.2)}deg` },
        { scaleY: tall },
        { scaleX: 1 - (tall - 1) * 0.55 },
      ],
    };
  });
  // Ducked, they're cut off at the edge; up, the paws come over it.
  const clip = useAnimatedStyle(() => ({ height: hide && hide.get() > 0.12 ? size * LEDGE : size * 1.02 }));
  const waving = useAnimatedStyle(() => ({ transform: [{ rotate: `${arm.get() * 17}deg` }] }));
  const art = ART[name];

  return (
    <View pointerEvents="box-none" style={{ width: size, height: size }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -size * 0.1, width: size * 1.2, top: -size * 0.3, paddingTop: size * 0.3, paddingLeft: size * 0.1 }, peeks ? { overflow: 'hidden' } : null]}>
        <Animated.View style={peeks ? clip : { height: size }}>
          <Animated.View style={[{ width: size, height: size, transformOrigin: `50% ${floor * 100}%` }, body]}>
            {peeks ? (
              art.peek.map((src, i) => <Face key={i} src={src} i={i} face={face} size={size} />)
            ) : (
              <>
                <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: SHOULDER }, waving]}>
                  <Image source={art.arm} contentFit="contain" transition={0} style={{ width: size, height: size }} accessible={false} />
                </Animated.View>
                {art.body.map((src, i) => (
                  <Face key={i} src={src} i={i} face={face} size={size} />
                ))}
              </>
            )}
          </Animated.View>
        </Animated.View>
      </Animated.View>
      {/* Only the body takes a touch: the paws hang over the answers. */}
      <Pressable onPress={() => { haptic.tap(); poke(); }} accessibilityRole="image" accessibilityLabel={name} style={{ position: 'absolute', left: size * 0.16, right: size * 0.16, top: 0, height: size * (peeks ? LEDGE : 1) }} />
    </View>
  );
}

/** The companion anywhere in the app: `cheer` waves; small sizes use a tight crop. */
export function Mascot({ name, size = 96, mood = 'happy', still, calm, style }: { name: MascotName; size?: number; mood?: 'happy' | 'cheer' | 'calm'; still?: boolean; /** No pop-in: it arrives some other way. */ calm?: boolean; style?: ViewStyle }) {
  const reduce = useReducedMotion();
  const pops = !still && !calm && !reduce;
  const pop = useSharedValue(pops ? 0.6 : 1);
  const breath = useSharedValue(0);
  useEffect(() => {
    if (pops) pop.set(withSpring(1, SPRING));
    if (!still && !reduce) breath.set(withRepeat(withTiming(1, { duration: 1150, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(breath);
  }, [pops, pop, still, reduce, breath]);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }, { scaleY: 1 + breath.get() * 0.025 }] }));
  if (mood === 'cheer' && !still && size >= 60) {
    return (
      <View style={[{ width: size, height: size }, style]}>
        <Fuzzy name={name} pose="wave" size={size} />
      </View>
    );
  }
  return (
    <View style={[{ width: size, height: size }, style]} accessibilityRole="image" accessibilityLabel={name}>
      <Animated.View style={[{ width: size, height: size, transformOrigin: 'bottom' }, motion]}>
        <Image source={size < 60 ? ART[name].face : ART[name].stand} contentFit="contain" transition={0} style={{ width: size, height: size }} accessible={false} />
      </Animated.View>
    </View>
  );
}
