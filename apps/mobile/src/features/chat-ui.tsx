import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, { FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { DISAPPEAR_LABELS, STICKERS, type DisappearSeconds, type MessageKind, type MessageView, type StickerKey } from '@alarina/shared';
import { timeOfDay } from '@/lib/format';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

/** Your own chat bubbles: one solid colour, as in Messages. */
export const MINE_GRADIENT = ['#F2454B', '#F2454B', '#F2454B'] as const;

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

/** What a message is, in a few words (chat list, reply quotes, accessibility). */
export function describe(m: { kind: MessageKind; text: string | null; deleted: boolean; mine?: boolean }, senderName?: string | null): string {
  if (m.deleted) return m.mine ? 'You deleted this message' : 'This message was deleted';
  switch (m.kind) {
    case 'PHOTO':
      return 'Photo';
    case 'VIDEO':
      return 'Video';
    case 'VOICE':
      return 'Voice note';
    case 'STICKER':
      return STICKERS[m.text as StickerKey] ?? 'Sticker';
    case 'SCREENSHOT':
      return m.mine ? 'You took a screenshot' : `${senderName ?? 'They'} took a screenshot`;
    case 'TIMER': {
      const secs = Number(m.text) as DisappearSeconds;
      const who = m.mine ? 'You' : (senderName ?? 'They');
      return secs ? `${who} turned on disappearing messages: ${DISAPPEAR_LABELS[secs] ?? ''}` : `${who} turned off disappearing messages`;
    }
    default:
      return m.text ?? '';
  }
}

const KIND_ICON: Partial<Record<MessageKind, IconName>> = { PHOTO: 'photo', VIDEO: 'video', VOICE: 'mic' };
export const kindIcon = (k: MessageKind) => KIND_ICON[k];

/** "Amaka took a screenshot", "disappearing messages on": a centred line, not a bubble. */
export function SystemLine({ m, name }: { m: ChatMessage; name: string | null }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', marginVertical: space.sm, paddingHorizontal: space.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: c.fill }}>
        <Icon name={m.kind === 'SCREENSHOT' ? 'screenshot' : 'timer'} size={12} color={m.kind === 'SCREENSHOT' ? c.tint : c.secondaryLabel} />
        <Text variant="caption1" weight="600" color="secondaryLabel" align="center" style={{ flexShrink: 1 }}>
          {describe(m, m.senderName ?? name)}
        </Text>
      </View>
    </View>
  );
}

/** Up to 70pt of drag to the right; past REPLY_AT it's a reply. */
const REPLY_AT = 56;

/**
 * A message. Yours are solid, theirs sit on a clean card. Bubbles in a run hug each other (the
 * joining corners tighten), and the time shows once, under the last one. Swipe right to reply,
 * press and hold for more; in select mode a tap picks it.
 */
export function Bubble({
  m,
  first,
  last,
  fresh,
  media,
  selecting,
  selected,
  onLongPress,
  onReply,
  onToggle,
  onQuote,
}: {
  m: ChatMessage;
  first: boolean;
  last: boolean;
  /** Just arrived while the chat is open. */
  fresh?: boolean;
  /** The photo, video or voice note, rendered by the screen. */
  media?: ReactNode;
  selecting?: boolean;
  selected?: boolean;
  onLongPress?: () => void;
  onReply?: () => void;
  onToggle?: () => void;
  /** Tap a quoted reply to jump to it. */
  onQuote?: (id: string) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const mine = m.mine;
  const meta = timeOfDay(m.sentAt);
  const R = 22;
  const r = 7;
  const corners = mine
    ? { borderTopLeftRadius: R, borderBottomLeftRadius: R, borderTopRightRadius: first ? R : r, borderBottomRightRadius: last ? R : r }
    : { borderTopRightRadius: R, borderBottomRightRadius: R, borderTopLeftRadius: first ? R : r, borderBottomLeftRadius: last ? R : r };
  const ink = mine ? c.background : c.label;
  const canAct = !m.pending && !m.deleted;
  // A sticker stands on its own: big, with no bubble around it (ADR 0057).
  const sticker = m.kind === 'STICKER' && !m.deleted && !m.replyTo;

  const dx = useSharedValue(0);
  const armed = useSharedValue(false);
  const pan = usePanGesture({
    enabled: !!onReply && canAct && !selecting,
    activeOffsetX: 14,
    failOffsetX: -10,
    failOffsetY: [-10, 10],
    onUpdate: (e) => {
      'worklet';
      const x = Math.max(0, Math.min(70, e.translationX * 0.6));
      dx.set(x);
      if (x >= REPLY_AT && !armed.get()) {
        armed.set(true);
        scheduleOnRN(haptic.tap);
      } else if (x < REPLY_AT && armed.get()) armed.set(false);
    },
    onDeactivate: () => {
      'worklet';
      if (armed.get() && onReply) scheduleOnRN(onReply);
      armed.set(false);
      dx.set(withSpring(0, { damping: 18, stiffness: 260 }));
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: dx.get() }] }));
  const hint = useAnimatedStyle(() => ({ opacity: Math.min(1, dx.get() / REPLY_AT), transform: [{ scale: 0.6 + Math.min(1, dx.get() / REPLY_AT) * 0.4 }] }));

  const reactions = m.reactions ?? [];
  const label = `${mine ? 'You' : (m.senderName ?? 'Them')}, ${meta}: ${describe(m)}${m.saved ? ', saved' : ''}${m.edited ? ', edited' : ''}${m.starred ? ', starred' : ''}${mine && !m.group ? (m.read ? ', read' : ', sent') : ''}`;

  return (
    <Animated.View
      entering={(m.pending || fresh) && !reduce ? FadeInDown.duration(200) : undefined}
      style={{ marginTop: first ? space.md : 3, backgroundColor: selected ? c.tintedFill : 'transparent' }}
    >
      <GestureDetector gesture={pan}>
        <Pressable
          onPress={selecting ? onToggle : undefined}
          onLongPress={canAct && !selecting ? () => { haptic.impact(); onLongPress?.(); } : undefined}
          delayLongPress={280}
          accessibilityLabel={label}
          accessibilityActions={canAct ? [{ name: 'longpress', label: 'More' }, ...(onReply ? [{ name: 'activate' as const, label: 'Reply' }] : [])] : undefined}
          onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'longpress' ? onLongPress?.() : onReply?.())}
          style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg }}
        >
          {selecting ? (
            <View style={{ marginRight: space.md }}>
              <Icon name={selected ? 'checkCircle' : 'selectCircle'} size={22} color={selected ? c.tint : c.tertiaryLabel} />
            </View>
          ) : null}
          <Animated.View style={[{ position: 'absolute', left: space.lg - 4 }, hint]} pointerEvents="none">
            <View style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="reply" size={20} color={c.secondaryLabel} />
            </View>
          </Animated.View>
          <Animated.View style={[{ flex: 1, alignItems: mine ? 'flex-end' : 'flex-start' }, slide]}>
            {/* In a group (a check-in), who said it. */}
            {!mine && first && m.senderName ? (
              <Text variant="caption1" weight="700" color="secondaryLabel" style={{ marginLeft: 8, marginBottom: 3 }}>
                {m.senderName}
              </Text>
            ) : null}
            <View
              style={[
                { maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 10, overflow: 'hidden', borderCurve: 'continuous', backgroundColor: mine ? c.label : c.surface, opacity: m.deleted ? 0.75 : 1 },
                corners,
                mine ? null : { borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator },
                sticker ? { backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 2, paddingVertical: 0 } : null,
              ]}
            >
              {m.replyTo ? (
                <Pressable
                  onPress={() => m.replyTo && onQuote?.(m.replyTo.id)}
                  disabled={!onQuote || selecting}
                  accessibilityRole="button"
                  accessibilityLabel={`Reply to ${m.replyTo.mine ? 'you' : (m.replyTo.senderName ?? 'them')}: ${describe({ ...m.replyTo, text: m.replyTo.text })}`}
                  style={{ marginBottom: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, borderLeftWidth: 3, borderLeftColor: c.tint, backgroundColor: mine ? `${c.background}1F` : c.fill }}
                >
                  <Text variant="caption1" weight="700" style={{ color: mine ? c.background : c.tint }} numberOfLines={1}>
                    {m.replyTo.mine ? 'You' : (m.replyTo.senderName ?? 'Them')}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    {kindIcon(m.replyTo.kind) && !m.replyTo.deleted ? <Icon name={kindIcon(m.replyTo.kind)!} size={11} color={mine ? `${c.background}B3` : c.secondaryLabel} /> : null}
                    <Text variant="footnote" style={{ color: mine ? `${c.background}CC` : c.secondaryLabel, fontStyle: m.replyTo.deleted ? 'italic' : 'normal' }} numberOfLines={2}>
                      {describe({ ...m.replyTo, text: m.replyTo.text })}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
              {m.deleted ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="block" size={13} color={mine ? `${c.background}B3` : c.secondaryLabel} />
                  <Text variant="body" style={{ fontStyle: 'italic', color: mine ? `${c.background}CC` : c.secondaryLabel }}>
                    {describe(m)}
                  </Text>
                </View>
              ) : media ? (
                media
              ) : m.kind === 'STICKER' ? (
                <Text style={{ fontSize: 64, lineHeight: 74 }} accessibilityLabel="Sticker">
                  {STICKERS[m.text as StickerKey] ?? '✨'}
                </Text>
              ) : (
                <Text variant="body" selectable={!selecting} style={{ lineHeight: 22, color: ink }}>
                  {m.text}
                </Text>
              )}
              {/* Saved in the chat (it stays for both) and edited, said quietly under it. */}
              {!m.deleted && (m.saved || m.edited) ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                  {m.saved ? <Icon name="bookmark" size={10} color={sticker ? c.tint : mine ? `${c.background}B3` : c.tint} /> : null}
                  <Text variant="caption2" weight="700" style={{ color: sticker ? c.secondaryLabel : mine ? `${c.background}B3` : c.secondaryLabel }}>
                    {[m.saved ? 'Saved' : null, m.edited ? 'Edited' : null].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              ) : null}
            </View>
            {reactions.length ? (
              <View style={{ flexDirection: 'row', gap: 3, marginTop: -6, marginHorizontal: 10, paddingHorizontal: 6, height: 24, borderRadius: 12, alignItems: 'center', backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
                {reactions.map((x) => (
                  <Text key={x.emoji} variant="caption1" accessibilityLabel={`${x.emoji} ${x.count}${x.mine ? ', including you' : ''}`}>
                    {x.emoji}
                    {x.count > 1 ? <Text variant="caption2" weight="700" color="secondaryLabel">{` ${x.count}`}</Text> : null}
                  </Text>
                ))}
              </View>
            ) : null}
            {last ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, marginHorizontal: 6 }}>
                {m.starred ? <Icon name="star" size={10} color={c.tertiaryLabel} /> : null}
                {m.expiresAt ? <Icon name="timer" size={10} color={c.tertiaryLabel} /> : null}
                <Text variant="caption2" weight="600" color="tertiaryLabel">
                  {meta}
                </Text>
                {mine && !m.group && !m.deleted ? <Ticks read={m.read} pending={m.pending} size={11} color={m.read ? c.label : undefined} /> : null}
              </View>
            ) : m.starred ? (
              <View style={{ marginTop: 2, marginHorizontal: 6 }}>
                <Icon name="star" size={10} color={c.tertiaryLabel} />
              </View>
            ) : null}
          </Animated.View>
        </Pressable>
      </GestureDetector>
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
