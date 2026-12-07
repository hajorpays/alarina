import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from './icon';
import { haptic, Text } from './primitives';

/**
 * Shown when a screen crashes, in place of a blank page or developer errors. It never shows the
 * error itself (it can hold private data), only a short reference to quote to support, and two
 * ways on: try the screen again, or go back to Discover.
 */
export function CrashScreen({ retry }: { retry: () => Promise<void> | void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  // A short code to quote to support; nothing about the error itself.
  const [ref] = useState(() => Math.random().toString(36).slice(2, 8).toUpperCase());

  async function again() {
    haptic.tap();
    setBusy(true);
    try {
      await retry();
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top, paddingBottom: insets.bottom + space.lg, paddingHorizontal: space.xl }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <Animated.View entering={reduce ? undefined : FadeIn.duration(400)}>
          <Icon name="warning" size={56} color={c.tint} duo bounce />
        </Animated.View>
        <Animated.View entering={reduce ? undefined : FadeInDown.delay(80).duration(400)} style={{ alignItems: 'center', gap: space.sm }}>
          <Text variant="title2" weight="800" align="center">
            Something went wrong
          </Text>
          <Text variant="body" color="secondaryLabel" align="center" style={{ maxWidth: 300 }}>
            This screen hit a snag. Your chats and data are safe.
          </Text>
        </Animated.View>
      </View>

      <Animated.View entering={reduce ? undefined : FadeInDown.delay(160).duration(400)} style={{ gap: space.md }}>
        <Pressable
          onPress={() => void again()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Try again"
          style={({ pressed }) => ({ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, opacity: busy ? 0.6 : pressed ? 0.85 : 1 })}
        >
          <Text variant="headline" weight="700" style={{ color: '#FFFFFF' }}>
            {busy ? 'Trying…' : 'Try again'}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            haptic.tap();
            router.replace('/discover');
          }}
          accessibilityRole="button"
          accessibilityLabel="Go to Discover"
          style={({ pressed }) => ({ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
        >
          <Text variant="headline" weight="600">
            Go to Discover
          </Text>
        </Pressable>
        <Text variant="caption1" color="tertiaryLabel" align="center" selectable>
          Reference {ref}
        </Text>
      </Animated.View>
    </View>
  );
}
