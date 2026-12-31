import { useEffect } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useColors } from '@/theme/use-theme';

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export type MascotName = 'Obi' | 'Phebe';

export const mascotName = (name: string | undefined | null): MascotName => (name === 'Obi' ? 'Obi' : 'Phebe');

/**
 * The companion (ADR 0039): a speech bubble with a face, because MyAlárinà means "go-between".
 * Flat and geometric, in the app's colours: a coral bubble, ink eyes, and an ink fila (Obi) or
 * gele (Phebe). It pops in, breathes, blinks and glances around. `onInk` for dark cards: the
 * headwear turns white so it doesn't disappear. Still with reduced motion or `still`.
 */
export function Mascot({ name, size = 96, mood = 'happy', still, onInk, onTint, calm, style }: { name: MascotName; size?: number; mood?: 'happy' | 'cheer' | 'calm'; still?: boolean; onInk?: boolean; /** On coral: a white bubble. */ onTint?: boolean; /** No pop-in: it arrives some other way. */ calm?: boolean; style?: ViewStyle }) {
  const c = useColors();
  const body = onTint ? '#FFFFFF' : c.tint;
  const ink = onTint ? '#111114' : onInk ? '#FFFFFF' : c.label;
  const face = '#111114';
  const reduce = useReducedMotion();
  const moving = !still && !reduce;

  const pop = useSharedValue(moving && !calm ? 0.6 : 1);
  const breathe = useSharedValue(0);
  const blink = useSharedValue(1);
  const look = useSharedValue(0);

  useEffect(() => {
    if (!moving) return;
    if (!calm) pop.set(withSpring(1, { damping: 9, stiffness: 180 }));
    breathe.set(withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.sin) }), -1, true));
    blink.set(withRepeat(withSequence(withDelay(3200, withTiming(0.08, { duration: 80 })), withTiming(1, { duration: 110 })), -1));
    look.set(
      withRepeat(
        withSequence(
          withDelay(2200, withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) })),
          withDelay(900, withTiming(-1, { duration: 320, easing: Easing.inOut(Easing.cubic) })),
          withDelay(800, withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) })),
        ),
        -1,
      ),
    );
  }, [moving, calm, pop, breathe, blink, look]);

  // A soft squash and stretch, like it's breathing.
  const motion = useAnimatedStyle(() => ({
    transform: [
      { translateY: -3 * breathe.get() },
      { scale: pop.get() },
      { scaleX: 1 + 0.025 * breathe.get() },
      { scaleY: 1 - 0.025 * breathe.get() },
    ],
  }));
  const eyeL = useAnimatedProps(() => ({ height: 18 * blink.get(), y: 52 + 9 * (1 - blink.get()), x: 41 + 2.5 * look.get() }));
  const eyeR = useAnimatedProps(() => ({ height: 18 * blink.get(), y: 52 + 9 * (1 - blink.get()), x: 69 + 2.5 * look.get() }));
  const glintL = useAnimatedProps(() => ({ cx: 47 + 2.5 * look.get(), opacity: blink.get() > 0.5 ? 1 : 0 }));
  const glintR = useAnimatedProps(() => ({ cx: 75 + 2.5 * look.get(), opacity: blink.get() > 0.5 ? 1 : 0 }));

  return (
    <View style={[{ width: size, height: size }, style]} accessibilityRole="image" accessibilityLabel={name}>
      <Animated.View style={[{ width: size, height: size, transformOrigin: 'bottom' }, motion]}>
        <Svg width={size} height={size} viewBox="0 0 120 120">
          {/* Body: a rounded bubble with a tail. */}
          <Path d="M28 90 L22 112 L50 96 Z" fill={body} />
          <Rect x={12} y={26} width={96} height={76} rx={36} fill={body} />

          {/* Headwear: Obi's fila folds to one side; Phebe's gele rises into a fan. */}
          {name === 'Obi' ? (
            <>
              <Path d="M30 34 C32 14 70 6 92 20 C96 23 96 28 92 30 C76 26 52 26 34 38 Z" fill={ink} />
              <Rect x={86} y={16} width={16} height={10} rx={5} fill={ink} transform="rotate(24 94 21)" />
            </>
          ) : (
            <>
              <Path d="M18 38 C24 18 96 14 102 36 C82 28 40 28 18 38 Z" fill={ink} />
              <Path d="M72 22 C70 8 84 2 92 10 C86 12 80 16 76 24 Z" fill={ink} />
              <Path d="M80 24 C88 10 104 12 104 24 C96 22 88 24 82 28 Z" fill={ink} />
            </>
          )}

          {/* Eyes: tall ink pills with a glint; they blink and glance. */}
          <AnimatedRect width={10} rx={5} fill={face} animatedProps={eyeL} x={41} y={52} height={18} />
          <AnimatedRect width={10} rx={5} fill={face} animatedProps={eyeR} x={69} y={52} height={18} />
          <AnimatedCircle cy={56} r={2.2} fill="#FFFFFF" animatedProps={glintL} cx={47} />
          <AnimatedCircle cy={56} r={2.2} fill="#FFFFFF" animatedProps={glintR} cx={75} />

          {/* Mouth */}
          {mood === 'cheer' ? (
            <Path d="M50 78 C50 90 70 90 70 78 Z" fill={face} />
          ) : mood === 'calm' ? (
            <Path d="M54 82 L66 82" stroke={face} strokeWidth={4} strokeLinecap="round" />
          ) : (
            <Path d="M50 79 Q60 88 70 79" stroke={face} strokeWidth={4} strokeLinecap="round" fill="none" />
          )}
        </Svg>
      </Animated.View>
    </View>
  );
}
