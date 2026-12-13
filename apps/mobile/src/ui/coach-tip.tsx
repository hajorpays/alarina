import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { prefs } from '@/lib/storage';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';
import { haptic, Text } from './primitives';

/**
 * A one-time tip that sits right above the thing it explains, with a small arrow pointing down at
 * it. Shown once per device for each key, gone for good after "Got It" (or a tap on the thing).
 */
export function CoachTip({ id, icon, text, show = true }: { id: string; icon: IconName; text: string; show?: boolean }) {
  const c = useColors();
  const key = `alarina.tip.${id}`;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!show) return;
    let live = true;
    void prefs.get(key).then((seen) => {
      if (live && seen !== '1') setOpen(true);
    });
    return () => {
      live = false;
    };
  }, [key, show]);

  if (!open || !show) return null;
  const close = () => {
    haptic.tap();
    setOpen(false);
    void prefs.set(key, '1');
  };

  return (
    <Animated.View entering={FadeIn.delay(500).duration(320)} exiting={FadeOut.duration(180)} style={{ alignItems: 'flex-start' }}>
      <View
        accessibilityRole="alert"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 10,
          paddingLeft: 14,
          paddingRight: 8,
          borderRadius: 16,
          borderCurve: 'continuous',
          backgroundColor: c.label,
        }}
      >
        <Icon name={icon} size={16} color={c.background} />
        <Text variant="subheadline" weight="600" style={{ color: c.background, flexShrink: 1 }}>
          {text}
        </Text>
        <Pressable onPress={close} hitSlop={8} accessibilityRole="button" accessibilityLabel="Got it" style={({ pressed }) => ({ paddingHorizontal: 8, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
          <Text variant="subheadline" weight="800" style={{ color: c.tint }}>
            Got It
          </Text>
        </Pressable>
      </View>
      {/* The arrow, pointing at what the tip is about. */}
      <View
        style={{
          marginLeft: 26,
          width: 0,
          height: 0,
          borderLeftWidth: 8,
          borderRightWidth: 8,
          borderTopWidth: 8,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderTopColor: c.label,
        }}
      />
    </Animated.View>
  );
}

/** Marks a tip as seen without showing it (the person already found the feature). */
export function tipSeen(id: string) {
  void prefs.set(`alarina.tip.${id}`, '1');
}
