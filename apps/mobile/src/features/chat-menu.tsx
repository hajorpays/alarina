import { BlurView } from 'expo-blur';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MESSAGE_REACTIONS, type MessageView } from '@alarina/shared';
import { space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { describe, kindIcon } from './chat-ui';

export interface MenuAction {
  icon: IconName;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}

/**
 * Press and hold a message: the message itself, a row of reactions above it and the actions under
 * it, over a blurred chat (as iMessage and WhatsApp).
 */
export function MessageMenu({
  m,
  onReact,
  actions,
  onClose,
}: {
  m: MessageView;
  /** Null when reactions aren't possible here (an ended chat). */
  onReact: ((emoji: string | null) => void) | null;
  actions: MenuAction[];
  onClose: () => void;
}) {
  const c = useColors();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const mineReaction = m.reactions.find((r) => r.mine)?.emoji ?? null;
  const icon = kindIcon(m.kind);

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close menu" accessibilityRole="button">
        <Animated.View entering={reduce ? undefined : FadeIn.duration(160)} style={StyleSheet.absoluteFill}>
          <BlurView intensity={40} tint={dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? '#0000004D' : '#0000001A' }]} />
        </Animated.View>
      </Pressable>
      <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'center', paddingHorizontal: space.lg, paddingTop: insets.top, paddingBottom: insets.bottom, alignItems: m.mine ? 'flex-end' : 'flex-start', gap: space.sm }}>
        {onReact ? (
          <Animated.View
            entering={reduce ? undefined : ZoomIn.duration(200)}
            style={{ flexDirection: 'row', gap: 2, padding: 6, borderRadius: 28, backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
          >
            {MESSAGE_REACTIONS.map((e) => {
              const on = mineReaction === e;
              return (
                <Pressable
                  key={e}
                  onPress={() => {
                    haptic.tap();
                    onReact(on ? null : e);
                    onClose();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={on ? `Remove ${e}` : `React ${e}`}
                  style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.tintedFill : 'transparent', transform: [{ scale: pressed ? 1.25 : 1 }] })}
                >
                  <Text style={{ fontSize: 26, lineHeight: 32 }}>{e}</Text>
                </Pressable>
              );
            })}
          </Animated.View>
        ) : null}

        {/* The message being acted on. */}
        <Animated.View
          entering={reduce ? undefined : FadeIn.duration(160)}
          style={{ maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderCurve: 'continuous', backgroundColor: m.mine ? c.label : c.surface }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {icon ? <Icon name={icon} size={14} color={m.mine ? c.background : c.secondaryLabel} /> : null}
            <Text variant="body" numberOfLines={8} style={{ color: m.mine ? c.background : c.label, flexShrink: 1 }}>
              {describe(m)}
            </Text>
          </View>
        </Animated.View>

        <Animated.View
          entering={reduce ? undefined : FadeInDown.duration(220)}
          style={{ width: 250, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
        >
          {actions.map((a, i) => (
            <Pressable
              key={a.label}
              onPress={() => {
                haptic.tap();
                onClose();
                // An action sheet can't open over a closing modal on iOS: wait for it to go.
                setTimeout(a.onPress, 450);
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                height: 46,
                paddingHorizontal: space.lg,
                backgroundColor: pressed ? c.fill : 'transparent',
                borderTopWidth: i ? StyleSheet.hairlineWidth : 0,
                borderTopColor: c.separator,
              })}
            >
              <Text variant="body" style={{ color: a.destructive ? c.tint : c.label }}>
                {a.label}
              </Text>
              <Icon name={a.icon} size={17} color={a.destructive ? c.tint : c.label} />
            </Pressable>
          ))}
        </Animated.View>
      </View>
    </Modal>
  );
}
