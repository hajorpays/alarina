import { useEffect, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';
import { DUR, Pulse } from './motion';
import { haptic, Text } from './primitives';

const HEIGHT = 56;
const BUMP = 18;

/**
 * Hold to confirm (docs/motion.md): for actions that can't be undone. Press and hold and the
 * button fills like water in a tank, its surface gently moving; let go early and it drains back
 * and nothing happens. Full, it runs the action with a success haptic and a pulse. Screen
 * readers can't hold, so their "activate" runs it straight away (the label says what it does).
 */
export function HoldButton({
  title,
  holdTitle = 'Keep holding…',
  icon = 'trash',
  onConfirm,
  disabled,
  holdMs = 1200,
  color,
  style,
}: {
  title: string;
  holdTitle?: string;
  icon?: IconName;
  onConfirm: () => void;
  disabled?: boolean;
  holdMs?: number;
  /** The water's colour; red by default. */
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const water = color ?? c.red;
  const level = useSharedValue(0);
  const wave = useSharedValue(0);
  const [holding, setHolding] = useState(false);
  const [width, setWidth] = useState(0);
  const [beat, setBeat] = useState(0);

  useEffect(() => {
    if (!holding || reduce) return;
    wave.set(0);
    wave.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1));
    return () => cancelAnimation(wave);
  }, [holding, reduce, wave]);

  const done = () => {
    setHolding(false);
    haptic.success();
    setBeat((b) => b + 1);
    onConfirm();
    level.set(withTiming(0, { duration: DUR.slow, easing: Easing.out(Easing.quad) }));
  };

  const start = () => {
    if (disabled) return;
    haptic.tap();
    setHolding(true);
    const left = holdMs * (1 - level.get());
    level.set(
      withTiming(1, { duration: left, easing: Easing.inOut(Easing.quad) }, (finished) => {
        if (finished) scheduleOnRN(done);
      }),
    );
  };

  const stop = () => {
    if (level.get() >= 1) return;
    setHolding(false);
    // Drains back quicker than it filled.
    level.set(withTiming(0, { duration: Math.max(DUR.base, holdMs * level.get() * 0.4), easing: Easing.out(Easing.cubic) }));
  };

  const fill = useAnimatedStyle(() => ({ height: `${level.get() * 100}%` }));
  const surface = useAnimatedStyle(() => ({ transform: [{ translateX: -wave.get() * BUMP * 2 }], opacity: level.get() > 0.02 && level.get() < 0.98 ? 1 : 0 }));
  const bumps = Math.ceil((width || 400) / (BUMP * 2)) + 3;

  const label = (fg: string) => (
    <View style={{ height: HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <Icon name={icon} size={16} color={fg} />
      <Text variant="headline" weight="700" style={{ color: fg }}>
        {holding ? holdTitle : title}
      </Text>
    </View>
  );

  return (
    <Pulse beat={beat} style={style}>
      <Pressable
        onPressIn={start}
        onPressOut={stop}
        disabled={disabled}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint="Press and hold to confirm"
        accessibilityState={{ disabled: !!disabled }}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'activate' && !disabled && done()}
        style={{ height: HEIGHT, borderRadius: HEIGHT / 2, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: `${water}1A`, opacity: disabled ? 0.45 : 1 }}
      >
        {label(water)}
        {/* The water rising from the bottom with its moving surface, then the label again in white, clipped to the water. */}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: water }, fill]}>
          <Animated.View style={[{ position: 'absolute', top: -BUMP / 2 + 1, left: 0, flexDirection: 'row' }, surface]}>
            {Array.from({ length: bumps }, (_, i) => (
              <View key={i} style={{ width: BUMP * 2, height: BUMP, borderRadius: BUMP, backgroundColor: water, transform: [{ scaleY: i % 2 ? 0.55 : 0.8 }] }} />
            ))}
          </Animated.View>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' }, fill]}>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>{label('#FFFFFF')}</View>
        </Animated.View>
      </Pressable>
    </Pulse>
  );
}
