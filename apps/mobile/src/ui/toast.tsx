import { useEffect, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, { Easing, FadeOutUp, SlideInUp, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsDark } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';
import { haptic, Text } from './primitives';
import { currentToast, subscribeToasts, toast, type ToastItem, type ToastTone } from './toast-store';

const SHOW_MS = 4200;

const TONES: Record<ToastTone, { icon: IconName; colors: string; label: string }> = {
  // Solid, deep enough for white text (WCAG AA for bold text) in light and dark.
  error: { icon: 'xmark', colors: '#D9343A', label: 'Couldn’t do that' },
  success: { icon: 'check', colors: '#17895A', label: 'Done' },
  info: { icon: 'info', colors: '#3460D6', label: 'Heads up' },
};

/** Mounted once in the root layout: shows the current toast at the top, above every screen. */
export function ToastHost() {
  const t = useSyncExternalStore(subscribeToasts, currentToast, currentToast);
  const insets = useSafeAreaInsets();
  if (!t) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 6, alignItems: 'center', zIndex: 1000 }]}>
      <ToastCard key={t.id} t={t} />
    </View>
  );
}

/** A solid coloured card (green, red or blue by kind) with white text, so it stands out on any screen. */
function ToastCard({ t }: { t: ToastItem }) {
  const dark = useIsDark();
  const reduce = useReducedMotion();
  const tone = TONES[t.tone];
  const drag = useSharedValue(0);
  const left = useSharedValue(1);

  useEffect(() => {
    if (t.tone === 'error') haptic.warning();
    else if (t.tone === 'success') haptic.success();
    left.set(withTiming(0, { duration: SHOW_MS, easing: Easing.linear }));
    const timer = setTimeout(() => toast.dismiss(t.id), SHOW_MS);
    return () => clearTimeout(timer);
  }, [t.id, t.tone, left]);

  // Flick it up to dismiss; a small pull down springs back.
  const pan = Gesture.Pan()
    .onUpdate((e) => {
      drag.set(Math.min(e.translationY, 0) + Math.max(e.translationY, 0) * 0.2);
    })
    .onEnd((e) => {
      if (e.translationY < -24 || e.velocityY < -500) scheduleOnRN(toast.dismiss, t.id);
      else drag.set(withSpring(0));
    });
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: drag.get() }], opacity: 1 + Math.min(drag.get(), 0) / 120 }));
  const bar = useAnimatedStyle(() => ({ width: `${left.get() * 100}%` }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        entering={reduce ? undefined : SlideInUp.duration(240).easing(Easing.out(Easing.cubic))}
        exiting={reduce ? undefined : FadeOutUp.duration(200)}
        style={[
          {
            width: '92%',
            maxWidth: 440,
            borderRadius: 22,
            borderCurve: 'continuous',
            backgroundColor: tone.colors,
            shadowColor: dark ? '#000000' : tone.colors,
            shadowOpacity: dark ? 0.5 : 0.35,
            shadowRadius: 20,
            shadowOffset: { width: 0, height: 8 },
            elevation: 12,
          },
          style,
        ]}
      >
        <Pressable onPress={() => toast.dismiss(t.id)} accessibilityRole="alert" accessibilityLiveRegion="assertive" accessibilityLabel={`${tone.label}. ${t.message}`} accessibilityHint="Tap to dismiss">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 12, paddingRight: 14 }}>
            <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
              <Icon name={tone.icon} size={14} color={tone.colors} />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>
                {tone.label}
              </Text>
              <Text variant="footnote" weight="500" numberOfLines={3} style={{ color: 'rgba(255,255,255,0.92)' }}>
                {t.message}
              </Text>
            </View>
            <Icon name="close" size={11} color="rgba(255,255,255,0.8)" />
          </View>
          <View style={{ height: 2, marginHorizontal: 16, marginBottom: 6, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' }}>
            <Animated.View style={[{ height: 2, borderRadius: 1, backgroundColor: '#FFFFFF' }, bar]} />
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}
