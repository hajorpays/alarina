import { personById } from '@/lib/people';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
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
import { ChatPanel, type PanelMode, type RecentItem } from '@/features/chat-attach';
import { PhotoGallery } from '@/features/chat-gallery';
import { clipboard, hasAudio, mediaLibrary, screenCapture } from '@/lib/native';
import { MessageMenu, type MenuAction } from '@/features/chat-menu';
import { toUploadJpeg } from '@/features/upload-jpeg';

/* eslint-disable @typescript-eslint/no-require-imports */
/** Voice notes load only when this app build has the audio module (lib/native.ts). */
const Voice: typeof import('@/features/chat-voice') | null = hasAudio ? require('@/features/chat-voice') : null;
type VoiceRecorder = { recording: boolean; durationMs: number; start: () => Promise<void>; stop: (send: boolean) => Promise<void>; error?: string; clearError: () => void };
const noVoice = (): VoiceRecorder => ({ recording: false, durationMs: 0, start: async () => {}, stop: async () => {}, clearError: () => {} });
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
const TAB_BAR = Platform.OS === 'ios' ? 34 : 0;
const SYSTEM = new Set(['SCREENSHOT', 'TIMER']);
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
  const [gallery, setGallery] = useState(false);
  const list = useRef<FlatList<Row>>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  if (view && !seen) setSeen(new Set(view.messages.map((m) => m.id)));

  const load = useCallback(async () => {
    try {
      const next = await api<ConversationView>(`/conversations/${id}/messages`);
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

  // Leaving the chat (closing it, or the app going to the background) tells the server, so "after
  // viewing" messages everyone has seen can go, as on Snapchat (ADR 0057).
  useEffect(() => {
    const away = () => void api(`/conversations/${id}/away`, { method: 'POST' }).catch(() => undefined);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') away();
    });
    return () => {
      sub.remove();
      away();
    };
  }, [id]);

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

  // A screenshot in an open chat is announced to everyone in it (ADR 0052).
  const isOpen = view?.state === 'OPEN';
  useEffect(() => {
    if (IS_WEB || !isOpen || !screenCapture) return;
    const sub = screenCapture.addScreenshotListener(() => {
      void api(`/conversations/${id}/screenshot`, { method: 'POST' }).catch(() => undefined);
    });
    return () => sub.remove();
  }, [id, isOpen]);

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
  async function sendRecent(r: RecentItem) {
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
      setPicked({ uri: await toUploadJpeg({ uri, width: r.width, height: r.height } as ImagePicker.ImagePickerAsset), kind: 'PHOTO', mime: 'image/jpeg', width: r.width, height: r.height });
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
    if (open && view.canSend) out.push({ icon: 'reply', label: 'Reply', onPress: () => { setReplyTo(m); input.current?.focus(); } });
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
    // Saved in the chat: it stays for everyone, whatever the disappearing setting (ADR 0057).
    if (m.canSave)
      out.push({
        icon: m.saved ? 'bookmark' : 'bookmarkLine',
        label: m.saved ? 'Unsave in Chat' : 'Save in Chat',
        onPress: () =>
          void act(async () => {
            await api(`/conversations/${id}/messages/${m.id}/saved`, { method: 'PUT', body: { saved: !m.saved } });
            haptic.success();
          }),
      });
    if (SENDABLE.has(m.kind)) out.push({ icon: m.starred ? 'starOutline' : 'star', label: m.starred ? 'Unstar' : 'Star', onPress: () => star([m.id], !m.starred) });
    out.push({ icon: 'selectCircle', label: 'Select', onPress: () => setSelected(new Set([m.id])) });
    if (!m.mine && view.kind !== 'CHECK_IN' && open) out.push({ icon: 'flag', label: 'Report', destructive: true, onPress: () => startReport(m.id) });
    out.push({ icon: 'trash', label: 'Delete', destructive: true, onPress: () => remove([m]) });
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
      'After viewing: gone once you’ve both seen them and left the chat. Saved messages always stay.',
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
  const bottom = keyboard ? space.sm : panel ? 0 : Math.max(insets.bottom, space.sm) + TAB_BAR;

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
          <Glass style={{ paddingHorizontal: space.sm, paddingTop: 6, paddingBottom: bottom, borderRadius: 0, borderWidth: 0, borderTopWidth: StyleSheet.hairlineWidth }}>
            {view.photos?.required && view.photos.theirs && !view.photos.mine && !editing && !replyTo ? (
              <PhotosAsk name={first} onAllow={() => allowPhotos(true)} />
            ) : null}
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
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
              {!voice.recording ? (
                <Pressable
                  onPress={() => togglePanel('attach')}
                  accessibilityRole="button"
                  accessibilityLabel="Send a photo, video or sticker"
                  hitSlop={6}
                  style={({ pressed }) => ({ width: 36, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}
                >
                  <PlusIcon open={panel === 'attach'} />
                </Pressable>
              ) : null}
              {/* The text box, with the sticker button inside it on the right. */}
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'flex-end',
                  minHeight: 44,
                  paddingLeft: 14,
                  paddingRight: 4,
                  borderRadius: 22,
                  borderCurve: 'continuous',
                  backgroundColor: c.glass,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: c.glassBorder,
                }}
              >
                {voice.recording && Voice ? (
                  <Voice.RecordingBar durationMs={voice.durationMs} onCancel={() => void voice.stop(false)} onSend={() => void voice.stop(true)} />
                ) : (
                  <>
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
                      style={({ pressed }) => ({ width: 36, height: 42, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}
                    >
                      <Icon name={panel === 'stickers' ? 'keyboard' : 'smiley'} size={22} color={c.secondaryLabel} />
                    </Pressable>
                  </>
                )}
              </View>
              {/* Camera straight away, then a round mic that turns into send once you type. */}
              {!voice.recording && !hasText && !IS_WEB ? (
                <Pressable
                  onPress={camera}
                  accessibilityRole="button"
                  accessibilityLabel="Take a photo or video"
                  hitSlop={6}
                  style={({ pressed }) => ({ width: 36, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}
                >
                  <Icon name="cameraLine" size={23} color={c.label} />
                </Pressable>
              ) : null}
              {voice.recording ? null : hasText || IS_WEB || !Voice ? (
                <SendButton on={hasText} onPress={() => void send()} />
              ) : (
                <Pressable
                  onPress={() => void voice.start()}
                  accessibilityRole="button"
                  accessibilityLabel="Record a voice note"
                  hitSlop={6}
                >
                  {({ pressed }) => (
                    <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, transform: [{ scale: pressed ? 0.92 : 1 }] }}>
                      <Icon name="mic" size={20} color="#FFFFFF" />
                    </View>
                  )}
                </Pressable>
              )}
            </View>
            <ChatPanel
              mode={panel}
              height={keyboardHeight || 300 + insets.bottom}
              onRecent={IS_WEB ? undefined : (r) => {
                setPanel(null);
                void sendRecent(r);
              }}
              onSticker={(k) => void sendSticker(k)}
              onExpand={mediaLibrary ? () => photosOpen() && setGallery(true) : undefined}
              options={[
                { key: 'photos', icon: 'photo', label: 'Photos', onPress: () => photosOpen() && (mediaLibrary ? setGallery(true) : void pick('library')) },
                ...(IS_WEB ? [] : [{ key: 'camera', icon: 'cameraLine' as const, label: 'Camera', onPress: () => photosOpen() && void pick('camera') }]),
                { key: 'stickers', icon: 'smiley', label: 'Stickers', onPress: () => setPanel('stickers') },
              ]}
            />
          </Glass>
        ) : open && view.messagingConsented && view.needsVerification ? (
          <VerifyCard first={first} bottom={Math.max(insets.bottom, space.sm) + TAB_BAR} />
        ) : open && !view.messagingConsented ? (
          <ConsentCard busy={busy === 'agree'} onAgree={() => void agree()} bottom={Math.max(insets.bottom, space.sm) + TAB_BAR} />
        ) : (
          <View style={{ height: Math.max(insets.bottom, space.sm) + TAB_BAR }} />
        )}
      </KeyboardAvoidingView>

      {/* Header: back, their photo with a live dot, name and status, menu. In select mode, the count. */}
      <Glass style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top, borderRadius: 0 }}>
        {selected ? (
          <View style={{ height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, gap: space.md }}>
            <RoundButton icon="close" label="Done Selecting" onPress={() => setSelected(null)} />
            <Text variant="headline" weight="800" style={{ flex: 1 }}>
              {picks.length ? `${picks.length} selected` : 'Select messages'}
            </Text>
          </View>
        ) : (
          <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xs, gap: space.sm }}>
            <RoundButton icon="back" label="Back" onPress={() => router.back()} />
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
              style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.7 : 1 })}
            >
              <View>
                {group ? (
                  <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
                    <Icon name="people" size={19} color={c.secondaryLabel} weight="regular" />
                  </View>
                ) : (
                  <PersonPhoto path={photo} style={{ width: 38, height: 38, borderRadius: 19 }} />
                )}
                {live && theyOnline ? <View style={{ position: 'absolute', right: -1, bottom: -1, width: 14, height: 14, borderRadius: 7, backgroundColor: c.green, borderWidth: 2.5, borderColor: c.surface }} /> : null}
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text variant="headline" weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {view.name ?? 'Conversation'}
                  </Text>
                  {/* Streak (ADR 0057): days in a row you've both written; an hourglass if it ends tonight. */}
                  {view.streak ? (
                    <View accessible accessibilityLabel={`${view.streak} day streak${view.streakEnding ? ', ends tonight unless you both write today' : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      <Icon name="flame" size={13} color={c.tint} />
                      <Text variant="subheadline" weight="800" style={{ color: c.tint }}>
                        {view.streak}
                      </Text>
                      {view.streakEnding ? <Icon name="hourglass" size={11} color={c.secondaryLabel} /> : null}
                    </View>
                  ) : null}
                  {view.mutedUntil ? <Icon name="bellSlash" size={12} color={c.tertiaryLabel} /> : null}
                </View>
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
                      <Icon name={group ? 'people' : view.disappearSeconds ? 'timer' : 'lock'} size={10} color={c.tertiaryLabel} />
                      <Text variant="caption1" weight="600" color="tertiaryLabel" numberOfLines={1}>
                        {group ? (ci?.waiting ? 'Check-in · waiting for a yes' : `Check-in · ${['You', ...(ci?.people ?? [])].join(', ')}`) : view.disappearSeconds === -1 ? 'Messages disappear after viewing' : view.disappearSeconds ? 'Disappearing messages on' : 'Private chat'}
                      </Text>
                    </View>
                  )}
                </Animated.View>
              </View>
            </Pressable>
            <GlassButton icon="more" label="Chat Options" size={36} onPress={openMenu} />
          </View>
        )}
      </Glass>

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
      {mediaLibrary ? (
        <PhotoGallery
          visible={gallery}
          onClose={() => setGallery(false)}
          onPick={(r) => {
            setPanel(null);
            void sendRecent(r);
          }}
        />
      ) : null}
      {picked ? (
        <SendPreview
          item={picked}
          name={group ? 'everyone' : first}
          lockedViewOnce={view.kind === 'MATCH'}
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

/** The + turns gently into a × while its panel is open. */
function PlusIcon({ open }: { open: boolean }) {
  const c = useColors();
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.set(withTiming(open ? 1 : 0, { duration: 220, easing: Easing.out(Easing.cubic) }));
  }, [open, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 45}deg` }] }));
  return (
    <Animated.View style={style}>
      <Icon name="plus" size={26} color={c.label} weight="regular" />
    </Animated.View>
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
      style={({ pressed }) => ({ width: 36, height: 40, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}
    >
      <Icon name={icon} size={icon === 'back' ? 22 : 20} color={c.label} weight="semibold" />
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
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + s.get() * 0.65, transform: [{ scale: 0.82 + s.get() * 0.18 }] }));
  return (
    <Pressable onPress={onPress} disabled={!on} accessibilityRole="button" accessibilityLabel="Send" hitSlop={6}>
      <Animated.View style={[{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }, style]}>
        <Icon name="send" size={17} color="#FFFFFF" weight="bold" />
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
 * The one-time messaging consent (ADR 0010, 0052), docked where the composer goes so it never sits
 * under the tab bar. Flat: four short facts and one button.
 */
function ConsentCard({ busy, onAgree, bottom }: { busy: boolean; onAgree: () => void; bottom: number }) {
  const c = useColors();
  const facts: { icon: IconName; title: string; body: string }[] = [
    { icon: 'lock', title: 'Just the people in it', body: 'Nobody else can read it.' },
    { icon: 'viewOnce', title: 'Photos open once', body: 'Screenshots are blocked on them, and announced in the chat.' },
    { icon: 'shield', title: 'Encrypted when stored', body: 'Not end-to-end. Our safety team sees a chat only if someone reports it.' },
    { icon: 'clock', title: 'Gone after 90 days', body: 'Once the chat ends or you leave.' },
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
