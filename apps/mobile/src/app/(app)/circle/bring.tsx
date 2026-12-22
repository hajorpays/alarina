import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  LinearTransition,
  useReducedMotion,
} from 'react-native-reanimated';
import {
  VOUCH_LABELS,
  type BringInCandidate,
  type CircleVouch,
  type FriendView,
  type MyCircleView,
} from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { minePath } from '@/features/active-circle';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { matches, NoResults, SearchField } from '@/ui/search-field';

const VOUCHES: { key: CircleVouch; icon: IconName }[] = [
  { key: 'KNOWN_PERSONALLY', icon: 'hand' },
  { key: 'THROUGH_FRIEND', icon: 'link' },
];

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
  const [open, setOpen] = useState<string>();
  const addFriend = () => {
    haptic.tap();
    router.push('/friends/add');
  };

  async function send(who: BringInCandidate, vouch?: CircleVouch) {
    setBusy(who.userId);
    setError(undefined);
    try {
      if (circleId)
        await api(`/circles/${circleId}/bring-in`, {
          method: 'POST',
          body: { userId: who.userId },
        });
      else await api(minePath('/members'), { method: 'POST', body: { userId: who.userId, vouch } });
      haptic.success();
      setOpen(undefined);
      setData((d) => d?.map((x) => (x.userId === who.userId ? { ...x, status: 'ASKED' } : x)));
    } catch (e) {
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
        <View style={{ flexDirection: 'row', alignItems: 'baseline', marginHorizontal: space.xs }}>
          <Text variant="title3" weight="800" style={{ flex: 1, fontFamily: rounded }}>
            Your friends
          </Text>
          {asked ? (
            <Text variant="footnote" weight="700" style={{ color: c.green }}>
              {`${asked} invited`}
            </Text>
          ) : null}
        </View>

        {candidates.length > 5 ? <SearchField value={q} onChange={setQ} placeholder="Search friends" /> : null}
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
              expanded={open === x.userId}
              busy={busy === x.userId}
              disabled={!!busy}
              onPress={() => {
                haptic.tap();
                if (coordinator) setOpen((o) => (o === x.userId ? undefined : x.userId));
                else void send(x);
              }}
              onVouch={(v) => void send(x, v)}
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
  const c = useColors();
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
      <View style={{ flexDirection: 'row' }}>
        {people.slice(0, 5).map((x, i) => (
          <View
            key={x.userId}
            style={{
              marginLeft: i ? -8 : 0,
              borderRadius: 14,
              borderWidth: 2,
              borderColor: c.background,
            }}
          >
            <PersonPhoto userId={x.userId} style={{ width: 24, height: 24, borderRadius: 12 }} />
          </View>
        ))}
      </View>
      <Text variant="footnote" color="secondaryLabel" numberOfLines={1} style={{ flex: 1 }}>
        Already in: {people.map((x) => x.name).join(', ')}
      </Text>
    </View>
  );
}

/** One friend, as a row. As coordinator, tapping opens the two ways to vouch right under it. */
function FriendRow({
  x,
  index,
  coordinator,
  expanded,
  busy,
  disabled,
  onPress,
  onVouch,
}: {
  x: BringInCandidate;
  index: number;
  coordinator: boolean;
  expanded: boolean;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
  onVouch: (v: CircleVouch) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const asked = x.status === 'ASKED';
  const verb = coordinator ? 'Add' : 'Suggest';
  return (
    <Animated.View
      entering={reduce ? undefined : FadeIn.delay(Math.min(index, 8) * 35).duration(240)}
      layout={reduce ? undefined : LinearTransition.duration(180)}
      style={{ backgroundColor: expanded ? c.fill : 'transparent' }}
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
          <View style={{ height: 32, minWidth: 84, paddingHorizontal: 14, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: expanded ? c.separator : c.tint, backgroundColor: expanded ? 'transparent' : c.tint }}>
            <Text variant="subheadline" weight="700" style={{ color: expanded ? c.secondaryLabel : c.onTint }}>
              {busy ? '…' : expanded ? 'Cancel' : verb}
            </Text>
          </View>
        )}
      </Pressable>
      {expanded ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(200)} style={{ paddingBottom: space.md, paddingRight: space.lg, paddingLeft: space.lg + 46 + space.md, gap: space.sm }}>
          <Text variant="footnote" weight="600" color="secondaryLabel">
            {`How do you know ${x.name}? Members see this.`}
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {VOUCHES.map((v) => (
              <Pressable
                key={v.key}
                onPress={() => {
                  haptic.impact();
                  onVouch(v.key);
                }}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, paddingHorizontal: space.md, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1.5, borderColor: c.tint, backgroundColor: c.surface, transform: [{ scale: pressed ? 0.97 : 1 }] })}
              >
                <Icon name={v.icon} size={18} color={c.tint} />
                <Text variant="subheadline" weight="700" style={{ flex: 1 }}>
                  {VOUCH_LABELS[v.key]}
                </Text>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
