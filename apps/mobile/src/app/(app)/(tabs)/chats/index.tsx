import { TourTarget } from '@/features/tour';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import type { CheckInRequest, ConversationSummary, IncomingInterest } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { chatListTime } from '@/lib/format';
import { rememberPeople } from '@/lib/people';
import { useRealtime } from '@/lib/realtime';
import { useLoad } from '@/lib/use-load';
import { rounded, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto, TabHeader } from '@/ui/kit';
import { Banner, haptic, Loading, Text, EmptyState } from '@/ui/primitives';
import { MINE_GRADIENT, Ticks } from '@/features/chat-ui';
import { Segmented } from '@/features/circle-ui';
import { CheckInRequests } from '@/features/check-in';

type Filter = 'all' | 'unread' | 'new' | 'friends';

/** Their photo: a match's through the introduction, a friend's where they share it. */
const photoOf = (cv: ConversationSummary) =>
  cv.state !== 'OPEN' || cv.kind === 'CHECK_IN' ? null : cv.kind === 'FRIEND' ? `/conversations/${cv.id}/photo` : `/introductions/${cv.introductionId}/photo`;

/**
 * Chats: people who like you and new matches as photo cards up top, then every conversation
 * with its last message, time, ticks and unread count.
 */
export default function Chats() {
  const c = useColors();
  const { data, error, setError, refreshing, refresh, reload } = useLoad(async () => {
    const [chats, likes, checkIns] = await Promise.all([
      api<ConversationSummary[]>('/conversations'),
      api<IncomingInterest[]>('/interests'),
      api<CheckInRequest[]>('/conversations/check-ins'),
    ]);
    rememberPeople(likes.map((l) => l.person));
    return { chats, likes, checkIns };
  });
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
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
    socket.on('conversation:changed', update);
    socket.on('conversation:read', update);
    socket.on('typing', onTyping);
    return () => {
      socket.off('message:new', update);
      socket.off('conversation:changed', update);
      socket.off('conversation:read', update);
      socket.off('typing', onTyping);
    };
  }, [socket, reload]);

  if (!data && !error) return <Loading kind="chats" />;
  const chats = data?.chats ?? [];
  const likes = data?.likes ?? [];
  const fresh = chats.filter((cv) => cv.kind === 'MATCH' && cv.state === 'OPEN' && !cv.lastMessageAt);
  const hasFriends = chats.some((cv) => cv.kind === 'FRIEND');
  const term = q.trim().toLowerCase();
  const list = chats.filter((cv) => {
    if (term && !(cv.name ?? '').toLowerCase().includes(term)) return false;
    if (filter === 'unread') return cv.unread > 0;
    if (filter === 'new') return cv.kind === 'MATCH' && cv.state === 'OPEN' && !cv.lastMessageAt;
    if (filter === 'friends') return cv.kind === 'FRIEND';
    return true;
  });
  const unreadCount = chats.filter((cv) => cv.unread > 0).length;
  const newCount = likes.length + fresh.length;

  return (
    <RefreshScroll onRefresh={refresh} refreshing={refreshing}
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingBottom: 120 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <TourTarget id="chats.header">
        <TabHeader title="Chats" subtitle={unreadCount ? `${unreadCount} unread` : undefined} />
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

      {data?.checkIns.length && !term ? (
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

      {newCount && !term ? (
        <>
          <Heading title="New for you" count={newCount} />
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
            { key: 'new', label: 'New' },
            ...(hasFriends ? [{ key: 'friends' as const, label: 'Friends' }] : []),
          ]}
        />
      </View>

      {list.length ? (
        <View style={{ marginHorizontal: space.lg, gap: space.sm }}>
          {list.map((cv, i) => (
            <ChatRow key={cv.id} cv={cv} typing={!!typing[cv.id]} index={i} />
          ))}
        </View>
      ) : (
        <EmptyState
          icon="bubble"
          title={chats.length ? 'Nothing here' : 'No chats yet'}
          message={chats.length ? 'Try another filter.' : 'Your matches and friends you message show up here.'}
        />
      )}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: space.xl, marginHorizontal: space.xl }}>
        <Icon name="lock" size={11} color={c.tertiaryLabel} />
        <Text variant="caption1" color="tertiaryLabel" align="center">
          Only the people in a chat can read it. Nobody else can.
        </Text>
      </View>
    </RefreshScroll>
  );
}

function Heading({ title, count }: { title: string; count: number }) {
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
        accessibilityLabel={like ? `${name} likes you` : `New match: ${name}. Say hello`}
        style={({ pressed }) => ({ width: 112, height: 150, borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fill, transform: [{ scale: pressed ? 0.96 : 1 }] })}
      >
        {children}
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.75)']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingHorizontal: 8, borderRadius: 12, overflow: 'hidden' }}>
          <LinearGradient colors={like ? MINE_GRADIENT : ['#4FD39A', '#1FA866']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Icon name={like ? 'heart' : 'sparkles'} size={10} color="#FFFFFF" />
          <Text variant="caption2" weight="800" style={{ color: '#FFFFFF' }}>
            {like ? 'Likes you' : 'New'}
          </Text>
        </View>
        <Text variant="headline" weight="800" numberOfLines={1} style={{ position: 'absolute', left: 10, right: 10, bottom: 10, color: '#FFFFFF' }}>
          {name}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

function ChatRow({ cv, typing, index }: { cv: ConversationSummary; typing: boolean; index: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const open = cv.state === 'OPEN';
  const unread = cv.unread > 0;
  const fresh = cv.kind === 'MATCH' && open && !cv.lastMessageAt;
  const group = cv.kind === 'CHECK_IN';
  const preview = !open ? (cv.stateMessage ?? 'Ended') : group && cv.checkIn?.waiting ? 'Waiting for a yes' : cv.lastMessage ? cv.lastMessage.text : 'Say hello 👋';
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.delay(Math.min(index, 8) * 40).duration(360)}>
      <Pressable
        onPress={() => {
          haptic.tap();
          router.push(`/chats/${cv.id}`);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${cv.name ?? 'Conversation'}. ${typing ? 'typing' : preview}${unread ? `. ${cv.unread} unread` : ''}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          padding: 10,
          paddingRight: space.lg,
          borderRadius: 24,
          borderCurve: 'continuous',
          backgroundColor: pressed ? c.surfacePressed : c.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: unread ? `${c.tint}55` : c.separator,
          shadowColor: unread ? c.tint : '#000',
          shadowOpacity: unread ? 0.14 : 0.04,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: unread ? 3 : 1,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        })}
      >
        <View style={{ opacity: open ? 1 : 0.45 }}>
          {group ? (
            <View style={{ width: 58, height: 58, borderRadius: 20, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: c.tintedFill }}>
              <Icon name="people" size={22} color={c.tint} />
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
            <Text variant="headline" weight={unread ? '800' : '700'} numberOfLines={1} style={{ flex: 1, fontFamily: rounded }}>
              {cv.name ?? 'Conversation unavailable'}
            </Text>
            {(cv.kind === 'FRIEND' || group) && open ? (
              <View style={{ paddingHorizontal: 7, height: 18, borderRadius: 9, justifyContent: 'center', backgroundColor: c.fill }}>
                <Text variant="caption2" weight="700" color="secondaryLabel">
                  {group ? 'Check-in' : 'Friend'}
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
                {open && !group && cv.lastMessage?.mine ? <Ticks read={cv.lastMessage.read} size={12} color={cv.lastMessage.read ? c.tint : undefined} /> : null}
                <Text variant="subheadline" color={unread ? 'label' : 'secondaryLabel'} weight={unread ? '600' : '400'} numberOfLines={1} style={{ flex: 1, fontStyle: !open ? 'italic' : 'normal' }}>
                  {preview}
                </Text>
              </>
            )}
            {unread ? (
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                <LinearGradient colors={MINE_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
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
