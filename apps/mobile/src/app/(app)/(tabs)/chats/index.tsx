import { TourTarget } from '@/features/tour';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import type { CheckInRequest, ConversationSummary, IncomingInterest, LikesSummary } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { chatListTime } from '@/lib/format';
import { rememberLikes, rememberPeople } from '@/lib/people';
import { useRealtime } from '@/lib/realtime';
import { useLoad } from '@/lib/use-load';
import { rounded, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto, TabHeader } from '@/ui/kit';
import { Banner, haptic, Loading, Text, EmptyState } from '@/ui/primitives';
import { describe, kindIcon, Ticks } from '@/features/chat-ui';
import { confirm, showActionSheet } from '@/ui/action-sheet';
import { Segmented } from '@/features/circle-ui';
import { CheckInRequests } from '@/features/check-in';
import { LikesMoment } from '@/features/likes-ui';
import { PlusSheet } from '@/features/plus-sheet';
import { isPlusRequired, usePlus } from '@/lib/plus';

type Filter = 'all' | 'unread' | 'favourites' | 'friends';
type Folder = 'main' | 'archived' | 'ended';

/** Their photo: a match's through the introduction, a friend's where they share it. */
const photoOf = (cv: ConversationSummary) =>
  cv.state !== 'OPEN' || cv.kind === 'CHECK_IN' ? null : cv.kind === 'FRIEND' || cv.kind === 'CIRCLE' ? `/conversations/${cv.id}/photo` : `/introductions/${cv.introductionId}/photo`;

/**
 * Chats: people who like you and new matches as photo cards up top, then every conversation
 * with its last message, time, ticks and unread count.
 */
export default function Chats() {
  const c = useColors();
  const scroll = useRef<ScrollView>(null);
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
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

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

  if (!data && !error) return <Loading kind="chats" />;
  const all = data?.chats ?? [];
  const likes = data?.likes ?? [];
  // Archived chats and finished check-ins live in their own folders, out of the way.
  const endedCheckIn = (cv: ConversationSummary) => cv.kind === 'CHECK_IN' && cv.state !== 'OPEN';
  const archived = all.filter((cv) => cv.archived);
  const ended = all.filter((cv) => !cv.archived && endedCheckIn(cv));
  const chats = folder === 'archived' ? archived : folder === 'ended' ? ended : all.filter((cv) => !cv.archived && !endedCheckIn(cv));
  const fresh = chats.filter((cv) => cv.kind === 'MATCH' && cv.state === 'OPEN' && !cv.lastMessageAt);
  const hasFriends = chats.some((cv) => cv.kind === 'FRIEND');
  const hasFavourites = chats.some((cv) => cv.favourite);
  const term = q.trim().toLowerCase();
  const list = chats
    .filter((cv) => {
      if (term && !(cv.name ?? '').toLowerCase().includes(term)) return false;
      if (filter === 'unread') return cv.unread > 0;
      if (filter === 'favourites') return cv.favourite;
      if (filter === 'friends') return cv.kind === 'FRIEND';
      return true;
    })
    // Favourites first, as pinned chats.
    .sort((a, b) => Number(b.favourite) - Number(a.favourite));
  const unreadCount = chats.filter((cv) => cv.unread > 0).length;
  // Free members: how many people like them, met one by one in Discover (ADR 0065 §1).
  const likesCount = data?.summary.count ?? 0;
  const lockedLikes = !data?.summary.unlocked && likesCount > 0;
  const newCount = folder === 'main' ? likes.length + fresh.length : 0;
  const archivedUnread = archived.reduce((n, cv) => n + (cv.unread > 0 ? 1 : 0), 0);

  async function act(fn: () => Promise<unknown>) {
    try {
      await fn();
      haptic.success();
    } catch (e) {
      setError(errorMessage(e));
    }
    void reload();
  }
  const prefs = (ids: string[], body: { archived?: boolean; favourite?: boolean }) =>
    act(() => Promise.all(ids.map((cid) => api(`/conversations/${cid}/prefs`, { method: 'PATCH', body }))));
  const clear = (ids: string[]) =>
    confirm(
      ids.length > 1 ? `Delete ${ids.length} chats?` : 'Delete this chat?',
      'Their messages are removed for you. The others keep their copy.',
      'Delete',
      () =>
        void act(async () => {
          await api('/conversations/clear', { method: 'POST', body: { ids } });
          setSelected(null);
        }),
    );
  function rowMenu(cv: ConversationSummary) {
    showActionSheet(cv.name ?? 'Chat', undefined, [
      { label: cv.favourite ? 'Remove from Favourites' : 'Add to Favourites', onPress: () => void prefs([cv.id], { favourite: !cv.favourite }) },
      { label: cv.archived ? 'Unarchive' : 'Archive', onPress: () => void prefs([cv.id], { archived: !cv.archived }) },
      { label: 'Select Chats', onPress: () => setSelected(new Set([cv.id])) },
      { label: 'Delete Chat', destructive: true, onPress: () => clear([cv.id]) },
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

  return (
    <RefreshScroll ref={scroll} onRefresh={refresh} refreshing={refreshing}
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingBottom: 120 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <TourTarget id="chats.header" scroll={scroll}>
        {folder === 'main' ? (
          <TabHeader
            title="Chats"
            subtitle={unreadCount ? `${unreadCount} unread` : undefined}
            trailing={
              <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: 6 }}>
                <HeaderButton icon={selected ? 'close' : 'selectCircle'} label={selected ? 'Done' : 'Select chats'} onPress={() => setSelected(selected ? null : new Set())} />
                <HeaderButton icon="star" label="Starred Messages" onPress={() => router.push('/chats/starred')} />
              </View>
            }
          />
        ) : (
          <FolderHeader title={folder === 'archived' ? 'Archived' : 'Ended check-ins'} onBack={() => { setFolder('main'); setSelected(null); }} />
        )}
      </TourTarget>
      {error ? <Banner message={error} /> : null}

      <View style={{ marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 46, paddingHorizontal: space.lg, borderRadius: 23, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
        <Icon name="search" size={16} color={c.secondaryLabel} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search chats" placeholderTextColor={c.placeholder} autoCorrect={false} returnKeyType="search" style={[typeRamp.body, { flex: 1, color: c.label, paddingVertical: 0 }]} />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
            <Icon name="close" size={14} color={c.tertiaryLabel} />
          </Pressable>
        ) : null}
      </View>

      {selected ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg, marginTop: space.md, padding: space.sm, paddingLeft: space.lg, borderRadius: 22, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
          <Text variant="subheadline" weight="700" style={{ flex: 1 }}>
            {picks.length ? `${picks.length} selected` : 'Tap chats to select'}
          </Text>
          <BarButton icon={folder === 'archived' ? 'unarchive' : 'archive'} label={folder === 'archived' ? 'Unarchive' : 'Archive'} disabled={!picks.length} onPress={() => void prefs(picks, { archived: folder !== 'archived' }).then(() => setSelected(null))} />
          <BarButton icon="trash" label="Delete" tone={c.tint} disabled={!picks.length} onPress={() => clear(picks)} />
        </View>
      ) : null}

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

      <View style={{ marginTop: space.xl, marginBottom: space.md }}>
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { key: 'all', label: 'All' },
            { key: 'unread', label: 'Unread', badge: unreadCount || undefined },
            ...(hasFavourites ? [{ key: 'favourites' as const, label: 'Favourites' }] : []),
            ...(hasFriends ? [{ key: 'friends' as const, label: 'Friends' }] : []),
          ]}
        />
      </View>

      {folder === 'main' && !term && (archived.length || ended.length) ? (
        <View style={{ marginHorizontal: space.lg, marginBottom: space.sm, borderRadius: 20, overflow: 'hidden', backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
          {archived.length ? <FolderRow icon="archive" title="Archived" count={archived.length} unread={archivedUnread} onPress={() => setFolder('archived')} /> : null}
          {ended.length ? <FolderRow icon="clock" title="Ended check-ins" count={ended.length} divider={!!archived.length} onPress={() => setFolder('ended')} /> : null}
        </View>
      ) : null}

      {list.length ? (
        <View style={{ marginHorizontal: space.lg, gap: space.sm }}>
          {list.map((cv, i) => (
            <ChatRow
              key={cv.id}
              cv={cv}
              typing={!!typing[cv.id]}
              index={i}
              selecting={!!selected}
              selected={!!selected?.has(cv.id)}
              onToggle={() => toggle(cv.id)}
              onLongPress={() => rowMenu(cv)}
            />
          ))}
        </View>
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
    <Animated.View entering={reduce ? undefined : FadeInRight.delay(Math.min(index, 6) * 60).duration(400)}>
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

function ChatRow({
  cv,
  typing,
  index,
  selecting,
  selected,
  onToggle,
  onLongPress,
}: {
  cv: ConversationSummary;
  typing: boolean;
  index: number;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  onLongPress: () => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const open = cv.state === 'OPEN';
  const unread = cv.unread > 0;
  const fresh = cv.kind === 'MATCH' && open && !cv.lastMessageAt;
  const group = cv.kind === 'CHECK_IN';
  const last = cv.lastMessage;
  const lastText = last ? describe({ kind: last.kind, text: last.text, deleted: last.deleted, mine: last.mine }, last.senderName) : null;
  const preview = !open ? (cv.stateMessage ?? 'Ended') : group && cv.checkIn?.waiting ? 'Waiting for a yes' : last ? `${group && last.senderName && last.kind !== 'SCREENSHOT' && last.kind !== 'TIMER' ? `${last.senderName}: ` : ''}${lastText}` : 'Say hello 👋';
  const lastIcon = open && last && !last.deleted ? kindIcon(last.kind) : undefined;
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.delay(Math.min(index, 8) * 40).duration(360)}>
      <Pressable
        onPress={() => {
          haptic.tap();
          if (selecting) onToggle();
          else router.push(`/chats/${cv.id}`);
        }}
        onLongPress={selecting ? undefined : () => { haptic.impact(); onLongPress(); }}
        delayLongPress={300}
        accessibilityRole="button"
        accessibilityState={selecting ? { selected } : undefined}
        accessibilityLabel={`${cv.name ?? 'Conversation'}${cv.favourite ? ', favourite' : ''}${cv.streak ? `, ${cv.streak} day streak` : ''}${cv.mutedUntil ? ', muted' : ''}. ${typing ? 'typing' : preview}${unread ? `. ${cv.unread} unread` : ''}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          padding: 10,
          paddingRight: space.lg,
          borderRadius: 24,
          borderCurve: 'continuous',
          backgroundColor: selected ? c.tintedFill : pressed ? c.surfacePressed : c.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: selected ? c.tint : c.separator,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        })}
      >
        {selecting ? <Icon name={selected ? 'checkCircle' : 'selectCircle'} size={22} color={selected ? c.tint : c.tertiaryLabel} /> : null}
        <View style={{ opacity: open ? 1 : 0.45 }}>
          {group ? (
            <View style={{ width: 58, height: 58, borderRadius: 20, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
              <Icon name="people" size={24} color={c.secondaryLabel} weight="regular" />
            </View>
          ) : (
            <PersonPhoto path={photoOf(cv)} style={{ width: 58, height: 58, borderRadius: 20, borderCurve: 'continuous' }} />
          )}
          {unread || fresh ? (
            <View style={{ position: 'absolute', right: -3, top: -3, width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: c.surface, backgroundColor: fresh && !unread ? c.green : c.tint }} />
          ) : null}
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="headline" weight={unread ? '800' : '700'} numberOfLines={1} style={{ flexShrink: 1, fontFamily: rounded }}>
              {cv.name ?? 'Conversation unavailable'}
            </Text>
            {cv.favourite ? <Icon name="star" size={11} color={c.tint} /> : null}
            {/* Streak (ADR 0057), with an hourglass when it ends tonight. */}
            {cv.streak && open ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                <Icon name="flame" size={11} color={c.tint} />
                <Text variant="caption1" weight="800" style={{ color: c.tint }}>
                  {cv.streak}
                </Text>
                {cv.streakEnding ? <Icon name="hourglass" size={10} color={c.secondaryLabel} /> : null}
              </View>
            ) : null}
            {cv.mutedUntil ? <Icon name="bellSlash" size={11} color={c.tertiaryLabel} /> : null}
            {cv.disappearSeconds && open ? <Icon name="timer" size={11} color={c.tertiaryLabel} /> : null}
            <View style={{ flex: 1 }} />
            {(cv.kind === 'FRIEND' || cv.kind === 'CIRCLE' || group) && open ? (
              <View style={{ paddingHorizontal: 7, height: 18, borderRadius: 9, justifyContent: 'center', backgroundColor: c.fill }}>
                <Text variant="caption2" weight="700" color="secondaryLabel">
                  {group ? 'Check-in' : cv.kind === 'CIRCLE' ? 'Circle' : 'Friend'}
                </Text>
              </View>
            ) : null}
            {cv.lastMessageAt ? (
              <Text variant="caption1" weight={unread ? '800' : '500'} color={unread ? 'tint' : 'tertiaryLabel'}>
                {chatListTime(cv.lastMessageAt)}
              </Text>
            ) : fresh ? (
              <View style={{ height: 20, paddingHorizontal: 8, borderRadius: 10, justifyContent: 'center', backgroundColor: `${c.green}22` }}>
                <Text variant="caption2" weight="800" style={{ color: c.green }}>
                  NEW
                </Text>
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            {typing ? (
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ flexDirection: 'row', gap: 3 }}>
                  {[0, 1, 2].map((d) => (
                    <View key={d} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c.tint, opacity: 0.4 + d * 0.3 }} />
                  ))}
                </View>
                <Text variant="subheadline" weight="700" color="tint">
                  typing
                </Text>
              </View>
            ) : (
              <>
                {open && !group && last?.mine && !last.deleted && last.kind !== 'SCREENSHOT' && last.kind !== 'TIMER' ? <Ticks read={last.read} size={12} color={last.read ? c.tint : undefined} /> : null}
                {lastIcon ? <Icon name={lastIcon} size={13} color={c.secondaryLabel} /> : last?.kind === 'SCREENSHOT' && open ? <Icon name="screenshot" size={13} color={c.tint} /> : null}
                <Text variant="subheadline" color={unread ? 'label' : 'secondaryLabel'} weight={unread ? '600' : '400'} numberOfLines={1} style={{ flex: 1, fontStyle: !open || last?.deleted ? 'italic' : 'normal' }}>
                  {preview}
                </Text>
              </>
            )}
            {unread ? (
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
                <Text variant="caption2" weight="800" style={{ color: '#FFFFFF' }}>
                  {cv.unread}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function HeaderButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={17} color={c.label} />
    </Pressable>
  );
}

function FolderHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.sm }}>
      <HeaderButton icon="back" label="Back to Chats" onPress={onBack} />
      <Text variant="largeTitle" weight="800" style={{ marginHorizontal: space.sm }}>
        {title}
      </Text>
    </View>
  );
}

/** "Archived" and "Ended check-ins": a quiet row that opens the folder. */
function FolderRow({ icon, title, count, unread = 0, divider, onPress }: { icon: IconName; title: string; count: number; unread?: number; divider?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${count}${unread ? `, ${unread} unread` : ''}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, height: 50, paddingHorizontal: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent', borderTopWidth: divider ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator })}
    >
      <Icon name={icon} size={18} color={c.secondaryLabel} />
      <Text variant="body" weight="600" style={{ flex: 1 }}>
        {title}
      </Text>
      <Text variant="subheadline" weight={unread ? '700' : '500'} color={unread ? 'tint' : 'tertiaryLabel'}>
        {unread || count}
      </Text>
      <Icon name="chevron" size={12} color={c.tertiaryLabel} />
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
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.fill, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={15} color={tone ?? c.label} />
      <Text variant="subheadline" weight="600" style={{ color: tone ?? c.label }}>
        {label}
      </Text>
    </Pressable>
  );
}
