import { useEffect, useMemo } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Mascot, type MascotName } from '@/ui/mascot';
import { haptic, Text } from '@/ui/primitives';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const SIZE = 184;
const STROKE = 6;
const R = (SIZE - STROKE) / 2;
const LEN = 2 * Math.PI * R;
/** When the ring closes and the burst goes off, in ms from mount. */
const RING_MS = 900;
const PARTICLES = 34;
/** A fixed scatter (pure, so the same every render): 0..1 from an index and a salt. */
const rand = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * The end of setup, made to feel like a win (ADR 0039 guided setup). One beat, the way iOS marks
 * a finish (Apple Pay's tick, the Fitness ring closing): your photo inside a ring that fills and
 * closes, a check that pops on, one success haptic, a short burst of flat confetti, then the
 * single next step. Reduce Motion shows the finished state at once with no burst.
 */
export function SetupWin({
  title,
  goal,
  next,
  cta,
  onContinue,
  photo,
  buddy,
  onLoveType,
}: {
  /** ADR 0072: a quiet extra, "Find your love type", that opens the Love profile. */
  onLoveType?: () => void;
  title: string;
  /** "someone serious about marriage" etc., or null. */
  goal: string | null;
  /** One line on what to do first. */
  next: string;
  cta: string;
  onContinue: () => void;
  /** They added a photo: show it in the ring. Otherwise their companion. */
  photo: boolean;
  buddy: MascotName;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const ring = useSharedValue(reduce ? 1 : 0);
  const seal = useSharedValue(reduce ? 1 : 0);
  const burst = useSharedValue(0);
  const breathe = useSharedValue(1);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(title);
    if (reduce) {
      haptic.success();
      return;
    }
    ring.value = withTiming(1, { duration: RING_MS, easing: Easing.bezier(0.65, 0, 0.35, 1) });
    seal.value = withDelay(RING_MS - 60, withSpring(1, { damping: 11, stiffness: 220, mass: 0.7 }));
    burst.value = withDelay(RING_MS - 60, withTiming(1, { duration: 1500, easing: Easing.out(Easing.quad) }));
    breathe.value = withDelay(RING_MS - 60, withSequence(withTiming(1.06, { duration: 140 }), withSpring(1, { damping: 8, stiffness: 180 })));
    const t = setTimeout(haptic.success, RING_MS - 40);
    return () => clearTimeout(t);
  }, [reduce, ring, seal, burst, breathe, title]);

  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: LEN * (1 - ring.value) }));
  const sealStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, seal.value * 2), transform: [{ scale: 0.3 + 0.7 * seal.value }] }));
  const photoStyle = useAnimatedStyle(() => ({ transform: [{ scale: breathe.value }] }));

  // Flat colours only: the brand coral, the text colour and one warm accent. Fixed per mount.
  const pieces = useMemo(
    () =>
      Array.from({ length: PARTICLES }, (_, i) => {
        const angle = (i / PARTICLES) * Math.PI * 2 + (rand(i, 1) - 0.5) * 0.5;
        const dist = 110 + rand(i, 2) * 90;
        return {
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist - 30,
          spin: (rand(i, 3) - 0.5) * 540,
          w: 5 + rand(i, 4) * 5,
          h: i % 3 === 0 ? 5 + rand(i, 5) * 3 : 10 + rand(i, 6) * 6,
          round: i % 3 === 0,
          color: [c.tint, c.tint, c.label, '#FFB547'][i % 4]!,
        };
      }),
    [c.tint, c.label],
  );

  // "First step: …" arrives as one line; the card says "Your first step" itself.
  const step = next.replace(/^First step:\s*/i, '');
  const step0 = step.charAt(0).toUpperCase() + step.slice(1);
  const ready: { icon: IconName; color: string; title: string; line: string }[] = [
    { icon: 'checkCircle', color: c.green, title: 'Profile ready', line: 'Your photo and answers are saved.' },
    goal
      ? { icon: 'lock', color: c.tint, title: 'Private by default', line: 'Only people who fit you can see you. Nobody can search for you.' }
      : { icon: 'lock', color: c.tint, title: 'Private by default', line: 'Nobody can search for you. You choose who joins your circles.' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top, paddingBottom: insets.bottom + space.md }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.lg, paddingVertical: space.xl, gap: space.xxl }} showsVerticalScrollIndicator={false} bounces={false}>
        {/* The moment: your photo, the ring closing, the check. */}
        <View style={{ alignItems: 'center', gap: space.lg }}>
          <View style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {reduce ? null : pieces.map((p, i) => <Piece key={i} p={p} t={burst} />)}
            <Svg width={SIZE} height={SIZE} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
              <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={c.fill} strokeWidth={STROKE} fill="none" />
              <AnimatedCircle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={c.tint} strokeWidth={STROKE} strokeLinecap="round" fill="none" strokeDasharray={LEN} animatedProps={ringProps} />
            </Svg>
            <Animated.View style={[{ width: SIZE - STROKE * 2 - 12, height: SIZE - STROKE * 2 - 12, borderRadius: SIZE, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface }, photoStyle]}>
              {photo ? <PersonPhoto own style={{ width: '100%', height: '100%' }} /> : <Mascot name={buddy} size={120} mood="cheer" />}
            </Animated.View>
            {/* A badge on a photo: one of the allowed exceptions to bare icons (docs/brand.md › Icons). */}
            <Animated.View style={[{ position: 'absolute', right: 10, bottom: 10, width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, borderWidth: 4, borderColor: c.background }, sealStyle]}>
              <Icon name="check" size={18} color="#FFFFFF" weight="bold" />
            </Animated.View>
          </View>

          <Animated.View entering={reduce ? undefined : FadeInDown.delay(RING_MS + 80).duration(420)} style={{ alignItems: 'center', gap: 6 }}>
            <Text variant="largeTitle" weight="800" align="center" accessibilityRole="header" style={{ fontFamily: rounded, letterSpacing: -0.5 }}>
              {title}
            </Text>
            {goal ? (
              <Text variant="title3" weight="700" align="center" style={{ fontFamily: rounded, color: c.tint }}>
                {`Meet ${goal}`}
              </Text>
            ) : null}
          </Animated.View>
        </View>

        {/* What's ready: two calm rows, each a bold label with a quiet line under it. */}
        <Animated.View entering={reduce ? undefined : FadeInDown.delay(RING_MS + 300).duration(420)} style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, paddingHorizontal: space.lg }}>
          {ready.map((r, i) => (
            <View key={r.title} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.lg, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
              <View style={{ paddingTop: 2 }}>
                <Icon name={r.icon} size={20} color={r.color} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="headline" weight="700">
                  {r.title}
                </Text>
                <Text variant="subheadline" color="secondaryLabel">
                  {r.line}
                </Text>
              </View>
            </View>
          ))}
        </Animated.View>

        {/* The one thing to do next, said by your companion. */}
        <Animated.View entering={reduce ? undefined : FadeInDown.delay(RING_MS + 460).duration(420)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1.5, borderColor: c.tint }}>
          <Mascot name={buddy} size={52} mood="happy" still />
          <View style={{ flex: 1, gap: 3 }}>
            <Text variant="caption1" weight="800" style={{ color: c.tint, letterSpacing: 0.8, textTransform: 'uppercase' }}>
              Your first step
            </Text>
            <Text variant="body" weight="600">
              {step0}
            </Text>
          </View>
        </Animated.View>
      </ScrollView>

      <Animated.View entering={reduce ? undefined : FadeInDown.delay(RING_MS + 560).duration(420)} style={{ paddingHorizontal: space.lg }}>
        <Pressable
          onPress={() => {
            haptic.impact();
            onContinue();
          }}
          accessibilityRole="button"
          accessibilityLabel={cta}
          style={({ pressed }) => ({ height: 56, borderRadius: 28, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, backgroundColor: c.tint, opacity: pressed ? 0.88 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}
        >
          <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
            {cta}
          </Text>
          <Icon name="arrowRight" size={15} color="#FFFFFF" />
        </Pressable>
        {onLoveType ? (
          <Pressable onPress={() => { haptic.tap(); onLoveType(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Find your love type. Five quick questions" style={({ pressed }) => ({ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingTop: space.md, opacity: pressed ? 0.5 : 1 })}>
            <Icon name="heart" size={14} color={c.tint} />
            <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
              Find your love type
            </Text>
            <Text variant="subheadline" color="secondaryLabel">
              · 1 min
            </Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

interface PieceSpec {
  dx: number;
  dy: number;
  spin: number;
  w: number;
  h: number;
  round: boolean;
  color: string;
}

/** One bit of confetti: flies out from behind the photo, falls a little, fades. */
function Piece({ p, t }: { p: PieceSpec; t: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const v = t.value;
    return {
      opacity: v === 0 ? 0 : v < 0.75 ? 1 : 1 - (v - 0.75) / 0.25,
      transform: [{ translateX: p.dx * v }, { translateY: p.dy * v + 120 * v * v }, { rotate: `${p.spin * v}deg` }, { scale: 0.6 + 0.4 * Math.min(1, v * 4) }],
    };
  });
  return <Animated.View style={[{ position: 'absolute', width: p.w, height: p.h, borderRadius: p.round ? p.w : 2, backgroundColor: p.color }, style]} />;
}
