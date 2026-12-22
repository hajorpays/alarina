import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, { Easing, FadeOutUp, LinearTransition, SlideInUp, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { DUR, EASE_IN, exitMs } from './motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsDark } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';
import { haptic, Text } from './primitives';
import { currentToasts, subscribeToasts, toast, type ToastItem, type ToastTone } from './toast-store';

const SHOW_MS = 4200;

const TONES: Record<ToastTone, { icon: IconName; colors: string; label: string }> = {
  // Solid, deep enough for white text (WCAG AA for bold text) in light and dark.
  error: { icon: 'xmark', colors: '#D9343A', label: 'Couldn’t do that' },
  success: { icon: 'check', colors: '#17895A', label: 'Done' },
  info: { icon: 'info', colors: '#3460D6', label: 'Heads up' },
};

/**
 * Mounted once in the root layout. The newest toast sits in front; older ones compress into a
 * pile behind it (smaller, lower, dimmer). Tap the pile to fan them out; tap again to fold.
 */
export function ToastHost() {
  const list = useSyncExternalStore(subscribeToasts, currentToasts, currentToasts);
  const insets = useSafeAreaInsets();
  const [fanned, setFanned] = useState(false);
  const open = fanned && list.length > 1;
  if (!list.length) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 6, zIndex: 1000 }]}>
      <View pointerEvents="box-none" style={{ width: '100%', alignItems: 'center' }}>
        {list.map((t, depth) => (
          <ToastCard key={t.id} t={t} depth={depth} open={open} count={list.length} onToggle={() => setFanned((o) => !o)} />
        ))}
      </View>
    </View>
  );
}

/** A solid coloured card (green, red or blue by kind) with white text, so it stands out on any screen. */
function ToastCard({ t, depth, open, count, onToggle }: { t: ToastItem; depth: number; open: boolean; count: number; onToggle: () => void }) {
  const dark = useIsDark();
  const reduce = useReducedMotion();
  const tone = TONES[t.tone];
  const drag = useSharedValue(0);
  const left = useSharedValue(1);
  const place = useSharedValue(0);
  // Compressed: each older toast tucks 9 pt lower, 5% smaller and dimmer. Open: a plain column.
  useEffect(() => {
    place.set(withTiming(depth, { duration: reduce ? 0 : DUR.base, easing: EASE_IN }));
  }, [depth, place, reduce]);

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
      else drag.set(withTiming(0, { duration: DUR.base, easing: EASE_IN }));
    });
  const style = useAnimatedStyle(() => {
    const d = place.get();
    const y = open ? d * 86 : d * 9;
    const scale = open ? 1 : 1 - d * 0.05;
    const fade = open ? 1 : 1 - d * 0.28;
    return { transform: [{ translateY: drag.get() + y }, { scale }], opacity: fade * (1 + Math.min(drag.get(), 0) / 120) };
  });
  const bar = useAnimatedStyle(() => ({ width: `${left.get() * 100}%` }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        entering={reduce ? undefined : SlideInUp.duration(DUR.base).easing(Easing.out(Easing.cubic))}
        exiting={reduce ? undefined : FadeOutUp.duration(exitMs(DUR.base))}
        layout={reduce ? undefined : LinearTransition.duration(DUR.base)}
        pointerEvents={depth && !open ? 'none' : 'auto'}
        style={[
          {
            position: depth ? 'absolute' : 'relative',
            top: depth ? 0 : undefined,
            zIndex: 10 - depth,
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
        <Pressable onPress={() => (count > 1 && depth === 0 && !open ? onToggle() : toast.dismiss(t.id))} accessibilityRole="alert" accessibilityLiveRegion="assertive" accessibilityLabel={`${tone.label}. ${t.message}`} accessibilityHint={count > 1 && depth === 0 && !open ? `Tap to see all ${count}` : 'Tap to dismiss'}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 12, paddingRight: 14 }}>
            <View style={{ width: 26, alignItems: 'center' }}>
              <Icon name={tone.icon} size={22} color="#FFFFFF" />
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
