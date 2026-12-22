import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useColors } from '@/theme/use-theme';
import { PersonPhoto } from './kit';
import { DUR, EASE_IN, exitMs } from './motion';
import { Text } from './primitives';

/**
 * Avatar fan-out (docs/motion.md): overlapping faces that spread apart while you hover (web) or
 * press (phone), first face first and the rest 30 ms behind, then close up again.
 */
export function AvatarStack({ people, size = 28, max = 5, onPress }: { people: { userId: string; name?: string | null }[]; size?: number; max?: number; onPress?: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  const [on, setOn] = useState(false);
  const fan = (next: boolean) => !reduce && setOn(next);
  return (
    <Pressable
      onHoverIn={() => fan(true)}
      onHoverOut={() => fan(false)}
      onPressIn={() => fan(true)}
      onPressOut={() => fan(false)}
      onPress={onPress}
      disabled={!onPress && !shown.length}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={people.map((p) => p.name).filter(Boolean).join(', ')}
      style={{ flexDirection: 'row', alignItems: 'center' }}
    >
      {shown.map((p, i) => (
        <Face key={p.userId} id={p.userId} i={i} size={size} on={on} ring={c.background} />
      ))}
      {more > 0 ? (
        <Face i={shown.length} size={size} on={on} ring={c.background}>
          <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.fillStrong, alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="caption2" weight="800" color="secondaryLabel">{`+${more}`}</Text>
          </View>
        </Face>
      ) : null}
    </Pressable>
  );
}

function Face({ id, i, size, on, ring, children }: { id?: string; i: number; size: number; on: boolean; ring: string; children?: ReactNode }) {
  const overlap = size * 0.34;
  const gap = size * 0.14;
  const t = useSharedValue(0);
  // Each face follows 30 ms after the one before it (follow-through); closing is quicker.
  useEffect(() => {
    t.set(withDelay(on ? i * 30 : 0, withTiming(on ? 1 : 0, { duration: on ? DUR.base : exitMs(DUR.base), easing: EASE_IN })));
  }, [on, i, t]);
  const a = useAnimatedStyle(() => ({ marginLeft: i ? -overlap + (overlap + gap) * t.get() : 0 }));
  return (
    <Animated.View style={[{ zIndex: 20 - i, borderRadius: size / 2 + 2, borderWidth: 2, borderColor: ring }, a]}>
      {children ?? <PersonPhoto userId={id} style={{ width: size, height: size, borderRadius: size / 2 }} />}
    </Animated.View>
  );
}
