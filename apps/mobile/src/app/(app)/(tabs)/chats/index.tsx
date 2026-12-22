import { TourTarget } from '@/features/tour';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { FadeInRight, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { MUTE_OPTIONS, type CheckInRequest, type ConversationSummary, type IncomingInterest, type LikesSummary, type MuteOption } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { chatListTime } from '@/lib/format';
import { rememberLikes, rememberPeople } from '@/lib/people';
import { useRealtime } from '@/lib/realtime';
import { useLoad } from '@/lib/use-load';
import { space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { GlassButton, PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Loading, Text, EmptyState } from '@/ui/primitives';
import { describe, kindIcon, Ticks } from '@/features/chat-ui';
import { confirm, showActionSheet } from '@/ui/action-sheet';
import { CheckInRequests } from '@/features/check-in';
import { LikesMoment } from '@/features/likes-ui';
import { PlusSheet } from '@/features/plus-sheet';
import { isPlusRequired, usePlus } from '@/lib/plus';
import { closeGap, foldAway, stagger } from '@/ui/motion';

type Filter = 'all' | 'unread' | 'favourites' | 'friends';
type Folder = 'main' | 'archived' | 'ended';
type Prefs = { archived?: boolean; favourite?: boolean; read?: boolean; mute?: MuteOption };

/** Their photo: a match's through the introduction, a friend's where they share it. */
const photoOf = (cv: ConversationSummary) =>
  cv.state !== 'OPEN' || cv.kind === 'CHECK_IN' ? null : cv.kind === 'FRIEND' || cv.kind === 'CIRCLE' ? `/conversations/${cv.id}/photo` : `/introductions/${cv.introductionId}/photo`;

/** The bar along the top: "…", the small title once the big one has scrolled away, and +. */
const BAR_H = 52;
/** Each swipe action's width (as WhatsApp). */
const ACTION_W = 76;
const AVATAR = 54;
const GREY = '#8E8E93';

const isUnread = (cv: ConversationSummary) => cv.unread > 0 || cv.markedUnread;

/**
 * Chats, as WhatsApp's list: a big title and search that scroll away under a small bar ("…", the
 * title, +), filter chips, Archived, then every chat. Swipe right for Unread and Pin, left for More
 * and Archive. People who like you and new matches stay as photo cards above the chips.
 */
export default function Chats() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  const scrollY = useSharedValue(0);
  const { data, error, setError, refreshing, refresh, reload } = useLoad(async () => {
    const [chats, summary, checkIns] = await Promise.all([
      api<ConversationSummary[]>('/conversations'),
      api<LikesSummary>('/interests/summary'),
      api<CheckInRequest[]>('/conversations/check-ins'),
    ]);
    // The list of who likes you is Plus (ADR 0065); free members get the count.
    const likes = summary.unlocked
      ? await api<IncomingInterest[]>('/interests').catch((e: unknown) => {
          if (isPlusRequired(e)) return [];
          throw e;
        })
      : [];
    rememberPeople(likes.map((l) => l.person));
    rememberLikes(likes);
    return { chats, likes, summary, checkIns };
  });
  const plus = usePlus();
  const [likesSheet, setLikesSheet] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [folder, setFolder] = useState<Folder>('main');
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [typing, setTyping] = useState<Record<string, boolean>>({});
  const reduce = useReducedMotion();
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  /** Only one row open at a time: opening another closes this one. */
  const openRowRef = useRef<SwipeableMethods | null>(null);

  const { socket } = useRealtime();
  useEffect(() => {
    if (!socket) return;
    const update = () => void reload();
    const onTyping = (e: { conversationId: string; typing: boolean }) => {
      clearTimeout(timers.current[e.conversationId]);
      setTyping((t) => ({ ...t, [e.conversationId]: e.typing }));
      if (e.typing) timers.current[e.conversationId] = setTimeout(() => setTyping((t) => ({ ...t, [e.conversationId]: false })), 6000);
    };
    socket.on('message:new', update);
    socket.on('messages:changed', update);
    socket.on('conversation:changed', update);
    socket.on('conversation:read', update);
    socket.on('typing', onTyping);
    return () => {
      socket.off('message:new', update);
      socket.off('messages:changed', update);
      socket.off('conversation:changed', update);
      socket.off('conversation:read', update);
      socket.off('typing', onTyping);
    };
  }, [socket, reload]);

  // The small title in the bar shows once the big one has scrolled under it.
  const smallTitle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.get(), [28, 48], [0, 1], 'clamp') }));
  const barFill = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.get(), [0, 40], [0, 1], 'clamp') }));

  if (!data && !error) return <Loading kind="chats" />;
  const all = data?.chats ?? [];
  const likes = data?.likes ?? [];
  // Archived chats and finished check-ins live in their own folders, out of the way.
  const endedCheckIn = (cv: ConversationSummary) => cv.kind === 'CHECK_IN' && cv.state !== 'OPEN';
  const archived = all.filter((cv) => cv.archived);
  const ended = all.filter((cv) => !cv.archived && endedCheckIn(cv));
  const chats = folder === 'archived' ? archived : folder === 'ended' ? ended : all.filter((cv) => !cv.archived && !endedCheckIn(cv));
  const fresh = chats.filter((cv) => cv.kind === 'MATCH' && cv.state === 'OPEN' && !cv.lastMessageAt);
  const friendCount = chats.filter((cv) => cv.kind === 'FRIEND').length;
  const term = q.trim().toLowerCase();
  const list = chats
    .filter((cv) => {
      if (gone.has(cv.id)) return false;
      if (term && !(cv.name ?? '').toLowerCase().includes(term)) return false;
      if (filter === 'unread') return isUnread(cv);
      if (filter === 'favourites') return cv.favourite;
      if (filter === 'friends') return cv.kind === 'FRIEND';
      return true;
    })
    // Pinned (favourite) chats first.
    .sort((a, b) => Number(b.favourite) - Number(a.favourite));
  const unreadCount = chats.filter(isUnread).length;
  // Free members: how many people like them, met one by one in Discover (ADR 0065 §1).
  const likesCount = data?.summary.count ?? 0;
  const lockedLikes = !data?.summary.unlocked && likesCount > 0;
  const newCount = folder === 'main' ? likes.length + fresh.length : 0;
  const archivedUnread = archived.filter(isUnread).length;
  const title = folder === 'archived' ? 'Archived' : folder === 'ended' ? 'Ended check-ins' : 'Chats';

  // Rows archived or deleted fold away at once; the server catches up (Doherty threshold).
  async function act(fn: () => Promise<unknown>, hide: string[] = []) {
    if (hide.length) setGone((g) => new Set([...g, ...hide]));
    try {
      await fn();
      haptic.success();
    } catch (e) {
      setError(errorMessage(e));
    }
    await reload();
    if (hide.length) setGone((g) => new Set([...g].filter((id) => !hide.includes(id))));
  }
  const prefs = (ids: string[], body: Prefs) => act(() => Promise.all(ids.map((cid) => api(`/conversations/${cid}/prefs`, { method: 'PATCH', body }))), body.archived !== undefined ? ids : []);
  const clear = (ids: string[]) =>
    confirm(
      ids.length > 1 ? `Delete ${ids.length} chats?` : 'Delete this chat?',
      'Their messages are removed for you. The others keep their copy.',
      'Delete',
      () =>
        void act(async () => {
          await api('/conversations/clear', { method: 'POST', body: { ids } });
          setSelected(null);
        }, ids),
    );
  function mute(cv: ConversationSummary) {
    if (cv.mutedUntil) return void prefs([cv.id], { mute: 'OFF' });
    showActionSheet(
      'Mute notifications',
      "They won't know you muted them.",
      (Object.keys(MUTE_OPTIONS) as (keyof typeof MUTE_OPTIONS)[]).map((k) => ({ label: MUTE_OPTIONS[k], icon: 'bellSlash' as const, onPress: () => void prefs([cv.id], { mute: k }) })),
    );
  }
  /** Swipe left › More, and a long press. */
  function rowMenu(cv: ConversationSummary) {
    const u = isUnread(cv);
    showActionSheet(cv.name ?? 'Chat', undefined, [
      { label: u ? 'Mark as Read' : 'Mark as Unread', icon: u ? 'markRead' : 'markUnread', onPress: () => void prefs([cv.id], { read: u }) },
      { label: cv.favourite ? 'Unpin' : 'Pin', icon: cv.favourite ? 'pinSlash' : 'pin', onPress: () => void prefs([cv.id], { favourite: !cv.favourite }) },
      { label: cv.mutedUntil ? 'Unmute' : 'Mute', icon: 'bellSlash', onPress: () => mute(cv) },
      { label: cv.archived ? 'Unarchive' : 'Archive', icon: cv.archived ? 'unarchive' : 'archive', onPress: () => void prefs([cv.id], { archived: !cv.archived }) },
      { label: 'Select', icon: 'checkCircle', onPress: () => setSelected(new Set([cv.id])) },
      { label: 'Delete Chat', destructive: true, onPress: () => clear([cv.id]) },
    ]);
  }
  /** "…" at the top left, as WhatsApp. */
  function moreMenu() {
    showActionSheet('Chats', undefined, [
      { label: 'Select Chats', icon: 'checkCircle', onPress: () => setSelected(new Set()) },
      ...(unreadCount ? [{ label: 'Read All', icon: 'markRead' as const, onPress: () => void act(() => api('/conversations/read-all', { method: 'POST' })) }] : []),
      { label: 'Starred', icon: 'star', onPress: () => router.push('/chats/starred') },
    ]);
  }
  const toggle = (cid: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(cid)) next.delete(cid);
      else next.add(cid);
      return next.size ? next : null;
    });
  const picks = [...(selected ?? [])];
  const back = () => {
    setFolder('main');
    setSelected(null);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <RefreshScroll
        ref={scroll}
        onRefresh={refresh}
        refreshing={refreshing}
        scrollY={scrollY}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: insets.top + BAR_H, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <TourTarget id="chats.header" scroll={scroll}>
          <Text variant="largeTitle" weight="800" style={{ marginHorizontal: space.lg, marginBottom: space.sm }}>
            {title}
          </Text>
        </TourTarget>

        <View style={{ marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 10, borderRadius: 12, borderCurve: 'continuous', backgroundColor: c.fill }}>
          <Icon name="search" size={16} color={c.secondaryLabel} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={c.placeholder} autoCorrect={false} returnKeyType="search" style={[typeRamp.body, { flex: 1, color: c.label, paddingVertical: 0 }]} />
          {q ? (
            <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
              <Icon name="close" size={14} color={c.tertiaryLabel} />
            </Pressable>
          ) : null}
        </View>
        {error ? <Banner message={error} /> : null}

        {folder === 'main' && data?.checkIns.length && !term ? (
          <CheckInRequests
            requests={data.checkIns}
            onAnswer={async (r, yes) => {
              try {
                if (yes) {
                  const { conversationId } = await api<{ conversationId: string }>(`/conversations/check-ins/${r.id}/accept`, { method: 'POST' });
                  router.push(`/chats/${conversationId}`);
                } else {
                  await api(`/conversations/check-ins/${r.id}/decline`, { method: 'POST' });
                }
              } catch (e) {
                setError(errorMessage(e));
              }
              void reload();
            }}
          />
        ) : null}

        {folder === 'main' && lockedLikes && !term ? (
          <LikesMoment count={likesCount} offer={!!plus?.paywall && !plus.plus} onSeeAll={() => setLikesSheet(true)} onDiscover={() => router.navigate('/discover')} />
        ) : null}

        {newCount && !term ? (
          <>
            <Heading title="New for you" count={newCount} onSeeAll={likes.length ? () => router.push('/chats/likes') : undefined} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={112 + space.md} decelerationRate="fast" contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
              {likes.map((l, i) => (
                <NewCard
                  key={l.id}
                  index={i}
                  name={l.person.firstName}
                  kind="like"
                  onPress={() => router.push({ pathname: '/person/[id]', params: { id: l.person.userId, from: 'likes', interestId: l.id } })}
                >
                  <PersonPhoto userId={l.person.userId} style={StyleSheet.absoluteFill} />
                </NewCard>
              ))}
              {fresh.map((cv, i) => (
                <NewCard key={cv.id} index={likes.length + i} name={cv.name ?? 'Match'} kind="match" onPress={() => router.push(`/chats/${cv.id}`)}>
                  <PersonPhoto path={photoOf(cv)} style={StyleSheet.absoluteFill} />
                </NewCard>
              ))}
            </ScrollView>
          </>
        ) : null}

        {folder === 'main' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" contentContainerStyle={{ gap: 8, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }}>
            <Chip label="All" on={filter === 'all'} onPress={() => setFilter('all')} />
            <Chip label="Unread" count={unreadCount} on={filter === 'unread'} onPress={() => setFilter('unread')} />
            <Chip label="Favourites" on={filter === 'favourites'} onPress={() => setFilter('favourites')} />
            {friendCount ? <Chip label="Friends" count={friendCount} on={filter === 'friends'} onPress={() => setFilter('friends')} /> : null}
          </ScrollView>
        ) : (
          <View style={{ height: space.sm }} />
        )}

        {selected ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg, marginVertical: space.sm, padding: space.sm, paddingLeft: space.lg, borderRadius: 22, backgroundColor: c.fill }}>
            <Text variant="subheadline" weight="700" style={{ flex: 1 }}>
              {picks.length ? `${picks.length} selected` : 'Tap chats to select'}
            </Text>
            {picks.length ? <BarButton icon="markRead" label="Read" onPress={() => void prefs(picks, { read: true }).then(() => setSelected(null))} /> : null}
            <BarButton icon={folder === 'archived' ? 'unarchive' : 'archive'} label={folder === 'archived' ? 'Unarchive' : 'Archive'} disabled={!picks.length} onPress={() => void prefs(picks, { archived: folder !== 'archived' }).then(() => setSelected(null))} />
            <BarButton icon="trash" label="Delete" tone={c.red} disabled={!picks.length} onPress={() => clear(picks)} />
          </View>
        ) : null}

        {folder === 'main' && !term && filter === 'all' && (archived.length || ended.length) ? (
          <View>
            {archived.length ? <FolderRow icon="archive" title="Archived" count={archived.length} unread={archivedUnread} onPress={() => setFolder('archived')} /> : null}
            {ended.length ? <FolderRow icon="clock" title="Ended check-ins" count={ended.length} onPress={() => setFolder('ended')} /> : null}
          </View>
        ) : null}

        {list.length ? (
          list.map((cv, i) => (
            <Animated.View key={cv.id} exiting={reduce ? undefined : foldAway} layout={reduce ? undefined : closeGap} style={{ overflow: 'hidden' }}>
            <SwipeRow
              cv={cv}
              enabled={!selected}
              openRowRef={openRowRef}
              onRead={() => void prefs([cv.id], { read: isUnread(cv) })}
              onPin={() => void prefs([cv.id], { favourite: !cv.favourite })}
              onArchive={() => void prefs([cv.id], { archived: !cv.archived })}
              onMore={() => rowMenu(cv)}
            >
              <ChatRow
                cv={cv}
                typing={!!typing[cv.id]}
                last={i === list.length - 1}
                selecting={!!selected}
                selected={!!selected?.has(cv.id)}
                onToggle={() => toggle(cv.id)}
                onLongPress={() => rowMenu(cv)}
              />
            </SwipeRow>
            </Animated.View>
          ))
        ) : filter === 'favourites' && chats.length ? (
          <EmptyState icon="pin" title="Pin your favourite chats" message="Swipe right on a chat and tap Pin to keep it here and at the top." />
        ) : (
          <EmptyState
            icon="bubble"
            title={chats.length ? 'Try another filter' : folder === 'main' ? 'Your chats will live here' : 'All clear'}
            message={chats.length ? 'Your other chats are a tap away.' : folder === 'archived' ? 'Archived chats show up here.' : folder === 'ended' ? 'Check-ins that have ended show up here.' : 'Your matches and friends you message show up here.'}
          />
        )}

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: space.xl, marginHorizontal: space.xl }}>
          <Icon name="lock" size={11} color={c.tertiaryLabel} />
          <Text variant="caption1" color="tertiaryLabel" align="center">
            Only the people in a chat can read it. Nobody else can.
          </Text>
        </View>
        <PlusSheet feature="LIKES" visible={likesSheet} onClose={() => setLikesSheet(false)} />
      </RefreshScroll>

      {/* The bar: "…" (back in a folder, Done while selecting), the small title once scrolled, and +. */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top, height: insets.top + BAR_H }}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.background, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.separator }, barFill]} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, gap: space.sm }}>
          {selected ? (
            <Pressable onPress={() => setSelected(null)} hitSlop={8} accessibilityRole="button" style={{ height: 36, minWidth: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', backgroundColor: c.fill }}>
              <Text variant="body" weight="600">
                Done
              </Text>
            </Pressable>
          ) : folder === 'main' ? (
            <GlassButton icon="more" label="More" size={36} onPress={moreMenu} />
          ) : (
            <GlassButton icon="back" label="Back to Chats" size={36} onPress={back} />
          )}
          <Animated.View pointerEvents="none" style={[{ flex: 1, alignItems: 'center' }, smallTitle]}>
            <Text variant="headline" weight="700" numberOfLines={1}>
              {title}
            </Text>
          </Animated.View>
          {folder === 'main' && !selected ? (
            <Pressable
              onPress={() => {
                haptic.tap();
                router.push('/chats/new');
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="New chat"
              style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, transform: [{ scale: pressed ? 0.92 : 1 }] })}
            >
              <Icon name="plus" size={18} color="#FFFFFF" weight="semibold" />
            </Pressable>
          ) : (
            <View style={{ width: 36 }} />
          )}
        </View>
      </View>
    </View>
  );
}

/** A filter chip: outlined, and tinted with a coral label when chosen (as WhatsApp's). */
function Chip({ label, count, on, onPress }: { label: string; count?: number; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={count ? `${label}, ${count}` : label}
      style={({ pressed }) => ({
        height: 32,
        paddingHorizontal: 14,
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: on ? c.tintedFill : 'transparent',
        borderWidth: 1,
        borderColor: on ? 'transparent' : c.separator,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text variant="subheadline" weight={on ? '700' : '500'} style={{ color: on ? c.tint : c.secondaryLabel }}>
        {label}
      </Text>
      {count ? (
        <Text variant="subheadline" weight={on ? '700' : '500'} style={{ color: on ? c.tint : c.tertiaryLabel }}>
          {count > 99 ? '99+' : count}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** One swipe action: a full-height block with a white icon and label that grows in as the row opens. */
function SwipeAction({ icon, label, color, progress, onPress }: { icon: IconName; label: string; color: string; progress: SharedValue<number>; onPress: () => void }) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(progress.get(), [0.2, 0.7], [0, 1], 'clamp'), transform: [{ scale: interpolate(progress.get(), [0, 1], [0.6, 1], 'clamp') }] }));
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ width: ACTION_W, alignItems: 'center', justifyContent: 'center', backgroundColor: color, opacity: pressed ? 0.85 : 1 })}>
      <Animated.View style={[{ alignItems: 'center', gap: 4 }, style]}>
        <Icon name={icon} size={22} color="#FFFFFF" />
        <Text variant="caption1" weight="600" style={{ color: '#FFFFFF' }}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** A chat row you can swipe: right for Unread and Pin, left for More and Archive (as WhatsApp). */
function SwipeRow({
  cv,
  enabled,
  openRowRef,
  onRead,
  onPin,
  onArchive,
  onMore,
  children,
}: {
  cv: ConversationSummary;
  enabled: boolean;
  openRowRef: RefObject<SwipeableMethods | null>;
  onRead: () => void;
  onPin: () => void;
  onArchive: () => void;
  onMore: () => void;
  children: ReactNode;
}) {
  const c = useColors();
  const ref = useRef<SwipeableMethods>(null);
  const unread = isUnread(cv);
  const run = (fn: () => void) => () => {
    haptic.tap();
    ref.current?.close();
    fn();
  };
  return (
    <ReanimatedSwipeable
      ref={ref}
      enabled={enabled}
      friction={1.5}
      leftThreshold={ACTION_W * 0.5}
      rightThreshold={ACTION_W * 0.5}
      overshootLeft={false}
      overshootRight={false}
      onSwipeableWillOpen={() => {
        if (openRowRef.current && openRowRef.current !== ref.current) openRowRef.current.close();
        openRowRef.current = ref.current;
        haptic.tap();
      }}
      renderLeftActions={(progress) => (
        <View style={{ flexDirection: 'row' }}>
          <SwipeAction icon={unread ? 'markRead' : 'markUnread'} label={unread ? 'Read' : 'Unread'} color={c.tint} progress={progress} onPress={run(onRead)} />
          <SwipeAction icon={cv.favourite ? 'pinSlash' : 'pin'} label={cv.favourite ? 'Unpin' : 'Pin'} color={GREY} progress={progress} onPress={run(onPin)} />
        </View>
      )}
      renderRightActions={(progress) => (
        <View style={{ flexDirection: 'row' }}>
          <SwipeAction icon="more" label="More" color={GREY} progress={progress} onPress={run(onMore)} />
          <SwipeAction icon={cv.archived ? 'unarchive' : 'archive'} label={cv.archived ? 'Unarchive' : 'Archive'} color={c.tint} progress={progress} onPress={run(onArchive)} />
        </View>
      )}
    >
      {children}
    </ReanimatedSwipeable>
  );
}

function Heading({ title, count, onSeeAll }: { title: string; count: number; onSeeAll?: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.xl, marginTop: space.xl, marginBottom: space.md }}>
      <Text variant="title3" weight="800">
        {title}
      </Text>
      <View style={{ minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
        <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
          {count}
        </Text>
      </View>
      {onSeeAll ? (
        <Pressable
          onPress={() => {
            haptic.tap();
            onSeeAll();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="See everyone who likes you"
          style={({ pressed }) => ({ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4, opacity: pressed ? 0.6 : 1 })}
        >
          <Text variant="subheadline" weight="700" color="tint">
            Likes you
          </Text>
          <Icon name="chevron" size={12} color={c.tint} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Someone who likes you, or a fresh match: a tall photo card with their name on it. */
function NewCard({ name, kind, index, onPress, children }: { name: string; kind: 'like' | 'match'; index: number; onPress: () => void; children: ReactNode }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const like = kind === 'like';
  return (
    <Animated.View entering={reduce ? undefined : FadeInRight.delay(stagger(index)).duration(400)}>
      <Pressable
        onPress={() => {
          haptic.tap();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={like ? `${name} is interested in you` : `New match: ${name}. Say hello`}
        style={({ pressed }) => ({ width: 112, height: 150, borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fill, transform: [{ scale: pressed ? 0.96 : 1 }] })}
      >
        {children}
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.75)']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingHorizontal: 8, borderRadius: 12, overflow: 'hidden' }}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: c.tint }]} />
          <Icon name={like ? 'heart' : 'sparkles'} size={10} color="#FFFFFF" />
          <Text variant="caption2" weight="800" style={{ color: '#FFFFFF' }}>
            {like ? 'Interested in you' : 'New'}
          </Text>
        </View>
        <Text variant="headline" weight="800" numberOfLines={1} style={{ position: 'absolute', left: 10, right: 10, bottom: 10, color: '#FFFFFF' }}>
          {name}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

/** One chat, as a WhatsApp row: round photo, name and time, two lines of the last message, badges. */
function ChatRow({
  cv,
  typing,
  last: lastRow,
  selecting,
  selected,
  onToggle,
  onLongPress,
}: {
  cv: ConversationSummary;
  typing: boolean;
  last: boolean;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  onLongPress: () => void;
}) {
  const c = useColors();
  const open = cv.state === 'OPEN';
  const unread = isUnread(cv);
  const fresh = cv.kind === 'MATCH' && open && !cv.lastMessageAt;
  const group = cv.kind === 'CHECK_IN';
  const last = cv.lastMessage;
  const lastText = last ? describe({ kind: last.kind, text: last.text, deleted: last.deleted, mine: last.mine }, last.senderName) : null;
  const preview = !open ? (cv.stateMessage ?? 'Ended') : group && cv.checkIn?.waiting ? 'Waiting for a yes' : last ? `${group && last.senderName && last.kind !== 'TIMER' ? `${last.senderName}: ` : ''}${lastText}` : 'Say hello 👋';
  const lastIcon = open && last && !last.deleted ? kindIcon(last.kind) : undefined;
  const kindLabel = group ? 'Check-in' : cv.kind === 'CIRCLE' ? 'Circle' : cv.kind === 'FRIEND' ? 'Friend' : 'Match';
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        if (selecting) onToggle();
        else router.push(`/chats/${cv.id}`);
      }}
      onLongPress={
        selecting
          ? undefined
          : () => {
              haptic.impact();
              onLongPress();
            }
      }
      delayLongPress={300}
      accessibilityRole="button"
      accessibilityState={selecting ? { selected } : undefined}
      accessibilityLabel={`${cv.name ?? 'Conversation'}, ${kindLabel}${cv.favourite ? ', pinned' : ''}${cv.mutedUntil ? ', muted' : ''}. ${typing ? 'typing' : preview}${cv.unread ? `. ${cv.unread} unread` : unread ? '. Marked unread' : ''}`}
      accessibilityHint="Swipe right for unread and pin, left for more and archive"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, backgroundColor: selected ? c.tintedFill : pressed ? c.surfacePressed : c.background })}
    >
      {selecting ? <Icon name={selected ? 'checkCircle' : 'selectCircle'} size={22} color={selected ? c.tint : c.tertiaryLabel} /> : null}
      <View style={{ opacity: open ? 1 : 0.45 }}>
        {group ? (
          <View style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fillStrong }}>
            <Icon name="people" size={24} color={c.secondaryLabel} weight="regular" />
          </View>
        ) : (
          <PersonPhoto path={photoOf(cv)} style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2 }} />
        )}
      </View>
      <View style={{ flex: 1, minHeight: 76, justifyContent: 'center', gap: 2, paddingVertical: 10, paddingRight: space.lg, borderBottomWidth: lastRow ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.separator }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text variant="headline" weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>
            {cv.name ?? 'Conversation unavailable'}
          </Text>
          {cv.disappearSeconds && open ? <Icon name="timer" size={12} color={c.tertiaryLabel} /> : null}
          <View style={{ flex: 1 }} />
          {cv.lastMessageAt ? (
            <Text variant="caption1" weight={unread ? '600' : '400'} color={unread ? 'tint' : 'secondaryLabel'}>
              {chatListTime(cv.lastMessageAt)}
            </Text>
          ) : fresh ? (
            <Text variant="caption1" weight="700" color="tint">
              New
            </Text>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          {typing ? (
            <Text variant="subheadline" weight="600" color="tint" style={{ flex: 1 }}>
              typing…
            </Text>
          ) : (
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 4 }}>
              {open && !group && last?.mine && !last.deleted && last.kind !== 'TIMER' ? (
                <View style={{ paddingTop: 3 }}>
                  <Ticks read={last.read} size={13} color={last.read ? c.tint : undefined} />
                </View>
              ) : null}
              {lastIcon ? (
                <View style={{ paddingTop: 2 }}>
                  <Icon name={lastIcon} size={14} color={c.secondaryLabel} />
                </View>
              ) : null}
              <Text variant="subheadline" color="secondaryLabel" numberOfLines={2} style={{ flex: 1, fontStyle: !open || last?.deleted ? 'italic' : 'normal' }}>
                {preview}
              </Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 }}>
            {cv.mutedUntil ? <Icon name="bellSlash" size={14} color={c.tertiaryLabel} /> : null}
            {cv.favourite ? <Icon name="pin" size={14} color={c.tertiaryLabel} /> : null}
            {cv.unread ? (
              <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: cv.mutedUntil ? c.tertiaryLabel : c.tint }}>
                <Text variant="caption2" weight="700" style={{ color: '#FFFFFF' }}>
                  {cv.unread > 99 ? '99+' : cv.unread}
                </Text>
              </View>
            ) : unread ? (
              <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: c.tint }} />
            ) : null}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/** "Archived" and "Ended check-ins": a quiet row at the top of the list (as WhatsApp). */
function FolderRow({ icon, title, count, unread = 0, onPress }: { icon: IconName; title: string; count: number; unread?: number; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${count}${unread ? `, ${unread} unread` : ''}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, height: 48, paddingHorizontal: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
    >
      <View style={{ width: AVATAR, alignItems: 'center' }}>
        <Icon name={icon} size={20} color={c.secondaryLabel} />
      </View>
      <Text variant="body" weight="600" style={{ flex: 1 }}>
        {title}
      </Text>
      <Text variant="subheadline" weight={unread ? '700' : '400'} color={unread ? 'tint' : 'secondaryLabel'}>
        {unread || count}
      </Text>
    </Pressable>
  );
}

function BarButton({ icon, label, tone, disabled, onPress }: { icon: IconName; label: string; tone?: string; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: c.background, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={15} color={tone ?? c.label} />
      <Text variant="subheadline" weight="600" style={{ color: tone ?? c.label }}>
        {label}
      </Text>
    </Pressable>
  );
}
