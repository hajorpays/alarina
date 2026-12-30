import { personById } from '@/lib/people';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DISAPPEAR_LABELS,
  DISAPPEAR_OPTIONS,
  MAX_MESSAGE_LENGTH,
  MEDIA_LIMITS,
  MUTE_OPTIONS,
  REPORT_CATEGORIES,
  REPORT_CATEGORY_KEYS,
  TYPING_EMIT_MS,
  TYPING_IDLE_MS,
  type ConversationView,
  type MessageView,
  type MuteOption,
  type DatePlanView,
  type FriendIntroductionView,
  type ReportCategory,
  type StickerKey,
} from '@alarina/shared';
import { api, errorMessage, IS_WEB } from '@/lib/api';
import { forget, uploadMedia } from '@/lib/chat-media';
import { chatDay, sameDay } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { ask, confirm, showActionSheet } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, GlassButton, PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { Bubble, ChatBackdrop, DayPill, describe, HeaderTyping, kindIcon, SystemLine, TypingBubble, type ChatMessage } from '@/features/chat-ui';
import { MediaTile, MediaViewer, SendPreview, type Picked } from '@/features/chat-media';
import { ChatPanel, PanelSpace, type PanelMode, type RecentItem } from '@/features/chat-attach';
import { clipboard, hasAudio, mediaLibrary } from '@/lib/native';
import { MessageMenu, type MenuAction } from '@/features/chat-menu';
import { DatePlanCard, PlanSheet, SafetyFriendSheet } from '@/features/safe-date';
import { IntroduceSheet, IntroductionCard } from '@/features/introduce-friend';
import { toUploadJpeg } from '@/features/upload-jpeg';
import { track } from '@/lib/telemetry';

/* eslint-disable @typescript-eslint/no-require-imports */
/** Voice notes load only when this app build has the audio module (lib/native.ts). */
const Voice: typeof import('@/features/chat-voice') | null = hasAudio ? require('@/features/chat-voice') : null;
type VoiceRecorder = import('@/features/chat-voice').VoiceRecorder;
/** Without the audio module there's no mic (the send button shows instead), so this is never drawn. */
const noVoice = (): VoiceRecorder => ({ phase: 'idle', recording: false, locked: false, durationMs: 0, levels: [], start: async () => {}, stop: async () => {}, lock: () => {}, clearError: () => {} }) as unknown as VoiceRecorder;
const useVoiceRecorder: (onFinished: (uri: string, durationMs: number) => void) => VoiceRecorder = Voice?.useVoiceRecorder ?? noVoice;
/* eslint-enable @typescript-eslint/no-require-imports */

/** Live signals carry the updates (ADR 0017); this is only a safety net for a missed signal. */
const REFRESH_LIVE_MS = 60_000;
const REFRESH_OFFLINE_MS = 10_000;
/** Stop showing you as typing after this long without a keystroke. */
const TYPING_PAUSE_MS = 3_000;
/** Space for the tab bar, which stays visible under pushed screens. */
// Room for the tab bar under the message box. iOS's floating tab bar sits low, so the box only
// needs a little above it (it was 50, which left a gap).
const SYSTEM = new Set(['TIMER']);
/** On the web, let go of the focused button before a sheet opens, so closing it doesn't scroll back to it. */
const blurWeb = () => {
  if (IS_WEB) (globalThis.document?.activeElement as { blur?: () => void } | null | undefined)?.blur?.();
};
/** Chats where a date can be planned (ADR 0078): match and circle chats. */
const DATE_KINDS = new Set(['MATCH', 'CIRCLE']);
const SENDABLE = new Set(['TEXT', 'PHOTO', 'VIDEO', 'VOICE', 'STICKER']);

type Row = { key: string; kind: 'msg'; m: ChatMessage; first: boolean; last: boolean } | { key: string; kind: 'day'; label: string };

/** Newest first (for an inverted list), with day pills between days. */
function rows(messages: ChatMessage[]): Row[] {
  const out: Row[] = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    const newDay = !prev || !sameDay(prev.sentAt, m.sentAt);
    if (newDay) out.push({ key: `day:${m.sentAt}`, kind: 'day', label: chatDay(m.sentAt) });
    const next = messages[i + 1];
    const other = (a: ChatMessage, b: ChatMessage) => a.mine !== b.mine || (a.senderName ?? null) !== (b.senderName ?? null) || SYSTEM.has(a.kind) || SYSTEM.has(b.kind);
    const last = !next || other(next, m) || !sameDay(next.sentAt, m.sentAt);
    out.push({ key: m.id, kind: 'msg', m, first: newDay || other(prev!, m), last });
  });
  return out.reverse();
}

const temp = (fields: Partial<ChatMessage> & Pick<ChatMessage, 'kind'>): ChatMessage => ({
  id: `temp:${Date.now()}`,
  mine: true,
  text: '',
  sentAt: new Date().toISOString(),
  read: false,
  deleted: false,
  replyTo: null,
  media: null,
  starred: false,
  reactions: [],
  expiresAt: null,
  canDeleteForEveryone: false,
  pending: true,
  ...fields,
});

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
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const [menu, setMenu] = useState<MessageView | null>(null);
  const [viewer, setViewer] = useState<MessageView | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  // ADR 0057: the message you're editing, and the sticker picker.
  const [editing, setEditing] = useState<MessageView | null>(null);
  /** The + panel or the stickers, docked where the keyboard goes. */
  const [panel, setPanel] = useState<PanelMode>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  // Safe First Date (ADR 0078): the plans behind DATE_PLAN cards, the plan sheet and the friend picker.
  const [plans, setPlans] = useState<Map<string, DatePlanView>>(new Map());
  const [planSheet, setPlanSheet] = useState<{ editing: DatePlanView | null } | null>(null);
  const [sharing, setSharing] = useState<DatePlanView | null>(null);
  // Introduce a Friend (ADR 0080): the introductions behind INTRODUCTION cards, and the picker.
  const [intros, setIntros] = useState<Map<string, FriendIntroductionView>>(new Map());
  const [introducing, setIntroducing] = useState(false);
  const list = useRef<FlatList<Row>>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  if (view && !seen) setSeen(new Set(view.messages.map((m) => m.id)));

  const load = useCallback(async () => {
    try {
      const next = await api<ConversationView>(`/conversations/${id}/messages`);
      if (DATE_KINDS.has(next.kind) && next.messages.some((m) => m.kind === 'DATE_PLAN')) {
        void api<DatePlanView[]>(`/conversations/${id}/date-plans`)
          .then((list) => setPlans(new Map(list.map((p) => [p.id, p]))))
          .catch(() => undefined);
      }
      if (next.kind === 'FRIEND' && next.messages.some((m) => m.kind === 'INTRODUCTION')) {
        void api<FriendIntroductionView[]>(`/conversations/${id}/introductions`)
          .then((list) => setIntros(new Map(list.map((i) => [i.id, i]))))
          .catch(() => undefined);
      }
      // Keep any older pages already loaded (minus anything deleted or gone since).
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

  // Nothing downloaded outlives the chat screen.
  useEffect(() => () => forget(), []);

  useEffect(() => {
    if (!panel) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPanel(null);
      return true;
    });
    return () => sub.remove();
  }, [panel]);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      setKeyboard(true);
      setPanel(null);
      if (e.endCoordinates.height > 200) setKeyboardHeight(e.endCoordinates.height);
    });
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
    socket.on('messages:changed', onChanged);
    socket.on('conversation:changed', onChanged);
    socket.on('conversation:read', onRead);
    socket.on('presence', onPresence);
    socket.on('typing', onTyping);
    socket.on('connect', onReconnect);
    return () => {
      socket.off('message:new', onMessage);
      socket.off('messages:changed', onChanged);
      socket.off('conversation:changed', onChanged);
      socket.off('conversation:read', onRead);
      socket.off('presence', onPresence);
      socket.off('typing', onTyping);
      socket.off('connect', onReconnect);
      clearTimeout(typingTimer.current);
      clearTimeout(idleTimer.current);
    };
  }, [socket, id, load]);

  const voice = useVoiceRecorder((uri) => void sendFile({ uri, kind: 'VOICE', mime: 'audio/mp4' }, false));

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

  const quote = (m: MessageView | null) =>
    m ? { id: m.id, mine: m.mine, senderName: m.senderName ?? null, kind: m.kind, text: m.kind === 'TEXT' ? m.text : null, deleted: m.deleted } : null;

  /** Saves the edit to a message you sent a moment ago; it then shows "Edited". */
  async function saveEdit(m: MessageView, body: string) {
    setText('');
    setEditing(null);
    stopTyping();
    haptic.impact();
    try {
      const msg = await api<MessageView>(`/conversations/${id}/messages/${m.id}`, { method: 'PATCH', body: { text: body } });
      setView((v) => v && { ...v, messages: v.messages.map((x) => (x.id === msg.id ? msg : x)) });
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    }
  }

  async function sendSticker(key: StickerKey) {
    const answering = replyTo;
    setReplyTo(null);
    try {
      const msg = await api<MessageView>(`/conversations/${id}/stickers`, { method: 'POST', body: { sticker: key, ...(answering ? { replyToId: answering.id } : {}) } });
      setView((v) => v && { ...v, messages: [...v.messages, msg] });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function send() {
    const body = text.trim();
    if (!body || !view) return;
    if (editing) return saveEdit(editing, body);
    // Show it at once with a clock, like WhatsApp; swap in the real one when it's stored.
    const t = temp({ kind: 'TEXT', text: body, replyTo: quote(replyTo) });
    const answering = replyTo;
    setPending((p) => [...p, t]);
    setText('');
    setReplyTo(null);
    stopTyping();
    haptic.impact();
    try {
      const msg = await api<MessageView>(`/conversations/${id}/messages`, { method: 'POST', body: { text: body, ...(answering ? { replyToId: answering.id } : {}) } });
      setView((v) => v && { ...v, messages: [...v.messages, msg] });
      track('message_sent', { kind: 'text' });
    } catch (e) {
      setError(errorMessage(e));
      setText(body);
      setReplyTo(answering);
      haptic.warning();
    } finally {
      setPending((p) => p.filter((m) => m.id !== t.id));
    }
  }

  async function sendFile(item: { uri: string; kind: 'PHOTO' | 'VIDEO' | 'VOICE'; mime: string }, viewOnce: boolean) {
    const answering = replyTo;
    const t = temp({ kind: item.kind, replyTo: quote(answering), media: { mime: item.mime, width: null, height: null, durationMs: null, viewOnce, state: 'SENT' } });
    setPending((p) => [...p, t]);
    setReplyTo(null);
    setPicked(null);
    try {
      const msg = await uploadMedia(id, item.kind, item.uri, item.mime, { viewOnce, replyTo: answering?.id });
      setView((v) => v && { ...v, messages: [...v.messages, msg] });
      haptic.success();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setPending((p) => p.filter((m) => m.id !== t.id));
    }
  }

  async function pick(source: 'camera' | 'library') {
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images', 'videos'],
      quality: 1,
      exif: false,
      videoMaxDuration: MEDIA_LIMITS.VIDEO.seconds,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
    };
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : { granted: true };
    if (!perm.granted) {
      setError('Allow the camera in Settings to take a photo or video.');
      return;
    }
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    if (asset.type === 'video') {
      if ((asset.duration ?? 0) > MEDIA_LIMITS.VIDEO.seconds * 1000 + 1500) return setError('Videos can be up to a minute long.');
      if ((asset.fileSize ?? 0) > MEDIA_LIMITS.VIDEO.bytes) return setError('That video is too large. Try a shorter one.');
      setPicked({ uri: asset.uri, kind: 'VIDEO', mime: asset.mimeType === 'video/quicktime' ? 'video/quicktime' : 'video/mp4', durationMs: asset.duration });
      return;
    }
    try {
      // Re-encoding as JPEG also drops the photo's location (ADR 0027).
      setPicked({ uri: await toUploadJpeg(asset), kind: 'PHOTO', mime: 'image/jpeg', width: asset.width, height: asset.height });
    } catch {
      setError('That photo couldn’t be prepared. Try another.');
    }
  }

  /** A photo or video tapped in the + sheet's recent strip: same checks as the picker. */
  async function sendRecent(r: RecentItem, hd = false) {
    if (!photosOpen() || !mediaLibrary) return;
    try {
      const info = await mediaLibrary.getAssetInfoAsync(r.id, { shouldDownloadFromNetwork: true });
      const uri = info.localUri ?? info.uri;
      if (r.video) {
        if (r.duration > MEDIA_LIMITS.VIDEO.seconds + 1.5) return setError('Videos can be up to a minute long.');
        setPicked({ uri, kind: 'VIDEO', mime: /\.mov$/i.test(info.filename) ? 'video/quicktime' : 'video/mp4', durationMs: r.duration * 1000 });
        return;
      }
      // Re-encoding as JPEG also drops the photo's location (ADR 0027).
      setPicked({ uri: await toUploadJpeg({ uri, width: r.width, height: r.height } as ImagePicker.ImagePickerAsset, { hd }), kind: 'PHOTO', mime: 'image/jpeg', width: r.width, height: r.height });
    } catch {
      setError('That one couldn’t be prepared. Try Photos instead.');
    }
  }

  /** Your yes (or no) to photos and videos in a match or circle chat. */
  const allowPhotos = (allow: boolean) =>
    void act(async () => {
      await api(`/conversations/${id}/photos`, { method: 'PUT', body: { allow } });
      if (allow) haptic.success();
    });

  /** Photos may still need both people's yes (match and circle chats). True when they can send. */
  function photosOpen(): boolean {
    // Match and circle chats: photos and videos open up once you both agree (no unsolicited photos).
    const ph = view?.photos;
    if (ph?.required && !(ph.mine && ph.theirs)) {
      if (ph.mine) {
        setNotice(`Photos open up once ${first} agrees too.`);
        return false;
      }
      confirm(
        `Share photos with ${first}?`,
        ph.theirs ? `${first} has said yes. Photos and videos open up for both of you.` : `They open up once ${first} says yes too. You can change your mind anytime.`,
        'Allow Photos',
        () => allowPhotos(true),
        false,
      );
      return false;
    }
    return true;
  }

  /** Opens the + panel or the stickers in place of the keyboard; the same button again brings the keyboard back. */
  function togglePanel(mode: Exclude<PanelMode, null>) {
    haptic.tap();
    if (panel === mode) {
      setPanel(null);
      input.current?.focus();
      return;
    }
    Keyboard.dismiss();
    setPanel(mode);
  }

  function camera() {
    haptic.tap();
    if (photosOpen()) void pick('camera');
  }

  async function report(category: ReportCategory, block: boolean, messageId?: string) {
    if (!view) return;
    try {
      const source = view.kind === 'FRIEND' || view.kind === 'CIRCLE' ? { conversationId: view.id } : { introductionId: view.introductionId };
      await api('/reports', { method: 'POST', body: { ...source, category, block, ...(messageId ? { messageId } : {}) } });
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

  function startReport(messageId?: string) {
    showActionSheet(
      'What happened?',
      'Your report is private.',
      REPORT_CATEGORY_KEYS.map((k) => ({
        label: REPORT_CATEGORIES[k],
        onPress: () =>
          ask('Also block them?', 'Blocking ends this conversation for both of you.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Report Only', onPress: () => void report(k, false, messageId) },
            { text: 'Report and Block', style: 'destructive', onPress: () => void report(k, true, messageId) },
          ]),
      })),
    );
  }

  // ─── Message actions ─────────────────────────────────────────────────────

  async function act(fn: () => Promise<unknown>) {
    try {
      await fn();
      void load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const react = (m: MessageView, emoji: string | null) =>
    void act(() => api(`/conversations/${id}/messages/${m.id}/reaction`, { method: 'PUT', body: { emoji } }));

  const star = (ids: string[], starred: boolean) => {
    haptic.success();
    void act(() => api(`/conversations/${id}/messages/star`, { method: 'POST', body: { ids, starred } }));
  };

  function remove(msgs: MessageView[]) {
    const ids = msgs.map((m) => m.id);
    const forAll = msgs.every((m) => m.canDeleteForEveryone);
    const one = msgs.length === 1;
    const del = (forEveryone: boolean) =>
      void act(async () => {
        await api(`/conversations/${id}/messages/delete`, { method: 'POST', body: { ids, forEveryone } });
        setSelected(null);
        haptic.success();
      });
    ask(one ? 'Delete message?' : `Delete ${msgs.length} messages?`, forAll ? undefined : 'You can delete your own messages for everyone within 48 hours.', [
      ...(forAll ? [{ text: 'Delete for Everyone', style: 'destructive' as const, onPress: () => del(true) }] : []),
      { text: 'Delete for Me', style: 'destructive', onPress: () => del(false) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function menuActions(m: MessageView): MenuAction[] {
    if (!view) return [];
    const open = view.state === 'OPEN';
    const out: MenuAction[] = [];
    if (open && view.canSend) out.push({ icon: 'replyLine', label: 'Reply', onPress: () => { setReplyTo(m); input.current?.focus(); } });
    const clip = clipboard;
    if (m.kind === 'TEXT' && clip) out.push({ icon: 'copy', label: 'Copy', onPress: () => void clip.setStringAsync(m.text).then(() => haptic.success()) });
    if (open && m.canEdit && view.canSend)
      out.push({
        icon: 'pencil',
        label: 'Edit',
        onPress: () => {
          setReplyTo(null);
          setEditing(m);
          setText(m.text);
          input.current?.focus();
        },
      });
    if (SENDABLE.has(m.kind)) out.push({ icon: 'starOutline', label: m.starred ? 'Unstar' : 'Star', onPress: () => star([m.id], !m.starred) });
    out.push({ icon: 'selectCircle', label: 'Select', onPress: () => setSelected(new Set([m.id])) });
    if (!m.mine && view.kind !== 'CHECK_IN' && open) out.push({ icon: 'flagLine', label: 'Report', destructive: true, onPress: () => startReport(m.id) });
    out.push({ icon: 'trashLine', label: 'Delete', destructive: true, onPress: () => remove([m]) });
    return out;
  }

  function toggle(mid: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(mid)) next.delete(mid);
      else next.add(mid);
      return next.size ? next : null;
    });
  }

  function jumpTo(mid: string, data: Row[]) {
    const index = data.findIndex((r) => r.kind === 'msg' && r.m.id === mid);
    if (index >= 0) list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
  }

  // ─── Chat menu ───────────────────────────────────────────────────────────

  function setTimer() {
    if (!view) return;
    showActionSheet(
      'Disappearing messages',
      'New messages disappear for everyone after the time you choose.',
      DISAPPEAR_OPTIONS.map((s) => ({
        label: `${DISAPPEAR_LABELS[s]}${view.disappearSeconds === s ? '  ✓' : ''}`,
        onPress: () => void act(() => api(`/conversations/${id}/timer`, { method: 'PUT', body: { seconds: s } })),
      })),
    );
  }

  function openMenu() {
    if (!view) return;
    const prefs = (body: { archived?: boolean; favourite?: boolean; mute?: MuteOption }) =>
      void act(async () => {
        await api(`/conversations/${id}/prefs`, { method: 'PATCH', body });
        haptic.success();
      });
    const common = [
      ...(DATE_KINDS.has(view.kind) && view.state === 'OPEN' && view.canSend ? [{ label: 'Plan a Date', icon: 'calendar' as IconName, onPress: () => setPlanSheet({ editing: null }) }] : []),
      ...(view.kind === 'FRIEND' && view.state === 'OPEN' && view.canSend ? [{ label: 'Introduce a Friend', icon: 'introductions' as IconName, onPress: () => setIntroducing(true) }] : []),
      { label: 'Starred Messages', onPress: () => router.push({ pathname: '/chats/starred', params: { conversation: id } }) },
      { label: 'Select Messages', onPress: () => setSelected(new Set()) },
      ...(view.state === 'OPEN' && view.canSend ? [{ label: `Disappearing Messages: ${DISAPPEAR_LABELS[(view.disappearSeconds || 0) as 0]}`, onPress: setTimer }] : []),
      ...(view.photos?.required && view.state === 'OPEN'
        ? [{ label: view.photos.mine ? 'Stop Sharing Photos' : 'Allow Photos', icon: 'photoLine' as IconName, onPress: () => allowPhotos(!view.photos.mine) }]
        : []),
      view.mutedUntil
        ? { label: 'Unmute', icon: 'bell' as IconName, onPress: () => prefs({ mute: 'OFF' }) }
        : {
            label: 'Mute Notifications',
            icon: 'bellSlash' as IconName,
            onPress: () =>
              showActionSheet('Mute notifications', 'Messages still arrive; you just aren’t notified.', (Object.keys(MUTE_OPTIONS) as (keyof typeof MUTE_OPTIONS)[]).map((k) => ({ label: MUTE_OPTIONS[k], onPress: () => prefs({ mute: k }) }))),
          },
      { label: view.favourite ? 'Remove from Favourites' : 'Add to Favourites', onPress: () => prefs({ favourite: !view.favourite }) },
      { label: view.archived ? 'Unarchive Chat' : 'Archive Chat', onPress: () => prefs({ archived: !view.archived }) },
      {
        label: 'Delete Chat',
        destructive: true,
        onPress: () =>
          confirm('Delete this chat?', 'Its messages are removed for you. The others keep their copy.', 'Delete', () =>
            void act(async () => {
              await api('/conversations/clear', { method: 'POST', body: { ids: [id] } });
              router.back();
            }),
          ),
      },
    ];
    if (view.kind === 'CHECK_IN') {
      const mine = !!view.checkIn?.mine;
      showActionSheet(view.name ?? 'Check-in', undefined, [
        ...common,
        {
          label: 'Leave Check-in',
          destructive: true,
          onPress: () =>
            confirm('Leave this check-in?', mine ? 'It ends for everyone in it.' : 'You won’t see new messages here.', 'Leave', async () => {
              try {
                await api(`/conversations/${view.id}/leave`, { method: 'POST' });
                router.back();
              } catch (e) {
                setError(errorMessage(e));
              }
            }),
        },
      ]);
      return;
    }
    showActionSheet(view.name ?? 'Conversation', undefined, [
      ...common,
      { label: 'Report…', onPress: () => startReport() },
      {
        label: 'Block',
        destructive: true,
        onPress: () =>
          confirm(
            'Block this person?',
            view.kind === 'FRIEND'
              ? "The chat ends, you're no longer friends, and they can't reach you here."
              : view.kind === 'CIRCLE'
                ? 'The chat ends and you stop seeing each other in your circles.'
                : "The conversation ends and they'll never be suggested to you again.",
            'Block',
            async () => {
              try {
                await api(view.kind === 'FRIEND' || view.kind === 'CIRCLE' ? `/conversations/${view.id}/block` : `/introductions/${view.introductionId}/block`, { method: 'POST' });
                router.back();
              } catch (e) {
                setError(errorMessage(e));
              }
            },
          ),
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
  const header = insets.top + 56;
  // Friend and circle chats (ADR 0036, 0053) work alike: no introduction behind them.
  const friend = view.kind === 'FRIEND' || view.kind === 'CIRCLE';
  const photo = !open || group ? null : friend ? `/conversations/${view.id}/photo` : `/introductions/${view.introductionId}/photo`;
  const first = (view.name ?? 'them').split(' ')[0]!;
  const empty = open && !group && !view.messages.length && !pending.length;
  const waitingFor = (view.name ?? '').replace(' & ', ' or ');
  const hoursLeft = ci?.expiresAt ? Math.max(1, Math.ceil((new Date(ci.expiresAt).getTime() - Date.now()) / 3_600_000)) : 0;
  const canType = view.canSend;
  const hasText = !!text.trim();
  const picks = selected ? view.messages.filter((m) => selected.has(m.id)) : [];
  const bottom = keyboard ? space.sm : panel ? 0 : Math.max(insets.bottom, space.sm);

  const mediaFor = (m: ChatMessage) => {
    if (!m.media || m.deleted) return undefined;
    if (m.kind === 'VOICE') {
      if (m.pending) return <PendingMedia label="Sending voice note…" mine />;
      return Voice ? <Voice.VoiceNote conversationId={id} m={m} /> : <PendingMedia label="Update the app to play voice notes" mine={m.mine} />;
    }
    if (m.pending) return <PendingMedia label={m.kind === 'VIDEO' ? 'Sending video…' : 'Sending photo…'} mine />;
    return <MediaTile conversationId={id} m={m} onOpen={() => setViewer(m)} />;
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ChatBackdrop />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={list}
          data={data}
          inverted
          keyExtractor={(r) => r.key}
          keyboardDismissMode="interactive"
          onScrollBeginDrag={() => panel && setPanel(null)}
          keyboardShouldPersistTaps="handled"
          onEndReached={() => void loadOlder()}
          onEndReachedThreshold={0.3}
          onScrollToIndexFailed={() => undefined}
          contentContainerStyle={{ paddingTop: space.md, paddingBottom: header + space.sm, flexGrow: 1 }}
          renderItem={({ item }) =>
            item.kind === 'day' ? (
              <DayPill label={item.label} />
            ) : SYSTEM.has(item.m.kind) ? (
              <SystemLine m={item.m} name={group ? null : first} />
            ) : item.m.kind === 'DATE_PLAN' && !item.m.deleted ? (
              <DatePlanCard
                plan={plans.get(item.m.text)}
                otherName={first}
                otherPhoto={photo}
                canAct={open && canType}
                onChanged={(next) => (next ? setPlans((m) => new Map(m).set(next.id, next)) : void load())}
                onEdit={(p) => setPlanSheet({ editing: p })}
                onShare={(p) => setSharing(p)}
              />
            ) : item.m.kind === 'INTRODUCTION' && !item.m.deleted ? (
              <IntroductionCard
                intro={intros.get(item.m.text)}
                canAct={open && canType}
                onChanged={(next) => (next ? setIntros((m) => new Map(m).set(next.id, next)) : void load())}
              />
            ) : (
              <Bubble
                m={item.m}
                first={item.first}
                last={item.last}
                fresh={!item.m.mine && !!seen && !seen.has(item.m.id)}
                media={mediaFor(item.m)}
                selecting={!!selected}
                selected={!!selected?.has(item.m.id)}
                onToggle={() => toggle(item.m.id)}
                onLongPress={() => setMenu(item.m)}
                onReply={open && canType ? () => { setReplyTo(item.m); input.current?.focus(); } : undefined}
                onQuote={(mid) => jumpTo(mid, data)}
              />
            )
          }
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
              {voice.error ? <Banner message={voice.error} /> : null}
              {notice ? <Banner message={notice} tone="green" /> : null}
              {!open ? <Notice icon="info" text={view.stateMessage ?? 'This conversation has ended.'} /> : null}
              {open && view.disappearSeconds ? <Notice icon="timer" text={`Messages disappear after ${DISAPPEAR_LABELS[view.disappearSeconds as 86_400]?.toLowerCase() ?? 'a while'}.`} /> : null}
              {open && ci?.waiting ? (
                <Notice icon="clock" text={ci.mine ? `Waiting for ${waitingFor} to say yes. It stays open for ${hoursLeft}h.` : 'Waiting to open.'} />
              ) : null}
            </View>
          }
        />

        {selected ? (
          <SelectionBar
            count={picks.length}
            bottom={bottom}
            canStar={picks.length > 0 && picks.every((m) => SENDABLE.has(m.kind) && !m.deleted)}
            allStarred={picks.length > 0 && picks.every((m) => m.starred)}
            onStar={() => {
              star(picks.map((m) => m.id), !picks.every((m) => m.starred));
              setSelected(null);
            }}
            onDelete={() => picks.length && remove(picks)}
          />
        ) : canType ? (
          /*
            The message bar, as WhatsApp: no bar behind it, separate glass pieces floating over the
            chat. A round +, the text box with the sticker button inside it, a round camera and the
            coral mic. Typing hides the camera and turns the mic into send; an open panel turns the
            + (or the sticker button) into the keyboard. Hold the mic to record.
          */
          <View style={{ paddingHorizontal: space.sm, paddingTop: 6, paddingBottom: bottom }}>
            {view.photos?.required && view.photos.theirs && !view.photos.mine && !editing && !replyTo ? (
              <PhotosAsk name={first} onAllow={() => allowPhotos(true)} />
            ) : null}
            {editing || replyTo ? (
              <Glass style={{ borderRadius: 22, paddingHorizontal: space.sm, paddingTop: 2, marginBottom: 6, marginHorizontal: 2 }}>
                {editing ? (
                  <EditBar
                    onClose={() => {
                      setEditing(null);
                      setText('');
                    }}
                  />
                ) : replyTo ? (
                  <ReplyBar m={replyTo} name={first} onClose={() => setReplyTo(null)} />
                ) : null}
              </Glass>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
              {voice.locked && Voice ? (
                <Voice.LockedPanel rec={voice} />
              ) : voice.recording && Voice ? (
                <Voice.HoldBar rec={voice} />
              ) : (
                <>
                  <GlassButton
                    icon={panel === 'attach' ? 'keyboard' : 'plus'}
                    label={panel === 'attach' ? 'Keyboard' : 'Send a photo, video or sticker'}
                    size={44}
                    weight="regular"
                    iconScale={0.5}
                    onPress={() => togglePanel('attach')}
                  />
                  {/* The text box, with the sticker button inside it on the right. */}
                  <Glass style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', minHeight: 44, paddingLeft: 16, paddingRight: 4, borderRadius: 22 }}>
                    <TextInput
                      ref={input}
                      value={text}
                      onChangeText={changeText}
                      onBlur={stopTyping}
                      onFocus={() => setPanel(null)}
                      placeholder={group ? 'Message everyone' : 'Message'}
                      placeholderTextColor={c.placeholder}
                      selectionColor={c.tint}
                      multiline
                      maxLength={MAX_MESSAGE_LENGTH}
                      accessibilityLabel="Message"
                      style={[typeRamp.body, { flex: 1, maxHeight: 130, color: c.label, paddingTop: Platform.OS === 'ios' ? 11 : 8, paddingBottom: Platform.OS === 'ios' ? 11 : 8 }]}
                    />
                    <Pressable
                      onPress={() => togglePanel('stickers')}
                      accessibilityRole="button"
                      accessibilityLabel={panel === 'stickers' ? 'Keyboard' : 'Stickers'}
                      hitSlop={6}
                      style={({ pressed }) => ({ width: 38, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}
                    >
                      <Icon name={panel === 'stickers' ? 'keyboard' : 'smiley'} size={24} color={c.label} weight="regular" />
                    </Pressable>
                  </Glass>
                  {!hasText && !IS_WEB ? <GlassButton icon="cameraLine" label="Take a photo or video" size={44} weight="regular" iconScale={0.5} onPress={camera} /> : null}
                </>
              )}
              {voice.locked ? null : hasText || IS_WEB || !Voice ? <SendButton on={hasText} onPress={() => void send()} /> : <Voice.HoldMic rec={voice} />}
            </View>
            <PanelSpace mode={panel} height={keyboardHeight || 300 + insets.bottom} />
          </View>
        ) : open && view.messagingConsented && view.needsVerification ? (
          <VerifyCard first={first} bottom={Math.max(insets.bottom, space.sm)} />
        ) : open && !view.messagingConsented ? (
          <ConsentCard busy={busy === 'agree'} onAgree={() => void agree()} bottom={Math.max(insets.bottom, space.sm)} />
        ) : (
          <View style={{ height: Math.max(insets.bottom, space.sm) }} />
        )}
      </KeyboardAvoidingView>

      {/* The + and sticker panel: one card that can grow over the chat (as WhatsApp). */}
      {canType && !selected ? (
        <ChatPanel
          mode={panel}
          height={keyboardHeight || 300 + insets.bottom}
          top={insets.top + 62}
          canPhotos={photosOpen}
          onLibrary={() => void pick('library')}
          onRecent={
            IS_WEB
              ? undefined
              : (r, hd) => {
                  setPanel(null);
                  void sendRecent(r, hd);
                }
          }
          onSticker={(k) => void sendSticker(k)}
          onClose={() => setPanel(null)}
          options={[
            ...(IS_WEB ? [] : [{ key: 'camera', icon: 'camera' as const, label: 'Camera', color: c.label, onPress: () => photosOpen() && void pick('camera') }]),
            { key: 'stickers', icon: 'smileyFill' as const, label: 'Stickers', color: '#F4B400', onPress: () => setPanel('stickers') },
            ...(DATE_KINDS.has(view.kind) ? [{ key: 'date', icon: 'calendar' as const, label: 'Plan a Date', color: c.tint, onPress: () => { blurWeb(); setPanel(null); setPlanSheet({ editing: null }); } }] : []),
            ...(view.kind === 'FRIEND' ? [{ key: 'introduce', icon: 'introductions' as const, label: 'Introduce', color: c.tint, onPress: () => { blurWeb(); setPanel(null); setIntroducing(true); } }] : []),
          ]}
        />
      ) : null}

      {/*
        Header, as WhatsApp: no bar, separate glass pieces floating over the chat. A round back
        button, their photo and name in a capsule (tap for their profile), and the menu on the right.
        In select mode, the count.
      */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top + 4, paddingHorizontal: space.md }}>
        {selected ? (
          <View style={{ height: 52, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <GlassButton icon="close" label="Done Selecting" size={44} onPress={() => setSelected(null)} />
            <Glass style={{ height: 44, borderRadius: 22, justifyContent: 'center', paddingHorizontal: space.lg }}>
              <Text variant="headline" weight="700">
                {picks.length ? `${picks.length} selected` : 'Select messages'}
              </Text>
            </Glass>
          </View>
        ) : (
          <View pointerEvents="box-none" style={{ height: 52, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <GlassButton icon="back" label="Back" size={44} onPress={() => router.back()} />
            <View pointerEvents="box-none" style={{ flex: 1, flexDirection: 'row' }}>
              <Pressable
                onPress={() => {
                  haptic.tap();
                  if (view.kind === 'FRIEND' && view.friendId) router.push({ pathname: '/friend/[id]', params: { id: view.friendId } });
                  else if (view.kind === 'CIRCLE' && view.memberId && personById(view.memberId)) router.push({ pathname: '/person/[id]', params: { id: view.memberId, from: 'circle' } });
                  else if (view.introductionId) router.push({ pathname: '/match/[id]', params: { id: view.introductionId, name: view.name ?? '' } });
                }}
                disabled={!open || group}
                accessibilityRole="button"
                accessibilityLabel={`See ${view.name ?? 'their'} profile`}
                style={({ pressed }) => ({ maxWidth: '100%', transform: [{ scale: pressed ? 0.97 : 1 }] })}
              >
                <Glass style={{ height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 4, paddingRight: space.lg }}>
                  <View>
                    {group ? (
                      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
                        <Icon name="people" size={18} color={c.secondaryLabel} weight="regular" />
                      </View>
                    ) : (
                      <View style={{ padding: 1.5, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.85)' }}>
                        <PersonPhoto path={photo} style={{ width: 33, height: 33, borderRadius: 16.5 }} />
                      </View>
                    )}
                    {live && theyOnline ? <View style={{ position: 'absolute', right: -1, bottom: -1, width: 12, height: 12, borderRadius: 6, backgroundColor: c.green, borderWidth: 2, borderColor: c.surface }} /> : null}
                  </View>
                  <View style={{ flexShrink: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Text variant="headline" weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>
                        {view.name ?? 'Conversation'}
                      </Text>
                      {view.mutedUntil ? <Icon name="bellSlash" size={12} color={c.tertiaryLabel} /> : null}
                      {view.disappearSeconds ? <Icon name="timer" size={12} color={c.tertiaryLabel} /> : null}
                    </View>
                    {live && (theyTyping || theyOnline) ? (
                      <Animated.View key={theyTyping ? 'typing' : 'online'} entering={FadeIn.duration(180)}>
                        {theyTyping ? (
                          <HeaderTyping />
                        ) : (
                          <Text variant="caption2" weight="600" color="secondaryLabel">
                            online
                          </Text>
                        )}
                      </Animated.View>
                    ) : null}
                  </View>
                </Glass>
              </Pressable>
            </View>
            <GlassButton icon="more" label="Chat Options" size={44} onPress={openMenu} />
          </View>
        )}
      </View>

      {DATE_KINDS.has(view.kind) ? (
        <>
          <PlanSheet
            visible={!!planSheet}
            conversationId={id}
            otherName={first}
            otherPhoto={photo}
            editing={planSheet?.editing ?? null}
            onClose={() => {
              setPlanSheet(null);
              void load();
            }}
            onSent={(p) => {
              track('date_planned');
              setPlans((m) => new Map(m).set(p.id, p));
              setPlanSheet(null);
              void load();
            }}
          />
          <SafetyFriendSheet
            plan={sharing}
            otherName={first}
            onClose={() => setSharing(null)}
            onShared={(next) => {
              setSharing(null);
              if (next) setPlans((m) => new Map(m).set(next.id, next));
              void load();
            }}
          />
        </>
      ) : null}
      {view.kind === 'FRIEND' ? (
        <IntroduceSheet
          visible={introducing}
          conversationId={id}
          otherName={first}
          onClose={() => setIntroducing(false)}
          onSent={(i) => {
            track('friend_introduced');
            setIntros((m) => new Map(m).set(i.id, i));
            setIntroducing(false);
            void load();
          }}
        />
      ) : null}
      {menu ? (
        <MessageMenu
          m={menu}
          onReact={open && SENDABLE.has(menu.kind) ? (e) => react(menu, e) : null}
          actions={menuActions(menu)}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {viewer ? (
        <MediaViewer
          conversationId={id}
          m={viewer}
          from={viewer.mine ? 'You' : (viewer.senderName ?? first)}
          onClose={() => {
            setViewer(null);
            void load();
          }}
          onReport={open && !group ? () => startReport(viewer.id) : undefined}
        />
      ) : null}
      {picked ? (
        <SendPreview
          item={picked}
          name={group ? 'everyone' : first}
          onCancel={() => setPicked(null)}
          onSend={(once, uri) => void sendFile(uri ? { ...picked, uri, mime: 'image/jpeg' } : picked, once)}
        />
      ) : null}
    </View>
  );
}

function PendingMedia({ label, mine }: { label: string; mine?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
      <Icon name="clock" size={14} color={mine ? '#FFFFFF' : c.secondaryLabel} />
      <Text variant="subheadline" weight="600" style={{ color: mine ? '#FFFFFF' : c.label }}>
        {label}
      </Text>
    </View>
  );
}

/** Above the composer while replying: who and what you're answering. */
/** They've said yes to photos; you haven't yet. One tap to agree, or just ignore it. */
function PhotosAsk({ name, onAllow }: { name: string; onAllow: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm, paddingVertical: 8, paddingLeft: space.md, paddingRight: 6, borderRadius: 16, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
      <Icon name="photoLine" size={16} color={c.tint} />
      <Text variant="subheadline" weight="600" style={{ flex: 1 }} numberOfLines={2}>
        {`${name} would like to share photos`}
      </Text>
      <Pressable onPress={onAllow} accessibilityRole="button" style={({ pressed }) => ({ height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', backgroundColor: c.tint, opacity: pressed ? 0.8 : 1 })}>
        <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>
          Allow
        </Text>
      </Pressable>
    </View>
  );
}

/** Shown above the message box while you edit a message you sent. */
function EditBar({ onClose }: { onClose: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm, paddingVertical: 8, paddingHorizontal: space.md, borderRadius: 16, borderLeftWidth: 3, borderLeftColor: c.tint, backgroundColor: c.surface }}>
      <Icon name="pencil" size={14} color={c.tint} />
      <Text variant="subheadline" weight="700" style={{ flex: 1 }}>
        Editing message
      </Text>
      <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Stop editing">
        <Icon name="close" size={13} color={c.secondaryLabel} />
      </Pressable>
    </View>
  );
}

function ReplyBar({ m, name, onClose }: { m: MessageView; name: string; onClose: () => void }) {
  const c = useColors();
  const icon = kindIcon(m.kind);
  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.sm, marginLeft: 50, paddingVertical: 8, paddingHorizontal: space.md, borderRadius: 16, borderLeftWidth: 3, borderLeftColor: c.tint, backgroundColor: c.surface }}
    >
      <View style={{ flex: 1 }}>
        <Text variant="caption1" weight="700" color="tint">
          Replying to {m.mine ? 'yourself' : (m.senderName ?? name)}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {icon ? <Icon name={icon} size={11} color={c.secondaryLabel} /> : null}
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1} style={{ flexShrink: 1 }}>
            {describe(m)}
          </Text>
        </View>
      </View>
      <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel reply">
        <Icon name="close" size={14} color={c.secondaryLabel} />
      </Pressable>
    </Animated.View>
  );
}

/** Select mode: star or delete what's picked. */
function SelectionBar({ count, bottom, canStar, allStarred, onStar, onDelete }: { count: number; bottom: number; canStar: boolean; allStarred: boolean; onStar: () => void; onDelete: () => void }) {
  const c = useColors();
  const item = (icon: IconName, label: string, onPress: () => void, enabled: boolean, tone?: string) => (
    <Pressable
      onPress={onPress}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 3, paddingVertical: space.sm, opacity: !enabled ? 0.35 : pressed ? 0.6 : 1 })}
    >
      <Icon name={icon} size={20} color={tone ?? c.label} />
      <Text variant="caption2" weight="600" style={{ color: tone ?? c.label }}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', paddingTop: space.sm, paddingBottom: bottom, paddingHorizontal: space.xl, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator, backgroundColor: c.surface }}>
      {item(allStarred ? 'starOutline' : 'star', allStarred ? 'Unstar' : 'Star', onStar, canStar)}
      {item('trash', count > 1 ? `Delete ${count}` : 'Delete', onDelete, count > 0, c.tint)}
    </View>
  );
}

/** A flat send button that springs in once there's something to send. */
function SendButton({ on, onPress }: { on: boolean; onPress: () => void }) {
  const c = useColors();
  const s = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    s.set(withSpring(on ? 1 : 0, { damping: 14, stiffness: 260 }));
  }, [on, s]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + s.get() * 0.65, transform: [{ scale: 0.82 + s.get() * 0.18 }] }));
  return (
    <Pressable onPress={onPress} disabled={!on} accessibilityRole="button" accessibilityLabel="Send" hitSlop={6}>
      <Animated.View style={[{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }, style]}>
        <Icon name="paperplane" size={18} color="#FFFFFF" />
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

function Notice({ icon, text }: { icon: 'lock' | 'info' | 'clock' | 'timer'; text: string }) {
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

/** ADR 0046: a match chat needs a verified ID before you can send. Reading still works. */
function VerifyCard({ first, bottom }: { first: string; bottom: number }) {
  const c = useColors();
  return (
    <Animated.View
      entering={FadeInDown.duration(320)}
      style={{ marginHorizontal: space.sm, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: bottom, borderTopLeftRadius: 30, borderTopRightRadius: 30, borderCurve: 'continuous', backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0, borderColor: c.separator, gap: space.md }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Icon name="shield" size={22} color={c.tint} />
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="800">Verify your ID to chat</Text>
          <Text variant="footnote" color="secondaryLabel">Everyone here is verified before they can message, {first} too.</Text>
        </View>
      </View>
      <Pressable
        onPress={() => {
          haptic.tap();
          router.push('/verify');
        }}
        accessibilityRole="button"
        style={({ pressed }) => ({ height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, opacity: pressed ? 0.85 : 1 })}
      >
        <Text variant="headline" weight="700" style={{ color: c.background }}>Verify my ID</Text>
      </Pressable>
    </Animated.View>
  );
}

/**
 * The one-time messaging consent (ADRs 0010, 0052, 0067), docked where the composer goes so it
 * never sits under the tab bar: a glass sheet, four tiles that say how chats work, one button.
 */
function ConsentCard({ busy, onAgree, bottom }: { busy: boolean; onAgree: () => void; bottom: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  // How chats work now (ADR 0067), in four tiles. Plain facts, no fine print.
  const facts: { icon: IconName; title: string; body: string }[] = [
    { icon: 'lock', title: 'Private', body: 'Only the people in this chat can read it.' },
    { icon: 'chatsOutline', title: 'Messages stay', body: 'Your chats are kept. Disappearing messages are up to you.' },
    { icon: 'photoLine', title: 'Photos stay', body: 'Or send one as view once.' },
    { icon: 'shield', title: 'Looked after', body: 'Encrypted when stored. Reviewed only if reported.' },
  ];
  const enter = (i: number) => (reduce ? undefined : FadeInDown.delay(90 + i * 60).duration(340).easing(Easing.out(Easing.cubic)));
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(320)} style={{ marginHorizontal: space.sm }}>
      <Glass
        style={{
          paddingHorizontal: space.lg,
          paddingTop: space.md,
          paddingBottom: bottom,
          borderTopLeftRadius: 30,
          borderTopRightRadius: 30,
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
          gap: space.lg,
        }}
      >
        <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: c.separator }} />
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Icon name="chatsOutline" size={28} color={c.tint} />
          <Text variant="title2" weight="800" align="center" style={{ letterSpacing: -0.3 }}>
            Before you say hi
          </Text>
          <Text variant="subheadline" color="secondaryLabel" align="center">
            How chats work here. You agree once.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {facts.map((f, i) => (
            <Animated.View
              key={f.title}
              entering={enter(i)}
              accessible
              accessibilityLabel={`${f.title}. ${f.body}`}
              style={{ flexBasis: '47%', flexGrow: 1, padding: space.md, gap: 6, borderRadius: 20, borderCurve: 'continuous', backgroundColor: c.fill }}
            >
              <Icon name={f.icon} size={20} color={c.tint} />
              <Text variant="subheadline" weight="800">
                {f.title}
              </Text>
              <Text variant="footnote" color="secondaryLabel">
                {f.body}
              </Text>
            </Animated.View>
          ))}
        </View>
        <Animated.View entering={enter(4)} style={{ gap: space.sm }}>
          <Pressable
            onPress={() => {
              haptic.impact();
              onAgree();
            }}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Agree and start chatting"
            style={({ pressed }) => ({
              height: 54,
              borderRadius: 27,
              flexDirection: 'row',
              gap: space.sm,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.tint,
              opacity: busy ? 0.6 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}
          >
            <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
              {busy ? 'One moment…' : 'Agree and start chatting'}
            </Text>
          </Pressable>
          <Text variant="caption1" color="tertiaryLabel" align="center">
            You can change these anytime in Privacy.
          </Text>
        </Animated.View>
      </Glass>
    </Animated.View>
  );
}
