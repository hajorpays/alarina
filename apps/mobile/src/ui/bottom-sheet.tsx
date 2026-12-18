import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Glass } from './kit';

/**
 * The app's one way to show something on top: a sheet that slides up from the bottom over a
 * dimmed screen, with a grabber. Tap outside or the back button to close.
 */
export function BottomSheet({
  visible,
  onClose,
  children,
  dismissable = true,
  glass = false,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  dismissable?: boolean;
  /** A frosted glass sheet instead of a solid one. */
  glass?: boolean;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={dismissable ? onClose : () => undefined} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View entering={reduce ? undefined : FadeIn.duration(200)} style={StyleSheet.absoluteFill}>
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={dismissable ? onClose : undefined} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          entering={reduce ? undefined : SlideInDown.duration(300).easing(Easing.out(Easing.cubic))}
          accessibilityViewIsModal
          style={{
            alignSelf: 'center',
            width: '100%',
            maxWidth: 520,
            paddingTop: 10,
            paddingHorizontal: space.lg,
            paddingBottom: Math.max(insets.bottom, space.md) + space.sm,
            gap: space.md,
            borderTopLeftRadius: radius.hero,
            borderTopRightRadius: radius.hero,
            borderCurve: 'continuous',
            backgroundColor: glass ? 'transparent' : c.background,
            overflow: 'hidden',
          }}
        >
          {glass ? <Glass style={[StyleSheet.absoluteFill, { borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero }]} /> : null}
          <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: c.fillStrong, marginBottom: space.xs }} />
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
