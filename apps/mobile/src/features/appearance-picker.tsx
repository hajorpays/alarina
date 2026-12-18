import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';
import { setAppearance, useAppearance, type AppearanceChoice } from '@/lib/appearance';
import { radius } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

const OPTIONS: { key: AppearanceChoice; label: string; icon: IconName }[] = [
  { key: 'light', label: 'Light', icon: 'sun' },
  { key: 'dark', label: 'Dark', icon: 'moon' },
  { key: 'system', label: 'Auto', icon: 'autoMode' },
];

/** Light, Dark or Auto (follow the phone), with a sliding pill. */
export function AppearancePicker() {
  const c = useColors();
  const dark = useIsDark();
  const reduce = useReducedMotion();
  const choice = useAppearance();
  const [w, setW] = useState(0);
  const index = OPTIONS.findIndex((o) => o.key === choice);
  const seg = w ? (w - 8) / OPTIONS.length : 0;
  const pill = useAnimatedStyle(() => ({
    width: seg,
    transform: [{ translateX: reduce ? index * seg : withTiming(index * seg, { duration: 180, easing: Easing.out(Easing.cubic) }) }],
  }));
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', padding: 4, borderRadius: radius.lg + 4, borderCurve: 'continuous', backgroundColor: c.fill }}>
      {seg ? (
        <Animated.View style={[{ position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: dark ? c.fillStrong : c.surface, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }, pill]} />
      ) : null}
      {OPTIONS.map((o) => {
        const on = o.key === choice;
        return (
          <Pressable
            key={o.key}
            onPress={() => {
              if (on) return;
              haptic.tap();
              setAppearance(o.key);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Appearance: ${o.label}`}
            style={{ flex: 1, height: 64, alignItems: 'center', justifyContent: 'center', gap: 4 }}
          >
            <Icon name={o.icon} size={18} color={on ? c.tint : c.secondaryLabel} />
            <Text variant="footnote" weight={on ? '800' : '600'} style={{ color: on ? c.label : c.secondaryLabel }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
