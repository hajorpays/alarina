import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  LinearTransition,
  useReducedMotion,
} from 'react-native-reanimated';
import {
  type BringInCandidate,
  type CircleVouch,
  type VouchConfirm,
  type FriendView,
  type MyCircleView,
} from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { minePath } from '@/features/active-circle';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { VouchSheet } from '@/features/vouch-confirms';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { matches, NoResults, SearchExpand } from '@/ui/search-field';
import { AvatarStack } from '@/ui/avatar-stack';
import { rowIn } from '@/ui/motion';

/**
 * Add a friend to a Singles Circle (ADR 0032, 0056). Friends first: this lists only your friends.
 * Someone new is added as a friend first, in Friends (a code, a link, or setting up their
 * profile). As coordinator you vouch and they're in once they say yes; as a member you suggest
 * them, they say yes, then the coordinator decides. Nobody is told if someone says no.
 */
export default function BringIn() {
  const c = useColors();
  const reduce = useReducedMotion();
  const { circleId } = useLocalSearchParams<{ circleId?: string }>();
  const coordinator = !circleId;
  const [own, setOwn] = useState<{ id: string; name: string | null } | null>(null);
  const { data, setData, error, setError, refreshing, refresh, reload } = useLoad(
    async (): Promise<BringInCandidate[]> => {
      if (circleId) return api<BringInCandidate[]>(`/circles/${circleId}/bring-in`);
      const [mine, friends] = await Promise.all([
        api<{ circle: MyCircleView | null }>(minePath()).then((r) => r.circle),
        api<FriendView[]>('/circles/friends'),
      ]);
      setOwn(mine ? { id: mine.circle.id, name: mine.circle.name } : null);
      const inside = new Set(
        [...(mine?.members ?? []), ...(mine?.requests ?? [])].map((m) => m.userId),
      );
      return friends.map((f) => ({
        userId: f.userId,
        name: f.name,
        status: inside.has(f.userId) ? 'MEMBER' : null,
      }));
    },
  );
  const [busy, setBusy] = useState<string>();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<BringInCandidate>();
  const addFriend = () => {
    haptic.tap();
    router.push('/friends/add');
  };

  async function send(who: BringInCandidate, vouch?: CircleVouch, confirms?: VouchConfirm[]) {
    setBusy(who.userId);
    setError(undefined);
    try {
      if (circleId)
        await api(`/circles/${circleId}/bring-in`, {
          method: 'POST',
          body: { userId: who.userId },
        });
      else await api(minePath('/members'), { method: 'POST', body: { userId: who.userId, vouch, confirms } });
      haptic.success();
      setOpen(undefined);
      setData((d) => d?.map((x) => (x.userId === who.userId ? { ...x, status: 'ASKED' } : x)));
    } catch (e) {
      setOpen(undefined);
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(undefined);
    }
  }

  if (!data)
    return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="people" />;
  const candidates = data.filter((x) => x.status !== 'MEMBER');
  const inside = data.filter((x) => x.status === 'MEMBER');
  const asked = data.filter((x) => x.status === 'ASKED').length;
  const shown = candidates.filter((x) => matches(x.name, q));

  return (
    <RefreshScroll
      onRefresh={refresh}
      refreshing={refreshing}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.lg }}
    >
      <Stack.Screen options={{ title: coordinator ? 'Add to Circle' : 'Suggest a Friend' }} />
      <VouchSheet name={open?.name ?? null} askHow busy={!!busy} onClose={() => setOpen(undefined)} onVouch={(confirms, how) => open && void send(open, how, confirms)} />

      <View style={{ gap: space.xs, paddingHorizontal: space.xs }}>
        <Text weight="800" style={{ fontSize: 32, lineHeight: 37, letterSpacing: -0.8, fontFamily: rounded }}>
          {coordinator ? `Who’s joining${own?.name ? `\n${own.name}` : ''}?` : 'Know someone single?'}
        </Text>
        <Text variant="body" color="secondaryLabel">
          {coordinator ? 'Bring in single friends you can vouch for.' : 'Suggest a single friend for this circle.'}
        </Text>
      </View>

      {/* How it works, in three beats. Nobody is ever told if someone says no. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, paddingHorizontal: space.sm, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}>
        {(coordinator ? ['You add', 'They say yes', 'They’re in'] : ['You suggest', 'They say yes', 'Coordinator decides']).map((label, i) => (
          <View key={label} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
              <Text variant="headline" weight="800" style={{ color: c.tint, fontFamily: rounded }}>
                {i + 1}
              </Text>
              <Text variant="caption1" weight="600" align="center" numberOfLines={1}>
                {label}
              </Text>
            </View>
            {i < 2 ? <Icon name="chevron" size={12} color={c.tertiaryLabel} /> : null}
          </View>
        ))}
      </View>

      {error ? <Banner message={error} /> : null}

      <Animated.View entering={reduce ? undefined : FadeIn.duration(200)} style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, marginHorizontal: space.xs }}>
          <Text variant="title3" weight="800" style={{ fontFamily: rounded }}>
            Your friends
          </Text>
          {asked ? (
            <Text variant="footnote" weight="700" style={{ color: c.green, marginRight: space.sm }}>
              {`${asked} invited`}
            </Text>
          ) : null}
          {candidates.length > 5 ? <SearchExpand value={q} onChange={setQ} placeholder="Search friends" /> : null}
        </View>

        {q.trim() && !shown.length ? <NoResults query={q} /> : null}

        {/* One grouped list: a new friend first, then everyone you can bring in. */}
        <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
          <Pressable
            onPress={addFriend}
            accessibilityRole="button"
            accessibilityLabel="Add a new friend"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
          >
            <View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="plus" size={18} color={c.tint} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="headline" weight="700" style={{ color: c.tint }}>
                Add a new friend
              </Text>
              <Text variant="footnote" color="secondaryLabel">
                Scan their QR or send a link
              </Text>
            </View>
            <Icon name="chevron" size={14} color={c.tertiaryLabel} />
          </Pressable>
          {shown.map((x, i) => (
            <FriendRow
              key={x.userId}
              x={x}
              index={i}
              coordinator={coordinator}
              busy={busy === x.userId}
              disabled={!!busy}
              onPress={() => {
                haptic.tap();
                if (coordinator) setOpen(x);
                else void send(x);
              }}
            />
          ))}
        </View>

        {!candidates.length ? (
          <Text variant="footnote" color="secondaryLabel" align="center" style={{ paddingHorizontal: space.xl }}>
            {data.length ? 'All your friends are in. Add someone new above.' : 'Add a friend first, then bring them in here.'}
          </Text>
        ) : null}

        {inside.length ? <AlreadyIn people={inside} /> : null}
      </Animated.View>
    </RefreshScroll>
  );
}

function AlreadyIn({ people }: { people: BringInCandidate[] }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        paddingHorizontal: space.xs,
        marginTop: space.xs,
      }}
    >
      <AvatarStack people={people} size={26} />
      <Text variant="footnote" color="secondaryLabel" numberOfLines={1} style={{ flex: 1 }}>
        Already in: {people.map((x) => x.name).join(', ')}
      </Text>
    </View>
  );
}

/** One friend, as a row. As coordinator, tapping asks what you can vouch for. */
function FriendRow({
  x,
  index,
  coordinator,
  busy,
  disabled,
  onPress,
}: {
  x: BringInCandidate;
  index: number;
  coordinator: boolean;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const asked = x.status === 'ASKED';
  const verb = coordinator ? 'Add' : 'Suggest';
  return (
    <Animated.View
      entering={rowIn(index, reduce)}
      layout={reduce ? undefined : LinearTransition.duration(180)}
    >
      <View style={{ position: 'absolute', top: 0, right: 0, left: space.lg + 46 + space.md, height: StyleSheet.hairlineWidth, backgroundColor: c.separator }} />
      <Pressable
        onPress={onPress}
        disabled={asked || disabled}
        accessibilityRole="button"
        accessibilityLabel={asked ? `${x.name}, invited` : `${verb} ${x.name}`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.fillStrong, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          <Text variant="headline" weight="700" color="secondaryLabel">
            {(x.name ?? '').trim().charAt(0).toUpperCase()}
          </Text>
          <PersonPhoto userId={x.userId} style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]} />
        </View>
        <Text variant="headline" weight="600" numberOfLines={1} style={{ flex: 1 }}>
          {x.name}
        </Text>
        {asked ? (
          <Animated.View entering={reduce ? undefined : FadeIn.duration(180)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="checkCircle" size={16} color={c.green} />
            <Text variant="subheadline" weight="700" style={{ color: c.green }}>
              Invited
            </Text>
          </Animated.View>
        ) : (
          <View style={{ height: 32, minWidth: 84, paddingHorizontal: 14, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: c.tint, backgroundColor: c.tint }}>
            <Text variant="subheadline" weight="700" style={{ color: c.onTint }}>
              {busy ? '…' : verb}
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}
