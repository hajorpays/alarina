import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useScreen } from '@/lib/screen';
import Animated, { FadeInDown, FadeInRight, LinearTransition } from 'react-native-reanimated';
import type { FriendRequestView, FriendView } from '@alarina/shared';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { CircleCover, paletteFor } from './circle-ui';
import { FriendAvatar } from './friend-ui';
import { matches, NoResults, SearchField } from '@/ui/search-field';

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
          <Animated.View key={r.id} entering={FadeInRight.delay(i * 60)} layout={LinearTransition}>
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
        <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, borderRadius: 31, alignItems: 'center', justifyContent: 'center' }}>
          <Text weight="800" style={{ color: '#FFFFFF', fontSize: 26, lineHeight: 30 }}>
            {r.name.trim().charAt(0).toUpperCase() || '·'}
          </Text>
        </LinearGradient>
      </View>
      <Text variant="headline" weight="800" numberOfLines={1} style={{ marginTop: 4 }}>
        {r.name.split(' ')[0]}
      </Text>
      <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
        Wants to be friends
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

/** Your friends as a two-column grid. A friend with a Singles Circle shows it as a small chip. */
export function FriendGrid({ list, onAdd }: { list: FriendView[]; onAdd: () => void }) {
  const c = useColors();
  const { width } = useScreen();
  const tile = (width - space.lg * 2 - space.md) / 2;
  const [q, setQ] = useState('');
  if (!list.length) return null;
  const shown = list.filter((f) => matches(`${f.name} ${f.circle?.name ?? ''}`, q));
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
      {list.length > 3 ? <SearchField value={q} onChange={setQ} placeholder="Search friends" style={{ marginHorizontal: space.lg, marginBottom: space.md }} /> : null}
      {!shown.length ? <NoResults query={q} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingHorizontal: space.lg }}>
        {shown.map((f, i) => (
          <Animated.View key={f.userId} entering={FadeInDown.delay(Math.min(i, 8) * 40)}>
            <FriendTile f={f} width={tile} />
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function FriendTile({ f, width }: { f: FriendView; width: number }) {
  const c = useColors();
  const circle = f.circle;
  const status = !circle
    ? null
    : circle.pass
      ? { label: circle.left ? `${circle.left} new` : 'Your pass', color: c.green }
      : circle.yours === 'MEMBER'
        ? { label: 'You’re in', color: c.tint }
        : circle.yours === 'REQUESTED'
          ? { label: 'Waiting', color: c.orange }
          : circle.yours === 'INVITED'
            ? { label: 'Invited you', color: c.tint }
            : { label: circle.membersBand ? `${circle.membersBand} singles` : 'Singles Circle', color: c.tertiaryLabel };
  const since = new Date(f.since).toLocaleDateString('en-NG', { month: 'short', year: 'numeric' });
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push({ pathname: '/friend/[id]', params: { id: f.userId } });
      }}
      accessibilityRole="button"
      accessibilityLabel={`${f.name}${circle ? `, runs ${circle.name}` : ''}`}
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
      <FriendAvatar f={f} size={72} ring={circle?.pass ? c.tint : undefined} />
      {f.profile ? (
        <View style={{ position: 'absolute', top: space.md, right: space.md, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tintedFill }}>
          <Icon name="photo" size={10} color={c.tint} />
        </View>
      ) : null}
      <Text variant="headline" weight="800" numberOfLines={1} style={{ marginTop: space.sm }}>
        {f.name.split(' ')[0]}
      </Text>
      <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
        Since {since}
      </Text>
      {circle ? (
        <View style={{ alignSelf: 'stretch', marginTop: space.sm, flexDirection: 'row', alignItems: 'center', gap: 7, padding: 5, paddingRight: 9, borderRadius: radius.lg, backgroundColor: c.fill }}>
          <CircleCover id={circle.id} cover={circle.cover} ringScale={0.15} style={{ width: 28, height: 28, borderRadius: 9, borderCurve: 'continuous' }} />
          <View style={{ flex: 1 }}>
            <Text variant="caption1" weight="700" numberOfLines={1}>
              {circle.name}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: status!.color }} />
              <Text variant="caption2" color="secondaryLabel" numberOfLines={1}>
                {status!.label}
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <View style={{ alignSelf: 'stretch', marginTop: space.sm, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator, borderStyle: 'dashed' }}>
          <Text variant="caption1" color="tertiaryLabel">
            No circle yet
          </Text>
        </View>
      )}
    </Pressable>
  );
}
