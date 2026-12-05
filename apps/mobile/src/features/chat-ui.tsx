import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import type { MessageView } from '@alarina/shared';
import { timeOfDay } from '@/lib/format';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Text } from '@/ui/primitives';

export const MINE_GRADIENT = ['#FF7A59', '#F2454B', '#E23A6A'] as const;

/** ✓ sent, ✓✓ read, or a clock while sending. */
export function Ticks({ read, pending, size = 13, color }: { read?: boolean; pending?: boolean; size?: number; color?: string }) {
  const c = useColors();
  if (pending) return <Icon name="clock" size={size - 2} color={color ?? c.secondaryLabel} />;
  const tone = color ?? (read ? c.readTick : c.secondaryLabel);
  return (
    <View style={{ flexDirection: 'row', width: read ? size + 5 : size, height: size }} accessibilityLabel={read ? 'Read' : 'Sent'}>
      <Icon name="check" size={size} color={tone} weight="bold" />
      {read ? (
        <View style={{ position: 'absolute', left: 5 }}>
          <Icon name="check" size={size} color={tone} weight="bold" />
        </View>
      ) : null}
    </View>
  );
}

/** `group`: a check-in, where read ticks aren't shown (there's more than one reader). */
export type ChatMessage = MessageView & { pending?: boolean; group?: boolean };

/**
 * A message. Yours glow in coral, theirs sit on a clean card. Bubbles in a run hug each other
 * (the joining corners tighten), and the time shows once, under the last one.
 */
export function Bubble({ m, first, last, fresh }: { m: ChatMessage; first: boolean; last: boolean; /** Just arrived while the chat is open. */ fresh?: boolean }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const mine = m.mine;
  const meta = timeOfDay(m.sentAt);
  const R = 22;
  const r = 7;
  const corners = mine
    ? { borderTopLeftRadius: R, borderBottomLeftRadius: R, borderTopRightRadius: first ? R : r, borderBottomRightRadius: last ? R : r }
    : { borderTopRightRadius: R, borderBottomRightRadius: R, borderTopLeftRadius: first ? R : r, borderBottomLeftRadius: last ? R : r };
  return (
    <Animated.View
      entering={(m.pending || fresh) && !reduce ? FadeInDown.duration(200) : undefined}
      style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginTop: first ? space.md : 3, paddingHorizontal: space.lg }}
    >
      {/* In a group (a check-in), who said it. */}
      {!mine && first && m.senderName ? (
        <Text variant="caption1" weight="700" color="secondaryLabel" style={{ marginLeft: 8, marginBottom: 3 }}>
          {m.senderName}
        </Text>
      ) : null}
      <View
        accessibilityLabel={`${mine ? 'You' : 'Them'}, ${meta}: ${m.text}${mine ? (m.read ? ', read' : ', sent') : ''}`}
        style={[
          {
            maxWidth: '78%',
            paddingHorizontal: 15,
            paddingVertical: 10,
            overflow: 'hidden',
            borderCurve: 'continuous',
            backgroundColor: mine ? c.label : c.surface,
          },
          corners,
          mine ? null : { borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator },
        ]}
      >
        <Text variant="body" style={{ lineHeight: 22, color: mine ? c.background : c.label }}>
          {m.text}
        </Text>
      </View>
      {last ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, marginHorizontal: 6 }}>
          <Text variant="caption2" weight="600" color="tertiaryLabel">
            {meta}
          </Text>
          {mine && !m.group ? <Ticks read={m.read} pending={m.pending} size={11} color={m.read ? c.label : undefined} /> : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

/** Three dots that breathe while they type. */
export function TypingBubble() {
  const c = useColors();
  const reduce = useReducedMotion();
  const a = useSharedValue(0);
  const b = useSharedValue(0);
  const d = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    const loop = (v: SharedValue<number>, delay: number) => v.set(withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 380 }), withTiming(0, { duration: 380 })), -1)));
    loop(a, 0);
    loop(b, 160);
    loop(d, 320);
  }, [reduce, a, b, d]);
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(200)} style={{ paddingHorizontal: space.lg, marginTop: space.md, alignItems: 'flex-start' }}>
      <View accessibilityLabel="Typing" style={{ flexDirection: 'row', gap: 5, paddingHorizontal: 16, height: 42, alignItems: 'center', borderRadius: 21, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
        <Dot v={a} />
        <Dot v={b} />
        <Dot v={d} />
      </View>
    </Animated.View>
  );
}

function Dot({ v }: { v: SharedValue<number> }) {
  const c = useColors();
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + v.get() * 0.65, transform: [{ translateY: -v.get() * 3 }] }));
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.secondaryLabel }, style]} />;
}

/** "typing" with three small bouncing dots, for the chat header. */
export function HeaderTyping() {
  const c = useColors();
  const reduce = useReducedMotion();
  const a = useSharedValue(0);
  const b = useSharedValue(0);
  const d = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    const loop = (v: SharedValue<number>, delay: number) => v.set(withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 320 }), withTiming(0, { duration: 320 })), -1)));
    loop(a, 0);
    loop(b, 140);
    loop(d, 280);
  }, [reduce, a, b, d]);
  return (
    <View accessibilityLabel="Typing" style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ flexDirection: 'row', gap: 2.5, alignItems: 'center', height: 12 }}>
        <MiniDot v={a} />
        <MiniDot v={b} />
        <MiniDot v={d} />
      </View>
      <Text variant="caption1" weight="700" style={{ color: c.tint }}>
        typing
      </Text>
    </View>
  );
}

function MiniDot({ v }: { v: SharedValue<number> }) {
  const c = useColors();
  const style = useAnimatedStyle(() => ({ opacity: 0.4 + v.get() * 0.6, transform: [{ translateY: -v.get() * 2.5 }] }));
  return <Animated.View style={[{ width: 4.5, height: 4.5, borderRadius: 2.25, backgroundColor: c.tint }, style]} />;
}

/** "Today", "Yesterday"… as a small centred capsule. */
export function DayPill({ label }: { label: string }) {
  return (
    <View style={{ alignItems: 'center', marginTop: space.xl, marginBottom: space.xs }}>
      <Text variant="caption1" weight="700" color="tertiaryLabel" style={{ letterSpacing: 0.4 }}>
        {label.toUpperCase()}
      </Text>
    </View>
  );
}

/** A clean backdrop with a soft warm glow at the top. */
export function ChatBackdrop() {
  const c = useColors();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.background }]} pointerEvents="none">
    </View>
  );
}
