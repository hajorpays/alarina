import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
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

      <View style={{ gap: 6, paddingHorizontal: space.xs }}>
        <Text
          weight="800"
          style={{ fontSize: 28, lineHeight: 33, letterSpacing: -0.5, fontFamily: rounded }}
        >
          {coordinator
            ? `Who’s joining${own?.name ? `\n${own.name}` : ''}?`
            : 'Know someone single?'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="lock" size={12} color={c.secondaryLabel} />
          <Text variant="subheadline" color="secondaryLabel">
            {coordinator ? 'Your single friends · They say yes first' : 'Suggest a friend · They say yes first'}
          </Text>
        </View>
      </View>

      {error ? <Banner message={error} /> : null}

      <Animated.View entering={reduce ? undefined : FadeIn.duration(200)} style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: space.xs }}>
            <Text variant="title3" weight="800" style={{ flex: 1, fontFamily: rounded }}>
              Your friends
            </Text>
            {asked ? (
              <Text
                variant="footnote"
                weight="700"
                style={{ color: c.green, marginRight: space.md }}
              >
                {asked} invited
              </Text>
            ) : null}
            <Pressable
              onPress={addFriend}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Add a new friend"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                height: 30,
                paddingHorizontal: 11,
                borderRadius: 15,
                backgroundColor: pressed ? c.fillStrong : c.fill,
              })}
            >
              <Icon name="plus" size={11} color={c.tint} />
              <Text variant="footnote" weight="700" style={{ color: c.tint }}>
                New friend
              </Text>
            </Pressable>
          </View>

          {candidates.length ? (
            <>
              {candidates.length > 5 ? (
                <SearchField value={q} onChange={setQ} placeholder="Search friends" />
              ) : null}
              {q.trim() && !shown.length ? <NoResults query={q} /> : null}
              {shown.map((x, i) => (
                <FriendCard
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
            </>
          ) : (
            <Quiet
              icon={data.length ? 'checkCircle' : 'people'}
              title={data.length ? 'All your friends are in' : 'Start with a friend'}
              body={
                data.length
                  ? 'Know someone else? Add them as a friend first, then bring them in here.'
                  : Platform.OS === 'ios'
                    ? 'Add a friend first with your QR code or a link. Then bring them in here.'
                    : 'Add a friend first: your QR code, a link, or set up their profile. Then bring them in here.'
              }
              action={{ label: 'Add a Friend', onPress: addFriend }}
            />
          )}

          {inside.length ? <AlreadyIn people={inside} /> : null}
      </Animated.View>
    </RefreshScroll>
  );
}

function Quiet({
  icon,
  title,
  body,
  action,
}: {
  icon: IconName;
  title: string;
  body: string;
  action: { label: string; onPress: () => void };
}) {
  const c = useColors();
  return (
    <View
      style={{
        alignItems: 'center',
        gap: space.sm,
        paddingVertical: space.xxl,
        paddingHorizontal: space.lg,
        borderRadius: radius.card,
        borderCurve: 'continuous',
        backgroundColor: c.surface,
      }}
    >
      <Icon name={icon} size={34} color={c.tint} duo />
      <Text variant="headline" weight="800" align="center" style={{ fontFamily: rounded }}>
        {title}
      </Text>
      <Text variant="subheadline" color="secondaryLabel" align="center" style={{ maxWidth: 280 }}>
        {body}
      </Text>
      <Pressable
        onPress={() => {
          haptic.tap();
          action.onPress();
        }}
        accessibilityRole="button"
        style={({ pressed }) => ({
          marginTop: space.xs,
          height: 36,
          paddingHorizontal: space.lg,
          borderRadius: 18,
          justifyContent: 'center',
          backgroundColor: pressed ? c.fillStrong : c.tintedFill,
        })}
      >
        <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
          {action.label}
        </Text>
      </Pressable>
    </View>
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

/** One friend. As coordinator, tapping opens the two ways to vouch right inside the card. */
function FriendCard({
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
  return (
    <Animated.View
      entering={reduce ? undefined : FadeInDown.delay(Math.min(index, 8) * 45).duration(360)}
      layout={reduce ? undefined : LinearTransition.duration(200)}
      style={{
        borderRadius: radius.card - 2,
        borderCurve: 'continuous',
        backgroundColor: c.surface,
        borderWidth: expanded ? 1.5 : StyleSheet.hairlineWidth,
        borderColor: expanded ? c.tint : c.separator,
        overflow: 'hidden',
      }}
    >
      <Pressable
        onPress={onPress}
        disabled={asked || disabled}
        accessibilityRole="button"
        accessibilityLabel={
          asked ? `${x.name}, invited` : `${coordinator ? 'Add' : 'Ask'} ${x.name}`
        }
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          padding: 10,
          paddingRight: space.md,
          backgroundColor: pressed ? c.surfacePressed : 'transparent',
        })}
      >
        <PersonPhoto
          userId={x.userId}
          style={{ width: 54, height: 54, borderRadius: 18, borderCurve: 'continuous' }}
        />
        <Text
          variant="headline"
          weight="700"
          numberOfLines={1}
          style={{ flex: 1, fontFamily: rounded }}
        >
          {x.name}
        </Text>
        {asked ? (
          <Animated.View
            entering={reduce ? undefined : FadeIn.duration(180)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              height: 32,
              paddingHorizontal: 12,
              borderRadius: 16,
              backgroundColor: `${c.green}1F`,
            }}
          >
            <Icon name="check" size={12} color={c.green} />
            <Text variant="footnote" weight="800" style={{ color: c.green }}>
              Invited
            </Text>
          </Animated.View>
        ) : (
          <View
            style={{
              height: 34,
              paddingHorizontal: 14,
              borderRadius: 17,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              backgroundColor: expanded ? c.fill : c.tintedFill,
            }}
          >
            <Icon
              name={expanded ? 'close' : 'plus'}
              size={11}
              color={expanded ? c.secondaryLabel : c.tint}
            />
            <Text
              variant="subheadline"
              weight="600"
              style={{ color: expanded ? c.secondaryLabel : c.tint }}
            >
              {busy ? '…' : expanded ? 'Close' : coordinator ? 'Add' : 'Ask'}
            </Text>
          </View>
        )}
      </Pressable>
      {expanded ? (
        <Animated.View
          entering={reduce ? undefined : FadeIn.duration(220)}
          style={{ padding: space.md, paddingTop: 2, gap: space.sm }}
        >
          <Text variant="footnote" weight="600" color="secondaryLabel">
            How do you know {x.name}? Members see this.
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
                style={({ pressed }) => ({
                  flex: 1,
                  gap: space.sm,
                  padding: space.md,
                  borderRadius: radius.lg,
                  borderCurve: 'continuous',
                  backgroundColor: pressed ? c.tintedFill : c.fill,
                  transform: [{ scale: pressed ? 0.97 : 1 }],
                })}
              >
                <Icon name={v.icon} size={20} color={c.tint} />
                <Text variant="subheadline" weight="700">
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
