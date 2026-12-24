import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useScreen } from '@/lib/screen';
import Animated, { FadeInDown, FadeInRight, LinearTransition } from 'react-native-reanimated';
import type { FriendCircle, FriendRequestView, FriendView } from '@alarina/shared';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { CircleCover, paletteFor } from './circle-ui';
import { FriendAvatar } from './friend-ui';
import { matches, NoResults, SearchField } from '@/ui/search-field';
import { stagger } from '@/ui/motion';

/** People asking to be friends: a row of cards you answer with one tap. Declining is silent. */
export function FriendRequests({ requests, busy, onRespond }: { requests: FriendRequestView[]; busy?: string; onRespond: (id: string, accept: boolean) => void }) {
  const c = useColors();
  if (!requests.length) return null;
  return (
    <View style={{ marginTop: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.xl, marginBottom: space.md }}>
        <Text variant="title3" weight="800">
          Requests
        </Text>
        <View style={{ minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
          <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
            {requests.length}
          </Text>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={156 + space.md} decelerationRate="fast" contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
        {requests.map((r, i) => (
          <Animated.View key={r.id} entering={FadeInRight.delay(stagger(i))} layout={LinearTransition}>
            <RequestCard r={r} busy={busy === r.id} onRespond={(accept) => onRespond(r.id, accept)} />
          </Animated.View>
        ))}
      </ScrollView>
    </View>
  );
}

function RequestCard({ r, busy, onRespond }: { r: FriendRequestView; busy: boolean; onRespond: (accept: boolean) => void }) {
  const c = useColors();
  const [a, b] = paletteFor(r.userId);
  return (
    <View style={{ width: 156, padding: space.md, paddingTop: space.lg, alignItems: 'center', gap: 6, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
      <LinearGradient colors={[`${b}33`, 'transparent']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 70 }} />
      <View style={{ width: 68, height: 68, borderRadius: 34, padding: 3, backgroundColor: c.surface, shadowColor: b, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
        {r.photo ? (
          // Their face first: two people can share a name (ADR 0069).
          <PersonPhoto userId={r.userId} style={{ flex: 1, borderRadius: 31 }} />
        ) : (
          <View style={{ flex: 1, borderRadius: 31, alignItems: 'center', justifyContent: 'center', backgroundColor: a }}>
            <Text weight="800" style={{ color: '#FFFFFF', fontSize: 26, lineHeight: 30 }}>
              {r.name.trim().charAt(0).toUpperCase() || '·'}
            </Text>
          </View>
        )}
      </View>
      <Text variant="headline" weight="800" numberOfLines={1} style={{ marginTop: 4 }}>
        {r.name}
      </Text>
      <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
        {r.mutualFriends ? `${r.mutualFriends} mutual friend${r.mutualFriends === 1 ? '' : 's'}` : 'Wants to be friends'}
      </Text>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
        <Pressable
          disabled={busy}
          onPress={() => {
            haptic.tap();
            onRespond(false);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Not now, ${r.name}`}
          style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, transform: [{ scale: pressed ? 0.9 : 1 }] })}
        >
          <Icon name="close" size={16} color={c.secondaryLabel} />
        </Pressable>
        <Pressable
          disabled={busy}
          onPress={() => {
            haptic.success();
            onRespond(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Accept ${r.name}`}
          style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, opacity: busy ? 0.5 : 1, transform: [{ scale: pressed ? 0.9 : 1 }] })}
        >
          <Icon name="check" size={17} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );
}

/** Your friends as a two-column grid. Each tile shows the circles that friend runs. */
export function FriendGrid({ list, onAdd }: { list: FriendView[]; onAdd: () => void }) {
  const c = useColors();
  const { width } = useScreen();
  const tile = (width - space.lg * 2 - space.md) / 2;
  const [q, setQ] = useState('');
  if (!list.length) return null;
  const shown = list.filter((f) => matches(`${f.name} ${f.circles.map((k) => k.name).join(' ')}`, q));
  return (
    <View style={{ marginTop: space.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: space.xl, marginBottom: space.md }}>
        <Text variant="title3" weight="800" style={{ flex: 1 }}>
          Friends <Text variant="title3" weight="600" color="tertiaryLabel">{list.length}</Text>
        </Text>
        <Pressable onPress={onAdd} hitSlop={8} accessibilityRole="button" accessibilityLabel="Add friends" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: c.tintedFill, opacity: pressed ? 0.7 : 1 })}>
          <Icon name="personAdd" size={13} color={c.tint} />
          <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
            Add
          </Text>
        </Pressable>
      </View>
      {list.length ? <SearchField value={q} onChange={setQ} placeholder="Search friends" style={{ marginHorizontal: space.lg, marginBottom: space.md }} /> : null}
      {!shown.length ? <NoResults query={q} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingHorizontal: space.lg }}>
        {shown.map((f, i) => (
          <Animated.View key={f.userId} entering={FadeInDown.delay(stagger(i))}>
            <FriendTile f={f} width={tile} />
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function FriendTile({ f, width }: { f: FriendView; width: number }) {
  const c = useColors();
  const circles = f.circles;
  const since = new Date(f.since).toLocaleDateString('en-NG', { month: 'short', year: 'numeric' });
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push({ pathname: '/friend/[id]', params: { id: f.userId } });
      }}
      accessibilityRole="button"
      accessibilityLabel={`${f.name}${circles.length ? `, runs ${circles.map((k) => k.name).join(' and ')}` : ''}`}
      style={({ pressed }) => ({
        width,
        padding: space.md,
        paddingTop: space.lg,
        alignItems: 'center',
        gap: 4,
        borderRadius: radius.card,
        borderCurve: 'continuous',
        backgroundColor: c.surface,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <FriendAvatar f={f} size={72} ring={circles.some((k) => k.pass) ? c.tint : undefined} />
      <Text variant="headline" weight="800" numberOfLines={1} style={{ marginTop: space.sm }}>
        {f.name.split(' ')[0]}
      </Text>
      <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
        Since {since}
      </Text>
      {/* The circles they run: overlapping covers and a name or a count, at a glance. */}
      <View style={{ alignSelf: 'stretch', height: 34, marginTop: space.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }}>
        {circles.length ? (
          <>
            <View style={{ flexDirection: 'row' }}>
              {circles.slice(0, 3).map((k, i) => (
                <View key={k.id} style={{ marginLeft: i ? -9 : 0, borderRadius: 10, borderWidth: 2, borderColor: c.surface, zIndex: 3 - i }}>
                  <CircleCover id={k.id} cover={k.cover} ringScale={0.15} style={{ width: 26, height: 26, borderRadius: 8, borderCurve: 'continuous' }} />
                </View>
              ))}
            </View>
            <Text variant="caption1" weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>
              {circles.length === 1 ? circles[0]!.name : `${circles.length} circles`}
            </Text>
          </>
        ) : null}
      </View>
    </Pressable>
  );
}

type FriendsCircle = { friend: FriendView; circle: FriendCircle };

/** Where you stand with a friend's circle, as one short pill. Coral when there's something to do. */
function standing(friend: FriendView, k: FriendCircle): { label: string; act: boolean } {
  if (k.passOffer) return { label: 'Pass offered', act: true };
  if (k.yours === 'INVITED') return { label: 'Invited you', act: true };
  if (k.pass) return { label: k.left ? `${k.left} new` : 'Your pass', act: false };
  if (k.yours === 'MEMBER') return { label: 'You’re in', act: false };
  if (k.yours === 'REQUESTED') return { label: 'Waiting', act: false };
  return friend.canJoin ? { label: 'Visit', act: true } : { label: 'See circle', act: false };
}

/**
 * "Your friends' circles": every circle a friend runs that you can see, as swipeable cards with
 * the cover, the friend's face on it, the name, and where you stand. Circles a friend is only a
 * member of never show: that would say they're single (ADR 0033).
 */
export function FriendCircles({ list }: { list: FriendView[] }) {
  const c = useColors();
  const rank = (k: FriendCircle) => (k.passOffer || k.yours === 'INVITED' ? 0 : k.pass || k.yours === 'MEMBER' ? 1 : k.yours === 'REQUESTED' ? 2 : 3);
  const all: FriendsCircle[] = list.flatMap((friend) => friend.circles.map((circle) => ({ friend, circle }))).sort((a, b) => rank(a.circle) - rank(b.circle));
  if (!all.length) return null;
  return (
    <View style={{ marginTop: space.xl }}>
      <Text variant="title3" weight="800" style={{ marginHorizontal: space.xl, marginBottom: space.md }}>
        Your friends’ circles <Text variant="title3" weight="600" color="tertiaryLabel">{all.length}</Text>
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={CARD_W + space.md} decelerationRate="fast" contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
        {all.map(({ friend, circle }, i) => {
          const s = standing(friend, circle);
          const first = friend.name.split(' ')[0];
          return (
            <Animated.View key={circle.id} entering={FadeInRight.delay(stagger(i)).duration(300)}>
              <Pressable
                onPress={() => {
                  haptic.tap();
                  router.push({ pathname: '/circle/[id]', params: { id: circle.id } });
                }}
                accessibilityRole="button"
                accessibilityLabel={`${circle.name}, ${first}'s circle. ${s.label}`}
                style={({ pressed }) => ({ width: CARD_W, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface, transform: [{ scale: pressed ? 0.97 : 1 }] })}
              >
                <View style={{ height: 112 }}>
                  <CircleCover id={circle.id} cover={circle.cover} ringScale={0.6} style={StyleSheet.absoluteFill} />
                </View>
                {/* Whose circle it is: their face, sitting on the edge of the cover. */}
                <View style={{ position: 'absolute', top: 112 - 22, left: space.md, borderRadius: 24, borderWidth: 3, borderColor: c.surface }}>
                  <FriendAvatar f={friend} size={40} />
                </View>
                <View style={{ paddingHorizontal: space.md, paddingTop: 26, paddingBottom: space.md, gap: 2 }}>
                  <Text variant="headline" weight="800" numberOfLines={1}>
                    {circle.name}
                  </Text>
                  <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
                    {[`${first}’s circle`, circle.membersBand ? `${circle.membersBand} singles` : null].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <View style={{ position: 'absolute', top: space.md, right: space.md, height: 26, paddingHorizontal: 11, borderRadius: 13, justifyContent: 'center', backgroundColor: s.act ? c.tint : '#FFFFFF' }}>
                  <Text variant="caption1" weight="700" style={{ color: s.act ? '#FFFFFF' : c.tint }}>
                    {s.label}
                  </Text>
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const CARD_W = 236;
