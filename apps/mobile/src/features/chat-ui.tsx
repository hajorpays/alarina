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
import { Glass } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import Svg, { Circle, Defs, G, Path, Pattern, Rect } from 'react-native-svg';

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
    case 'DATE_PLAN':
      return 'Date plan';
    case 'INTRODUCTION':
      return 'Introduction';
    case 'TIMER': {
      const secs = Number(m.text) as DisappearSeconds;
      const who = m.mine ? 'You' : (senderName ?? 'They');
      // Older notices may hold a setting that no longer exists (ADR 0067); they still read sensibly.
      if (!secs) return `${who} turned off disappearing messages`;
      const label = DISAPPEAR_LABELS[secs];
      return label ? `${who} turned on disappearing messages: ${label}` : `${who} turned on disappearing messages`;
    }
    default:
      return m.text ?? '';
  }
}

const KIND_ICON: Partial<Record<MessageKind, IconName>> = { PHOTO: 'photo', VIDEO: 'video', VOICE: 'mic', DATE_PLAN: 'calendar', INTRODUCTION: 'introductions' };
export const kindIcon = (k: MessageKind) => KIND_ICON[k];

/** "Amaka turned on disappearing messages": a centred line, not a bubble. */
export function SystemLine({ m, name }: { m: ChatMessage; name: string | null }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', marginVertical: space.sm, paddingHorizontal: space.xl }}>
      <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 }}>
        <Icon name="timer" size={12} color={c.secondaryLabel} />
        <Text variant="caption1" weight="600" color="secondaryLabel" align="center" style={{ flexShrink: 1 }}>
          {describe(m, m.senderName ?? name)}
        </Text>
      </Glass>
    </View>
  );
}

/** Up to 70pt of drag to the right; past REPLY_AT it's a reply. */
const REPLY_AT = 56;
/** Bubble corner radius, and the little curled tail on the last bubble of a run (as WhatsApp). */
const R = 18;
const TAIL_W = 9;
const TAIL_H = 15;

/** The curl at a bubble's bottom corner, drawn in the bubble's own colour. */
export function Tail({ mine, color }: { mine: boolean; color: string }) {
  return (
    <Svg
      width={TAIL_W}
      height={TAIL_H}
      viewBox={`0 0 ${TAIL_W} ${TAIL_H}`}
      pointerEvents="none"
      style={[{ position: 'absolute', bottom: 0 }, mine ? { right: -TAIL_W + 3 } : { left: -TAIL_W + 3 }]}
    >
      <Path d={mine ? 'M0 0 C0 7 3 12 9 15 L0 15 Z' : 'M9 0 C9 7 6 12 0 15 L9 15 Z'} fill={color} />
    </Svg>
  );
}

/** The time, ticks and small marks that sit inside a bubble, bottom right. */
function Meta({ m, time, onPhoto = false }: { m: ChatMessage; time: string; onPhoto?: boolean }) {
  const c = useColors();
  const onCoral = m.mine && !onPhoto && m.kind !== 'STICKER';
  const tone = onPhoto || onCoral ? 'rgba(255,255,255,0.88)' : c.secondaryLabel;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 3 }, onPhoto ? { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.38)' } : null]}>
      {m.starred ? <Icon name="star" size={10} color={tone} /> : null}
      {m.expiresAt ? <Icon name="timer" size={10} color={tone} /> : null}
      {m.edited ? (
        <Text variant="caption2" style={{ color: tone }}>
          Edited
        </Text>
      ) : null}
      <Text variant="caption2" style={{ color: tone, fontVariant: ['tabular-nums'] }}>
        {time}
      </Text>
      {m.mine && !m.group && !m.deleted ? <Ticks read={m.read} pending={m.pending} size={12} color={onPhoto || onCoral ? (m.read ? '#FFFFFF' : tone) : undefined} /> : null}
    </View>
  );
}

/**
 * A message, in the familiar chat shape: yours on the right in coral, theirs on the left in white,
 * on a doodled wallpaper. The last bubble of a run has a curled tail at its bottom corner; the time and ticks sit inside
 * every bubble, bottom right (on a photo, over it). Swipe right to reply, press and hold for more;
 * in select mode a tap picks it.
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
  const time = timeOfDay(m.sentAt);
  const canAct = !m.pending && !m.deleted;
  // A sticker stands on its own: big, with no bubble around it (ADR 0057).
  const sticker = m.kind === 'STICKER' && !m.deleted && !m.replyTo;
  // A photo or video fills its bubble, with the time laid over it.
  const visual = !!media && !m.deleted && !m.pending && !m.media?.viewOnce && (m.kind === 'PHOTO' || m.kind === 'VIDEO');
  const bg = mine ? c.bubbleMine : c.bubbleIn;
  const tail = last && !sticker;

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
  const label = `${mine ? 'You' : (m.senderName ?? 'Them')}, ${time}: ${describe(m)}${m.edited ? ', edited' : ''}${m.starred ? ', starred' : ''}${mine && !m.group ? (m.read ? ', read' : ', sent') : ''}`;

  const quote = m.replyTo ? (
    <Pressable
      onPress={() => m.replyTo && onQuote?.(m.replyTo.id)}
      disabled={!onQuote || selecting}
      accessibilityRole="button"
      accessibilityLabel={`Reply to ${m.replyTo.mine ? 'you' : (m.replyTo.senderName ?? 'them')}: ${describe({ ...m.replyTo, text: m.replyTo.text })}`}
      style={{ marginBottom: 4, paddingVertical: 7, paddingLeft: 10, paddingRight: 12, borderRadius: 12, borderCurve: 'continuous', borderLeftWidth: 4, borderLeftColor: mine ? '#FFFFFF' : c.tint, backgroundColor: mine ? 'rgba(255,255,255,0.2)' : c.fill, overflow: 'hidden' }}
    >
      <Text variant="footnote" weight="700" style={{ color: mine ? '#FFFFFF' : c.tint }} numberOfLines={1}>
        {m.replyTo.mine ? 'You' : (m.replyTo.senderName ?? 'Them')}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {kindIcon(m.replyTo.kind) && !m.replyTo.deleted ? <Icon name={kindIcon(m.replyTo.kind)!} size={12} color={mine ? 'rgba(255,255,255,0.85)' : c.secondaryLabel} /> : null}
        <Text variant="footnote" style={{ color: mine ? 'rgba(255,255,255,0.85)' : c.secondaryLabel, fontStyle: m.replyTo.deleted ? 'italic' : 'normal', flexShrink: 1 }} numberOfLines={2}>
          {describe({ ...m.replyTo, text: m.replyTo.text })}
        </Text>
      </View>
    </Pressable>
  ) : null;

  let body: ReactNode;
  if (m.deleted) {
    body = (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
          <Icon name="block" size={13} color={mine ? 'rgba(255,255,255,0.85)' : c.secondaryLabel} />
          <Text variant="body" style={{ fontStyle: 'italic', color: mine ? 'rgba(255,255,255,0.85)' : c.secondaryLabel }}>
            {describe(m)}
          </Text>
        </View>
        <View style={{ marginLeft: 'auto' }}>
          <Meta m={m} time={time} />
        </View>
      </View>
    );
  } else if (visual) {
    body = (
      <View>
        {media}
        <View style={{ position: 'absolute', right: 6, bottom: 6 }} pointerEvents="none">
          <Meta m={m} time={time} onPhoto />
        </View>
      </View>
    );
  } else if (media) {
    // A voice note: the player, then the time under it on the right.
    body = (
      <View>
        {media}
        <View style={{ alignSelf: 'flex-end', marginTop: 2 }}>
          <Meta m={m} time={time} />
        </View>
      </View>
    );
  } else if (m.kind === 'STICKER') {
    body = (
      <Text style={{ fontSize: 64, lineHeight: 74 }} accessibilityLabel="Sticker">
        {STICKERS[m.text as StickerKey] ?? '✨'}
      </Text>
    );
  } else {
    // Text and the time share the last line when there's room, as in any messaging app.
    body = (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: 10 }}>
        <Text variant="body" selectable={!selecting} style={{ lineHeight: 21, color: mine ? '#FFFFFF' : c.label, flexShrink: 1 }}>
          {m.text}
        </Text>
        <View style={{ marginBottom: 1, marginLeft: 'auto' }}>
          <Meta m={m} time={time} />
        </View>
      </View>
    );
  }

  return (
    <Animated.View
      entering={(m.pending || fresh) && !reduce ? FadeInDown.duration(200) : undefined}
      style={{ marginTop: first ? space.sm : 2, marginBottom: reactions.length ? 16 : 0, backgroundColor: selected ? c.tintedFill : 'transparent' }}
    >
      <GestureDetector gesture={pan}>
        <Pressable
          onPress={selecting ? onToggle : undefined}
          onLongPress={canAct && !selecting ? () => { haptic.impact(); onLongPress?.(); } : undefined}
          delayLongPress={280}
          accessibilityLabel={label}
          accessibilityActions={canAct ? [{ name: 'longpress', label: 'More' }, ...(onReply ? [{ name: 'activate' as const, label: 'Reply' }] : [])] : undefined}
          onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'longpress' ? onLongPress?.() : onReply?.())}
          style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md + 4 }}
        >
          {selecting ? (
            <View style={{ marginRight: space.md }}>
              <Icon name={selected ? 'checkCircle' : 'selectCircle'} size={22} color={selected ? c.tint : c.tertiaryLabel} />
            </View>
          ) : null}
          <Animated.View style={[{ position: 'absolute', left: space.md }, hint]} pointerEvents="none">
            <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bubbleIn }}>
              <Icon name="reply" size={17} color={c.secondaryLabel} />
            </View>
          </Animated.View>
          <Animated.View style={[{ flex: 1, alignItems: mine ? 'flex-end' : 'flex-start' }, slide]}>
            <View style={{ maxWidth: '80%', opacity: m.deleted ? 0.7 : 1 }}>
              {tail ? <Tail mine={mine} color={bg} /> : null}
              <View
                style={[
                  {
                    borderRadius: R,
                    overflow: 'hidden',
                    backgroundColor: bg,
                    padding: visual ? 3 : undefined,
                    paddingHorizontal: visual ? 3 : 12,
                    paddingTop: visual ? 3 : 7,
                    paddingBottom: visual ? 3 : 6,
                    shadowColor: '#000',
                    shadowOpacity: 0.06,
                    shadowRadius: 1,
                    shadowOffset: { width: 0, height: 1 },
                    elevation: 1,
                  },
                  tail ? (mine ? { borderBottomRightRadius: 6 } : { borderBottomLeftRadius: 6 }) : null,
                  sticker ? { backgroundColor: 'transparent', padding: 0, paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, shadowOpacity: 0, elevation: 0 } : null,
                ]}
              >
                {/* In a group (a check-in), who said it, inside the bubble. */}
                {!mine && first && m.senderName ? (
                  <Text variant="footnote" weight="700" style={{ color: c.tint, marginBottom: 2, marginHorizontal: visual ? 6 : 0, marginTop: visual ? 3 : 0 }}>
                    {m.senderName}
                  </Text>
                ) : null}
                {quote ? <View style={visual ? { margin: 3, marginBottom: 0 } : null}>{quote}</View> : null}
                {body}
              </View>
              {sticker ? (
                <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', marginTop: 2, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 9, backgroundColor: c.bubbleIn }}>
                  <Meta m={m} time={time} />
                </View>
              ) : null}
              {reactions.length ? (
                <View style={{ position: 'absolute', bottom: -16, [mine ? 'right' : 'left']: 10, flexDirection: 'row', gap: 2, paddingHorizontal: 5, height: 22, borderRadius: 11, alignItems: 'center', backgroundColor: c.bubbleIn, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
                  {reactions.map((x) => (
                    <Text key={x.emoji} variant="caption1" accessibilityLabel={`${x.emoji} ${x.count}${x.mine ? ', including you' : ''}`}>
                      {x.emoji}
                      {x.count > 1 ? <Text variant="caption2" weight="700" color="secondaryLabel">{` ${x.count}`}</Text> : null}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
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
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(200)} style={{ paddingHorizontal: space.md + 4, marginTop: space.sm, alignItems: 'flex-start' }}>
      <View accessibilityLabel="Typing" style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 14, height: 36, alignItems: 'center', borderRadius: R, borderBottomLeftRadius: 6, backgroundColor: c.bubbleIn }}>
        <Tail mine={false} color={c.bubbleIn} />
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
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: c.secondaryLabel }, style]} />;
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

/** "Today", "Yesterday"… as a small centred capsule on the wallpaper. */
export function DayPill({ label }: { label: string }) {
  return (
    <View style={{ alignItems: 'center', marginTop: space.lg, marginBottom: space.xs }}>
      <Glass style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12 }}>
        <Text variant="caption1" weight="600" color="secondaryLabel">
          {label}
        </Text>
      </Glass>
    </View>
  );
}

/**
 * The chat wallpaper: the app's own background with faint line doodles (hearts, chat bubbles,
 * stars, a sun, a moon, a coffee cup, a ring), in the spirit of WhatsApp's, drawn in the text
 * colour at a whisper so the messages stay in front.
 */
export function ChatBackdrop() {
  const c = useColors();
  const ink = c.label;
  const line = { stroke: ink, strokeWidth: 1.5, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.chatWall }]} pointerEvents="none">
      <Svg width="100%" height="100%" style={{ opacity: 0.07 }}>
        <Defs>
          <Pattern id="wall" width={150} height={150} patternUnits="userSpaceOnUse">
            {/* Heart */}
            <Path d="M22 30 C22 24 14 22 12 28 C10 22 2 24 2 30 C2 36 12 42 12 42 C12 42 22 36 22 30 Z" {...line} />
            {/* Chat bubble */}
            <G transform="translate(58 10)">
              <Path d="M2 4 Q2 0 6 0 H26 Q30 0 30 4 V16 Q30 20 26 20 H12 L6 26 V20 H6 Q2 20 2 16 Z" {...line} />
              <Path d="M9 8 H23 M9 13 H18" {...line} />
            </G>
            {/* Star */}
            <Path d="M118 8 L121 16 L130 16 L123 21 L126 30 L118 25 L110 30 L113 21 L106 16 L115 16 Z" {...line} />
            {/* Sun */}
            <G transform="translate(20 80)">
              <Circle cx={10} cy={10} r={5} {...line} />
              <Path d="M10 0 V2 M10 18 V20 M0 10 H2 M18 10 H20 M3 3 L4.5 4.5 M15.5 15.5 L17 17 M3 17 L4.5 15.5 M15.5 4.5 L17 3" {...line} />
            </G>
            {/* Ring */}
            <G transform="translate(70 66)">
              <Circle cx={10} cy={14} r={8} {...line} />
              <Path d="M6 5 L10 1 L14 5 L10 8 Z" {...line} />
            </G>
            {/* Moon */}
            <Path d="M128 70 A10 10 0 1 0 136 86 A8 8 0 1 1 128 70 Z" {...line} />
            {/* Coffee */}
            <G transform="translate(40 116)">
              <Path d="M0 4 H16 V12 Q16 18 8 18 Q0 18 0 12 Z M16 7 Q21 7 21 10 Q21 13 16 13" {...line} />
              <Path d="M5 0 Q4 -2 5 -4 M11 0 Q10 -2 11 -4" {...line} />
            </G>
            {/* Sparkle */}
            <Path d="M104 118 Q106 126 112 128 Q106 130 104 138 Q102 130 96 128 Q102 126 104 118 Z" {...line} />
            {/* Dots */}
            <Circle cx={50} cy={52} r={1.6} fill={ink} />
            <Circle cx={100} cy={48} r={1.6} fill={ink} />
            <Circle cx={8} cy={128} r={1.6} fill={ink} />
            <Circle cx={140} cy={136} r={1.6} fill={ink} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#wall)" />
      </Svg>
    </View>
  );
}
