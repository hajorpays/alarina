import { useEffect, useState } from 'react';
import { BackHandler, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown, useReducedMotion, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { haptic, Text } from './primitives';

/**
 * Every confirmation, choice and short question in the app, as one sheet that slides up from the
 * bottom (never a dialog in the middle of the screen). One host at the root draws whichever is
 * open. Tap outside, Cancel, or the back button to close.
 */
export interface SheetAction {
  label: string;
  onPress: () => void;
  destructive?: boolean;
}

export interface AskButton {
  text: string;
  style?: 'cancel' | 'destructive' | 'default';
  onPress?: () => void;
}

interface Sheet {
  title: string;
  message?: string;
  buttons: AskButton[];
  /** A confirmation: the main button is filled; a list of choices is not. */
  confirm?: boolean;
}

let current: Sheet | null = null;
const listeners = new Set<(s: Sheet | null) => void>();
function show(sheet: Sheet | null) {
  current = sheet;
  listeners.forEach((l) => l(sheet));
}

/** A list of choices. */
export function showActionSheet(title: string, message: string | undefined, actions: SheetAction[]) {
  show({
    title,
    message,
    buttons: [
      ...actions.map((a) => ({ text: a.label, onPress: a.onPress, style: a.destructive ? ('destructive' as const) : ('default' as const) })),
      { text: 'Cancel', style: 'cancel' as const },
    ],
  });
}

/** "Are you sure?" before something that's hard to undo. */
export function confirm(title: string, message: string, confirmLabel: string, onConfirm: () => void, destructive = true) {
  show({
    title,
    message,
    confirm: true,
    buttons: [
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
      { text: 'Cancel', style: 'cancel' },
    ],
  });
}

/** A short question with a few answers. */
export function ask(title: string, message: string | undefined, buttons: AskButton[]) {
  show({ title, message, buttons, confirm: buttons.filter((b) => b.style !== 'cancel').length === 1 });
}

const EXIT_MS = 220;
const HANDOFF_MS = 150;

export function ActionSheetHost() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [sheet, setSheet] = useState<Sheet | null>(current);
  const [visible, setVisible] = useState(!!current);

  useEffect(() => {
    const on = (s: Sheet | null) => {
      if (s) {
        setSheet(s);
        setVisible(true);
        haptic.tap();
      } else {
        setSheet(null);
        // Keep the modal up while the sheet slides away, and a little longer: if a button opens
        // another sheet straight after, the modal never closes and reopens (iOS can get stuck
        // presenting a modal while one is still being dismissed).
        setTimeout(() => setVisible(!!current), reduce ? HANDOFF_MS : EXIT_MS + HANDOFF_MS);
      }
    };
    listeners.add(on);
    return () => void listeners.delete(on);
  }, [reduce]);

  useEffect(() => {
    if (!sheet || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      show(null);
      return true;
    });
    return () => sub.remove();
  }, [sheet]);

  const pick = (b: AskButton) => {
    show(null);
    // Let this sheet close before the next one (or a navigation) opens.
    if (b.onPress) setTimeout(b.onPress, reduce ? 0 : EXIT_MS + 30);
  };

  const actions = sheet?.buttons.filter((b) => b.style !== 'cancel') ?? [];
  const cancel = sheet?.buttons.find((b) => b.style === 'cancel');
  const filled = !!sheet?.confirm;

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => show(null)}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        {sheet ? (
          <Animated.View entering={reduce ? undefined : FadeIn.duration(180)} exiting={reduce ? undefined : FadeOut.duration(EXIT_MS)} style={StyleSheet.absoluteFill}>
            <Pressable accessibilityLabel="Close" onPress={() => show(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} />
          </Animated.View>
        ) : null}
        {sheet ? (
          <Animated.View
            entering={reduce ? undefined : SlideInDown.duration(240).easing(Easing.out(Easing.cubic))}
            exiting={reduce ? undefined : SlideOutDown.duration(EXIT_MS)}
            accessibilityViewIsModal
            style={{
              alignSelf: 'center',
              width: '100%',
              maxWidth: 520,
              paddingTop: 10,
              paddingHorizontal: space.lg,
              paddingBottom: Math.max(insets.bottom, space.md) + space.sm,
              gap: space.lg,
              borderTopLeftRadius: radius.hero,
              borderTopRightRadius: radius.hero,
              borderCurve: 'continuous',
              backgroundColor: c.background,
            }}
          >
            <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: c.fillStrong }} />
            <View style={{ gap: 6, paddingHorizontal: space.xs }}>
              <Text accessibilityRole="header" weight="800" style={{ fontSize: 21, lineHeight: 26, fontFamily: rounded, letterSpacing: -0.2 }}>
                {sheet.title}
              </Text>
              {sheet.message ? (
                <Text variant="subheadline" color="secondaryLabel">
                  {sheet.message}
                </Text>
              ) : null}
            </View>
            <View style={{ gap: space.sm }}>
              {actions.map((b, i) => {
                const danger = b.style === 'destructive';
                const main = filled && i === 0;
                const bg = main ? (danger ? c.red : c.tint) : c.surface;
                const fg = main ? '#FFFFFF' : danger ? c.red : c.label;
                return (
                  <Pressable
                    key={b.text}
                    onPress={() => pick(b)}
                    accessibilityRole="button"
                    style={({ pressed }) => ({ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, backgroundColor: pressed && !main ? c.surfacePressed : bg, opacity: pressed && main ? 0.85 : 1 })}
                  >
                    <Text variant="headline" weight="700" numberOfLines={1} style={{ color: fg }}>
                      {b.text}
                    </Text>
                  </Pressable>
                );
              })}
              {cancel ? (
                <Pressable
                  onPress={() => pick(cancel)}
                  accessibilityRole="button"
                  style={({ pressed }) => ({ height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
                >
                  <Text variant="headline" weight="600" color="secondaryLabel">
                    {cancel.text}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}
