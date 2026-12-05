import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  MAX_MESSAGE_LENGTH,
  REPORT_CATEGORIES,
  REPORT_CATEGORY_KEYS,
  TYPING_EMIT_MS,
  TYPING_IDLE_MS,
  type ConversationView,
  type MessageView,
  type ReportCategory,
} from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { chatDay, sameDay } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { ask, confirm, showActionSheet } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { Bubble, ChatBackdrop, DayPill, HeaderTyping, TypingBubble, type ChatMessage } from '@/features/chat-ui';

/** Live signals carry the updates (ADR 0017); this is only a safety net for a missed signal. */
const REFRESH_LIVE_MS = 60_000;
const REFRESH_OFFLINE_MS = 10_000;
/** Stop showing you as typing after this long without a keystroke. */
const TYPING_PAUSE_MS = 3_000;
/** Space for the tab bar, which stays visible under pushed screens. */
const TAB_BAR = Platform.OS === 'ios' ? 50 : 0;

type Row = { key: string; kind: 'msg'; m: ChatMessage; first: boolean; last: boolean } | { key: string; kind: 'day'; label: string };

/** Newest first (for an inverted list), with day pills between days. */
function rows(messages: ChatMessage[]): Row[] {
  const out: Row[] = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    const newDay = !prev || !sameDay(prev.sentAt, m.sentAt);
    if (newDay) out.push({ key: `day:${m.sentAt}`, kind: 'day', label: chatDay(m.sentAt) });
    const next = messages[i + 1];
    const other = (a: ChatMessage, b: ChatMessage) => a.mine !== b.mine || (a.senderName ?? null) !== (b.senderName ?? null);
    const last = !next || other(next, m) || !sameDay(next.sentAt, m.sentAt);
    out.push({ key: m.id, kind: 'msg', m, first: newDay || other(prev!, m), last });
  });
  return out.reverse();
}

export default function Conversation() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [view, setView] = useState<ConversationView>();
  const [pending, setPending] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const [seen, setSeen] = useState<Set<string>>();
  if (view && !seen) setSeen(new Set(view.messages.map((m) => m.id)));

  const load = useCallback(async () => {
    try {
      const next = await api<ConversationView>(`/conversations/${id}/messages`);
      // Keep any older pages already loaded.
      setView((prev) => {
        if (!prev) return next;
        const ids = new Set(next.messages.map((m) => m.id));
        const older = prev.messages.filter((m) => !ids.has(m.id) && m.sentAt < (next.messages[0]?.sentAt ?? ''));
        return { ...next, messages: [...older, ...next.messages], olderCursor: older.length ? prev.olderCursor : next.olderCursor };
      });
      setError(undefined);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  async function loadOlder() {
    if (!view?.olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await api<ConversationView>(`/conversations/${id}/messages?before=${view.olderCursor}`);
      setView((v) => v && { ...v, messages: [...page.messages, ...v.messages], olderCursor: page.olderCursor });
    } catch {
      // A missed page isn't worth an error; scrolling again retries.
    } finally {
      setLoadingOlder(false);
    }
  }

  const { socket, connected } = useRealtime();
  const [theyOnline, setTheyOnline] = useState(false);
  const [theyTyping, setTheyTyping] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastTypingSent = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useFocusEffect(
    useCallback(() => {
      void load();
      const t = setInterval(() => void load(), connected ? REFRESH_LIVE_MS : REFRESH_OFFLINE_MS);
      return () => clearInterval(t);
    }, [load, connected]),
  );

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Signals for this conversation only. The socket never carries message text.
  useEffect(() => {
    if (!socket) return;
    const mine = (e: { conversationId: string }) => e.conversationId === id;
    const onMessage = (e: { conversationId: string }) => {
      if (!mine(e)) return;
      setTheyTyping(false);
      clearTimeout(typingTimer.current);
      void load();
    };
    const onChanged = (e: { conversationId: string }) => void (mine(e) && load());
    const onRead = (e: { conversationId: string }) => {
      if (!mine(e)) return;
      setView((v) => v && { ...v, messages: v.messages.map((m) => (m.mine ? { ...m, read: true } : m)) });
    };
    const onPresence = (e: { conversationId: string; online: boolean }) => void (mine(e) && setTheyOnline(e.online));
    const onTyping = (e: { conversationId: string; typing: boolean }) => {
      if (!mine(e)) return;
      clearTimeout(typingTimer.current);
      setTheyTyping(e.typing);
      if (e.typing) typingTimer.current = setTimeout(() => setTheyTyping(false), TYPING_IDLE_MS);
    };
    const onReconnect = () => void load();
    socket.on('message:new', onMessage);
    socket.on('conversation:changed', onChanged);
    socket.on('conversation:read', onRead);
    socket.on('presence', onPresence);
    socket.on('typing', onTyping);
    socket.on('connect', onReconnect);
    return () => {
      socket.off('message:new', onMessage);
      socket.off('conversation:changed', onChanged);
      socket.off('conversation:read', onRead);
      socket.off('presence', onPresence);
      socket.off('typing', onTyping);
      socket.off('connect', onReconnect);
      clearTimeout(typingTimer.current);
      clearTimeout(idleTimer.current);
    };
  }, [socket, id, load]);

  function changeText(next: string) {
    setText(next);
    if (!socket?.connected || !view?.canSend) return;
    clearTimeout(idleTimer.current);
    if (next.trim()) idleTimer.current = setTimeout(stopTyping, TYPING_PAUSE_MS);
    const now = Date.now();
    if (next.trim() && now - lastTypingSent.current >= TYPING_EMIT_MS) {
      lastTypingSent.current = now;
      socket.emit('typing', { conversationId: id, typing: true });
    } else if (!next.trim() && lastTypingSent.current) {
      lastTypingSent.current = 0;
      socket.emit('typing', { conversationId: id, typing: false });
    }
  }

  function stopTyping() {
    clearTimeout(idleTimer.current);
    if (lastTypingSent.current && socket?.connected) socket.emit('typing', { conversationId: id, typing: false });
    lastTypingSent.current = 0;
  }

  async function agree() {
    setBusy('agree');
    try {
      setView(await api<ConversationView>(`/conversations/${id}/agree`, { method: 'POST' }));
      haptic.success();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  async function send() {
    const body = text.trim();
    if (!body || !view) return;
    // Show it at once with a clock, like WhatsApp; swap in the real one when it's stored.
    const temp: ChatMessage = { id: `temp:${Date.now()}`, mine: true, text: body, sentAt: new Date().toISOString(), read: false, pending: true };
    setPending((p) => [...p, temp]);
    setText('');
    stopTyping();
    haptic.impact();
    try {
      const msg = await api<MessageView>(`/conversations/${id}/messages`, { method: 'POST', body: { text: body } });
      setView((v) => v && { ...v, messages: [...v.messages, msg] });
    } catch (e) {
      setError(errorMessage(e));
      setText(body);
      haptic.warning();
    } finally {
      setPending((p) => p.filter((m) => m.id !== temp.id));
    }
  }

  async function report(category: ReportCategory, block: boolean) {
    if (!view) return;
    try {
      const source = view.kind === 'FRIEND' ? { conversationId: view.id } : { introductionId: view.introductionId };
      await api('/reports', { method: 'POST', body: { ...source, category, block } });
      haptic.success();
      setNotice(
        block
          ? "Thanks for telling us. They're blocked, and our safety team will review this. They won't be told who reported them."
          : "Thanks for telling us. Our safety team will review this. They won't be told who reported them.",
      );
      void load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function openMenu() {
    if (!view) return;
    if (view.kind === 'CHECK_IN') {
      const mine = !!view.checkIn?.mine;
      confirm('Leave this check-in?', mine ? 'It ends for everyone in it.' : 'You won’t see new messages here.', 'Leave', async () => {
        try {
          await api(`/conversations/${view.id}/leave`, { method: 'POST' });
          router.back();
        } catch (e) {
          setError(errorMessage(e));
        }
      });
      return;
    }
    showActionSheet(view.name ?? 'Conversation', undefined, [
      {
        label: 'Report…',
        onPress: () =>
          showActionSheet(
            'What happened?',
            'Your report is private.',
            REPORT_CATEGORY_KEYS.map((k) => ({
              label: REPORT_CATEGORIES[k],
              onPress: () =>
                ask('Also block them?', 'Blocking ends this conversation for both of you.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Report Only', onPress: () => void report(k, false) },
                  { text: 'Report and Block', style: 'destructive', onPress: () => void report(k, true) },
                ]),
            })),
          ),
      },
      {
        label: 'Block',
        destructive: true,
        onPress: () =>
          confirm(
            'Block this person?',
            view.kind === 'FRIEND' ? "The chat ends, you're no longer friends, and they can't reach you here." : "The conversation ends and they'll never be suggested to you again.",
            'Block',
            async () => {
            try {
              await api(view.kind === 'FRIEND' ? `/conversations/${view.id}/block` : `/introductions/${view.introductionId}/block`, { method: 'POST' });
              router.back();
            } catch (e) {
              setError(errorMessage(e));
            }
          }),
      },
    ]);
  }

  if (!view) {
    return (
      <View style={{ flex: 1 }}>
        <Stack.Screen options={{ headerShown: false }} />
        <ChatBackdrop />
        {error ? <ErrorState message={error} onRetry={load} /> : <Loading kind="chat" />}
      </View>
    );
  }

  const open = view.state === 'OPEN';
  const group = view.kind === 'CHECK_IN';
  const ci = view.checkIn;
  // Presence only counts while our own socket is connected, and only between two people.
  const live = open && connected && !group;
  const data = rows([...view.messages, ...pending].map((m) => (group ? { ...m, group: true } : m)));
  const header = insets.top + 64;
  const friend = view.kind === 'FRIEND';
  const photo = !open || group ? null : friend ? `/conversations/${view.id}/photo` : `/introductions/${view.introductionId}/photo`;
  const first = (view.name ?? 'them').split(' ')[0];
  const empty = open && !group && !view.messages.length && !pending.length;
  const waitingFor = (view.name ?? '').replace(' & ', ' or ');
  const hoursLeft = ci?.expiresAt ? Math.max(1, Math.ceil((new Date(ci.expiresAt).getTime() - Date.now()) / 3_600_000)) : 0;
  const canType = view.canSend;
  const hasText = !!text.trim();

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ChatBackdrop />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          data={data}
          inverted
          keyExtractor={(r) => r.key}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          onEndReached={() => void loadOlder()}
          onEndReachedThreshold={0.3}
          contentContainerStyle={{ paddingTop: space.md, paddingBottom: header + space.sm, flexGrow: 1 }}
          renderItem={({ item }) => (item.kind === 'day' ? <DayPill label={item.label} /> : <Bubble m={item.m} first={item.first} last={item.last} fresh={!item.m.mine && !!seen && !seen.has(item.m.id)} />)}
          ListFooterComponent={
            <View style={{ gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.md }}>
              {empty ? (
                <Hello friend={friend} name={first} photo={photo} canType={canType} onPick={(t) => changeText(t)} />
              ) : (
                <Notice icon="lock" text={group ? 'Only the people in this check-in can read it.' : 'Only the two of you can read this chat.'} />
              )}
            </View>
          }
          ListHeaderComponent={
            <View style={{ gap: space.sm, paddingTop: space.sm }}>
              {live && theyTyping ? <TypingBubble /> : null}
              {error ? <Banner message={error} /> : null}
              {notice ? <Banner message={notice} tone="green" /> : null}
              {!open ? <Notice icon="info" text={view.stateMessage ?? 'This conversation has ended.'} /> : null}
              {open && ci?.waiting ? (
                <Notice icon="clock" text={ci.mine ? `Waiting for ${waitingFor} to say yes. It closes in ${hoursLeft}h if nobody does.` : 'Waiting to open.'} />
              ) : null}
            </View>
          }
        />

        {canType ? (
          <View style={{ paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: keyboard ? space.sm : Math.max(insets.bottom, space.sm) + TAB_BAR }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-end',
                gap: space.sm,
                padding: 5,
                paddingLeft: space.lg,
                minHeight: 52,
                borderRadius: 26,
                borderCurve: 'continuous',
                backgroundColor: c.surface,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: c.separator,
                shadowColor: '#000',
                shadowOpacity: 0.08,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 6 },
                elevation: 4,
              }}
            >
              <TextInput
                value={text}
                onChangeText={changeText}
                onBlur={stopTyping}
                placeholder={group ? 'Message everyone' : `Message ${first}`}
                placeholderTextColor={c.placeholder}
                selectionColor={c.tint}
                multiline
                maxLength={MAX_MESSAGE_LENGTH}
                accessibilityLabel="Message"
                style={[typeRamp.body, { flex: 1, maxHeight: 130, color: c.label, paddingTop: Platform.OS === 'ios' ? 11 : 8, paddingBottom: Platform.OS === 'ios' ? 11 : 8 }]}
              />
              <SendButton on={hasText} onPress={() => void send()} />
            </View>
          </View>
        ) : open && !view.messagingConsented ? (
          <ConsentCard busy={busy === 'agree'} onAgree={() => void agree()} bottom={Math.max(insets.bottom, space.sm) + TAB_BAR} />
        ) : (
          <View style={{ height: Math.max(insets.bottom, space.sm) + TAB_BAR }} />
        )}
      </KeyboardAvoidingView>

      {/* Header: back, their photo with a live dot, name and status, menu. */}
      <Glass style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top, borderRadius: 0 }}>
        <View style={{ height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, gap: space.md }}>
          <RoundButton icon="back" label="Back" onPress={() => router.back()} />
          <Pressable
            onPress={() => {
              haptic.tap();
              if (friend && view.friendId) router.push({ pathname: '/friend/[id]', params: { id: view.friendId } });
              else if (view.introductionId) router.push({ pathname: '/match/[id]', params: { id: view.introductionId, name: view.name ?? '' } });
            }}
            disabled={!open || group}
            accessibilityRole="button"
            accessibilityLabel={`See ${view.name ?? 'their'} profile`}
            style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.7 : 1 })}
          >
          <View>
            {group ? (
              <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tintedFill }}>
                <Icon name="people" size={18} color={c.tint} />
              </View>
            ) : (
              <PersonPhoto path={photo} style={{ width: 42, height: 42, borderRadius: 21 }} />
            )}
            {live && theyOnline ? <View style={{ position: 'absolute', right: -1, bottom: -1, width: 14, height: 14, borderRadius: 7, backgroundColor: c.green, borderWidth: 2.5, borderColor: c.surface }} /> : null}
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text variant="headline" weight="800" numberOfLines={1}>
              {view.name ?? 'Conversation'}
            </Text>
            <Animated.View key={live && theyTyping ? 'typing' : live && theyOnline ? 'online' : 'private'} entering={FadeIn.duration(180)}>
              {live && theyTyping ? (
                <HeaderTyping />
              ) : live && theyOnline ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.green }} />
                  <Text variant="caption1" weight="700" style={{ color: c.green }}>
                    Online
                  </Text>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Icon name={group ? 'people' : 'lock'} size={10} color={c.tertiaryLabel} />
                  <Text variant="caption1" weight="600" color="tertiaryLabel" numberOfLines={1}>
                    {group ? (ci?.waiting ? 'Check-in · waiting for a yes' : `Check-in · ${['You', ...(ci?.people ?? [])].join(', ')}`) : 'Private chat'}
                  </Text>
                </View>
              )}
            </Animated.View>
          </View>
          </Pressable>
          <RoundButton icon="more" label={group ? 'Leave check-in' : 'Report or block'} onPress={openMenu} />
        </View>
      </Glass>
    </View>
  );
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, transform: [{ scale: pressed ? 0.92 : 1 }] })}
    >
      <Icon name={icon} size={17} color={c.label} weight="bold" />
    </Pressable>
  );
}

/** A flat send button that springs in once there's something to send. */
function SendButton({ on, onPress }: { on: boolean; onPress: () => void }) {
  const c = useColors();
  const s = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    s.set(withSpring(on ? 1 : 0, { damping: 14, stiffness: 260 }));
  }, [on, s]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + s.get() * 0.65, transform: [{ scale: 0.82 + s.get() * 0.18 }, { rotate: `${(1 - s.get()) * -30}deg` }] }));
  return (
    <Pressable onPress={onPress} disabled={!on} accessibilityRole="button" accessibilityLabel="Send" hitSlop={6}>
      <Animated.View style={[{ width: 42, height: 42, borderRadius: 21, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, style]}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.label }]} />
        <Icon name="send" size={17} color={c.background} weight="bold" />
      </Animated.View>
    </Pressable>
  );
}

/** A new match with no messages yet: their photo, and a few easy ways to say hello. */
function Hello({ name, photo, canType, onPick, friend = false }: { name: string; photo: string | null; canType: boolean; onPick: (t: string) => void; friend?: boolean }) {
  const c = useColors();
  const starters = friend
    ? [`Hey ${name}! How are you?`, 'Free for a catch-up this week?', 'Anyone in your circle I should meet?']
    : [`Hi ${name}! How's your week going?`, 'What does a perfect Saturday look like for you?', 'Tell me one thing that made you smile today.'];
  return (
    <Animated.View entering={FadeInDown.duration(500)} style={{ alignItems: 'center', gap: space.md, paddingTop: space.xl, paddingBottom: space.lg }}>
      <View style={{ padding: 4, borderRadius: 64, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
        <PersonPhoto path={photo} style={{ width: 112, height: 112, borderRadius: 56 }} />
      </View>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text variant="title2" weight="800" align="center">
          {friend ? name : `You and ${name} matched`}
        </Text>
        <Text variant="subheadline" color="secondaryLabel" align="center">
          Say hello. Only the two of you can read this.
        </Text>
      </View>
      {canType ? (
        <View style={{ alignSelf: 'stretch', gap: space.sm, marginTop: space.sm }}>
          {starters.map((t, i) => (
            <Animated.View key={t} entering={FadeInDown.delay(150 + i * 80).duration(400)}>
              <Pressable
                onPress={() => {
                  haptic.tap();
                  onPick(t);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Use: ${t}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 12, paddingHorizontal: space.lg, borderRadius: 20, borderCurve: 'continuous', backgroundColor: pressed ? c.fill : c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator })}
              >
                <Icon name="sparkles" size={13} color={c.secondaryLabel} />
                <Text variant="subheadline" weight="600" style={{ flex: 1 }}>
                  {t}
                </Text>
                <Icon name="arrowRight" size={12} color={c.tertiaryLabel} />
              </Pressable>
            </Animated.View>
          ))}
        </View>
      ) : null}
    </Animated.View>
  );
}

function Notice({ icon, text }: { icon: 'lock' | 'info' | 'clock'; text: string }) {
  const c = useColors();
  return (
    <View style={{ alignSelf: 'center', maxWidth: '88%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 32, paddingVertical: 7, borderRadius: 16, backgroundColor: c.fill }}>
      <Icon name={icon} size={11} color={c.secondaryLabel} />
      <Text variant="caption1" weight="600" color="secondaryLabel" align="center" style={{ flexShrink: 1 }}>
        {text}
      </Text>
    </View>
  );
}

/**
 * The one-time messaging consent (ADR 0010), docked where the composer goes so it never sits
 * under the tab bar. Flat: four short facts and one button.
 */
function ConsentCard({ busy, onAgree, bottom }: { busy: boolean; onAgree: () => void; bottom: number }) {
  const c = useColors();
  const facts: { icon: IconName; title: string; body: string }[] = [
    { icon: 'lock', title: 'Just the two of you', body: 'Text only. Nobody else can read it.' },
    { icon: 'eye', title: 'Seen only by each other', body: 'Online, typing and read, while the app is open.' },
    { icon: 'shield', title: 'Encrypted when stored', body: 'Not end-to-end. Our safety team reads a chat only if one of you reports it.' },
    { icon: 'clock', title: 'Gone after 90 days', body: 'Once either of you ends the chat or leaves.' },
  ];
  return (
    <Animated.View
      entering={FadeInDown.duration(320)}
      style={{
        marginHorizontal: space.sm,
        paddingHorizontal: space.lg,
        paddingTop: space.lg,
        paddingBottom: bottom,
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        borderCurve: 'continuous',
        backgroundColor: c.surface,
        borderWidth: StyleSheet.hairlineWidth,
        borderBottomWidth: 0,
        borderColor: c.separator,
        gap: space.lg,
      }}
    >
      <View style={{ gap: 4 }}>
        <Text variant="title3" weight="800">
          Before your first message
        </Text>
        <Text variant="subheadline" color="secondaryLabel">
          How chats work. You agree once.
        </Text>
      </View>
      <View style={{ gap: space.md }}>
        {facts.map((f) => (
          <View key={f.title} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Icon name={f.icon} size={20} color={c.label} />
            <View style={{ flex: 1 }}>
              <Text variant="subheadline" weight="700">
                {f.title}
              </Text>
              <Text variant="footnote" color="secondaryLabel">
                {f.body}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <View style={{ gap: space.sm }}>
        <Pressable
          onPress={onAgree}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Agree and start chatting"
          style={({ pressed }) => ({ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, opacity: busy ? 0.6 : pressed ? 0.85 : 1 })}
        >
          <Text variant="headline" weight="700" style={{ color: c.background }}>
            {busy ? 'One moment…' : 'Agree and start chatting'}
          </Text>
        </Pressable>
        <Text variant="caption1" color="tertiaryLabel" align="center">
          You can withdraw this any time in Privacy.
        </Text>
      </View>
    </Animated.View>
  );
}
