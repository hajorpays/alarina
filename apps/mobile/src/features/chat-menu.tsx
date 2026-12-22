import { BlurView } from 'expo-blur';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { DUR, EASE_IN, STAGGER } from '@/ui/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MESSAGE_REACTIONS, type MessageView } from '@alarina/shared';
import { space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { Glass } from '@/ui/kit';
import { describe, kindIcon, Tail } from './chat-ui';

export interface MenuAction {
  icon: IconName;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}

/**
 * Press and hold a message, as WhatsApp: the chat blurs and dims, the message lifts out in its own
 * bubble, a glass row of reactions sits above it and a glass menu below (icon, then the action;
 * delete last, in red). The reactions are a fixed set, so there's no "+" for any emoji.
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
            entering={reduce ? undefined : ZoomIn.delay(STAGGER).duration(DUR.base).easing(EASE_IN)}
            style={{ transformOrigin: m.mine ? 'bottom right' : 'bottom left', borderRadius: 30, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
          >
            <Glass style={{ flexDirection: 'row', gap: 2, padding: 6, borderRadius: 30 }}>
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
                  style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.tintedFill : 'transparent', transform: [{ scale: pressed ? 1.25 : 1 }] })}
                >
                  <Text style={{ fontSize: 28, lineHeight: 34 }}>{e}</Text>
                </Pressable>
              );
            })}
            </Glass>
          </Animated.View>
        ) : null}

        {/* The message being acted on. */}
        <Animated.View
          entering={reduce ? undefined : ZoomIn.duration(DUR.fast).easing(EASE_IN)}
          style={{ transformOrigin: m.mine ? 'right' : 'left', maxWidth: '82%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, borderBottomRightRadius: m.mine ? 6 : 18, borderBottomLeftRadius: m.mine ? 18 : 6, borderCurve: 'continuous', backgroundColor: m.mine ? c.bubbleMine : c.bubbleIn, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
        >
          <Tail mine={m.mine} color={m.mine ? c.bubbleMine : c.bubbleIn} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {icon ? <Icon name={icon} size={14} color={m.mine ? 'rgba(255,255,255,0.85)' : c.secondaryLabel} /> : null}
            <Text variant="body" numberOfLines={8} style={{ color: m.mine ? '#FFFFFF' : c.label, flexShrink: 1 }}>
              {describe(m)}
            </Text>
          </View>
        </Animated.View>

        <Animated.View
          entering={reduce ? undefined : ZoomIn.delay(STAGGER * 2).duration(DUR.base).easing(EASE_IN)}
          style={{ transformOrigin: m.mine ? 'top right' : 'top left', width: 250, borderRadius: 24, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
        >
          <Glass style={{ borderRadius: 24, overflow: 'hidden', paddingVertical: 6 }}>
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
                gap: 14,
                height: 46,
                marginHorizontal: 6,
                paddingHorizontal: space.md,
                borderRadius: 16,
                backgroundColor: pressed ? c.fill : 'transparent',
                // Delete and Report sit apart at the bottom, as WhatsApp.
                marginTop: a.destructive && i > 0 && !actions[i - 1]?.destructive ? 6 : 0,
              })}
            >
              <Icon name={a.icon} size={20} color={a.destructive ? c.red : c.label} />
              <Text variant="body" style={{ color: a.destructive ? c.red : c.label }}>
                {a.label}
              </Text>
            </Pressable>
          ))}
          </Glass>
        </Animated.View>
      </View>
    </Modal>
  );
}
