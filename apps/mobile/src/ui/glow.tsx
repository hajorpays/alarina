import { useEffect, useId } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useIsDark } from '@/theme/use-theme';

/** A soft round glow of one colour that fades to nothing at its edge. */
export function Glow({ size, color = '#FF6B5E', opacity, style }: { size: number; color?: string; opacity?: number; style?: StyleProp<ViewStyle> }) {
  const id = useId().replace(/:/g, '');
  const dark = useIsDark();
  const o = opacity ?? (dark ? 0.32 : 0.42);
  return (
    <View pointerEvents="none" style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={o} />
            <Stop offset="0.5" stopColor={color} stopOpacity={o * 0.4} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const BLOBS = [
  { color: '#FF6B5E', size: 1.0, x: -0.35, y: -0.45, dx: 0.16, dy: 0.1, dur: 9000 },
  { color: '#FFB08F', size: 0.85, x: 0.45, y: -0.25, dx: -0.18, dy: 0.14, dur: 11000 },
  { color: '#FF7A9A', size: 0.7, x: 0.1, y: 0.2, dx: 0.14, dy: -0.12, dur: 13000 },
] as const;

/**
 * Warm coral light drifting over the screen's own background, so it follows light and dark mode.
 * Decoration only: still under Reduce Motion.
 */
export function Aurora({ width, height, style }: { width: number; height: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden' }, style]}>
      {BLOBS.map((b, i) => (
        <Blob key={i} blob={b} width={width} height={height} still={reduce} />
      ))}
    </View>
  );
}

function Blob({ blob, width, height, still }: { blob: (typeof BLOBS)[number]; width: number; height: number; still: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (!still) t.set(withRepeat(withTiming(1, { duration: blob.dur, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [still, t, blob.dur]);
  const d = Math.max(width, height) * blob.size;
  const move = useAnimatedStyle(() => ({
    transform: [{ translateX: (blob.x + blob.dx * t.get()) * width }, { translateY: (blob.y + blob.dy * t.get()) * height }],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, move]}>
      <Glow size={d} color={blob.color} />
    </Animated.View>
  );
}
