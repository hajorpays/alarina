import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
import { shareCircleLink, stopCircleLinks } from '@/features/circle-link';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Banner, Button, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { matches, NoResults, SearchField } from '@/ui/search-field';

const VOUCHES: { key: CircleVouch; icon: IconName }[] = [
  { key: 'KNOWN_PERSONALLY', icon: 'hand' },
  { key: 'THROUGH_FRIEND', icon: 'link' },
];

/**
 * Bring a friend into a Singles Circle (ADR 0032).
 * - As a member (`circleId`): your friend is asked first; if they say yes, the coordinator decides.
 * - As the coordinator (no `circleId`): you vouch for them, and they're in once they say yes.
 * Either way nobody joins without their own yes, and nobody is told if someone says no.
 */
export default function BringIn() {
  const c = useColors();
  const reduce = useReducedMotion();
  const { circleId } = useLocalSearchParams<{ circleId?: string }>();
  const coordinator = !circleId;
  const [own, setOwn] = useState<string>();
  const { data, setData, error, setError, refreshing, refresh, reload } = useLoad(
    async (): Promise<BringInCandidate[]> => {
      if (circleId) return api<BringInCandidate[]>(`/circles/${circleId}/bring-in`);
      const [mine, friends] = await Promise.all([
        api<{ circle: MyCircleView | null }>(minePath()).then((r) => r.circle),
        api<FriendView[]>('/circles/friends'),
      ]);
      setOwn(mine?.circle.id);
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
  const [sharing, setSharing] = useState(false);
  // The circle the link is for: the one you're a member of, or the one you run.
  const circle = circleId ?? own;
  async function share() {
    if (!circle || sharing) return;
    haptic.tap();
    setSharing(true);
    await shareCircleLink(circle);
    setSharing(false);
  }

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

  return (
    <RefreshScroll
      onRefresh={refresh}
      refreshing={refreshing}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.lg }}
    >
      <Stack.Screen options={{ title: coordinator ? 'Add a Friend' : 'Bring a Friend In' }} />

      {/* Hero: a clean card with the friends you could bring, fanned out. */}
      <View
        style={{
          borderRadius: radius.card,
          borderCurve: 'continuous',
          padding: space.xl,
          gap: space.lg,
          backgroundColor: c.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: c.separator,
        }}
      >
        <View style={{ flexDirection: 'row', height: 52 }}>
          {candidates.slice(0, 4).map((x, i) => (
            <Animated.View
              key={x.userId}
              entering={reduce ? undefined : FadeIn.delay(i * 70).duration(180)}
              style={{
                marginLeft: i ? -14 : 0,
                borderRadius: 26,
                borderWidth: 3,
                borderColor: c.surface,
              }}
            >
              <PersonPhoto userId={x.userId} style={{ width: 46, height: 46, borderRadius: 23 }} />
            </Animated.View>
          ))}
          {!candidates.length ? (
            <View style={{ alignItems: 'center' }}>
              <Icon name="people" size={40} color={c.tint} weight="regular" />
            </View>
          ) : null}
        </View>
        <View style={{ gap: 6 }}>
          <Text
            weight="800"
            style={{ fontSize: 26, lineHeight: 31, letterSpacing: -0.4, fontFamily: rounded }}
          >
            {coordinator ? 'Who would you vouch for?' : 'Know someone single?'}
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            {coordinator
              ? 'They get an invite and join once they say yes.'
              : 'They’re asked first. Then the coordinator decides.'}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <HeroChip icon="lock" label="Singles only" />
          <HeroChip icon="check" label="They say yes first" />
        </View>
      </View>

      {coordinator ? <SetUpCard /> : null}

      {error ? <Banner message={error} /> : null}

      {candidates.length ? (
        <View style={{ gap: space.sm }}>
          <View
            style={{ flexDirection: 'row', alignItems: 'baseline', marginHorizontal: space.xs }}
          >
            <Text variant="title3" weight="800" style={{ flex: 1, fontFamily: rounded }}>
              Your friends
            </Text>
            {asked ? (
              <Text variant="footnote" weight="700" style={{ color: c.green }}>
                {asked} asked
              </Text>
            ) : null}
          </View>
          <SearchField value={q} onChange={setQ} placeholder="Search friends" />
          {q.trim() && !candidates.some((x) => matches(x.name, q)) ? <NoResults query={q} /> : null}
          {candidates
            .filter((x) => matches(x.name, q))
            .map((x, i) => (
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
        </View>
      ) : (
        <AllIn
          everyone={data.length > 0}
          coordinator={coordinator}
          people={inside}
          busy={sharing}
          onShare={share}
          onStop={() => circle && stopCircleLinks(circle)}
        />
      )}

      {candidates.length ? (
        <LinkCard
          coordinator={coordinator}
          busy={sharing}
          onShare={share}
          onStop={() => circle && stopCircleLinks(circle)}
        />
      ) : null}

      <Pressable
        onPress={() => {
          haptic.tap();
          router.push('/friends/add');
        }}
        accessibilityRole="button"
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          padding: space.md,
          borderRadius: radius.card - 4,
          borderCurve: 'continuous',
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: `${c.tint}66`,
          backgroundColor: pressed ? c.tintedFill : 'transparent',
        })}
      >
        <Icon name="plus" size={23} color={c.tint} />
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="700">
            Not on your list?
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            Add them with your friend code
          </Text>
        </View>
        <Icon name="chevron" size={13} color={c.tint} />
      </Pressable>

      {inside.length ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.sm,
            paddingHorizontal: space.xs,
          }}
        >
          <View style={{ flexDirection: 'row' }}>
            {inside.slice(0, 5).map((x, i) => (
              <View
                key={x.userId}
                style={{
                  marginLeft: i ? -8 : 0,
                  borderRadius: 14,
                  borderWidth: 2,
                  borderColor: c.background,
                }}
              >
                <PersonPhoto
                  userId={x.userId}
                  style={{ width: 24, height: 24, borderRadius: 12 }}
                />
              </View>
            ))}
          </View>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1} style={{ flex: 1 }}>
            Already in: {inside.map((x) => x.name).join(', ')}
          </Text>
        </View>
      ) : null}
    </RefreshScroll>
  );
}

/** Set up a friend's profile for them (ADR 0055): for the shy friend who'd never sign up alone. */
function SetUpCard() {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push('/circle/set-up');
      }}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.card - 4,
        borderCurve: 'continuous',
        backgroundColor: c.tint,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <View
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.22)',
        }}
      >
        <Icon name="camera" size={21} color={c.onTint} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" weight="800" style={{ color: c.onTint }}>
          Set up a friend’s profile
        </Text>
        <Text variant="footnote" style={{ color: c.onTint, opacity: 0.85 }}>
          Not on Alárinà yet? Add their photo — they say yes by email.
        </Text>
      </View>
      <Icon name="chevron" size={13} color={c.onTint} />
    </Pressable>
  );
}

/** Share a link to join: it opens the app, or the app store for someone new. */
function LinkCard({
  coordinator,
  busy,
  onShare,
  onStop,
}: {
  coordinator: boolean;
  busy: boolean;
  onShare: () => void;
  onStop: () => void;
}) {
  const c = useColors();
  return (
    <View
      style={{
        padding: space.lg,
        gap: space.md,
        borderRadius: radius.card - 4,
        borderCurve: 'continuous',
        backgroundColor: c.surface,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Icon name="link" size={22} color={c.tint} duo />
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="700">
            Not on Alárinà yet?
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {coordinator
              ? 'Send a link. They join once they’re set up.'
              : 'Send a link. The coordinator approves who joins.'}
          </Text>
        </View>
      </View>
      <Button
        title={busy ? 'Getting your link…' : 'Share a Link'}
        icon="share"
        disabled={busy}
        onPress={onShare}
      />
      <Pressable
        onPress={onStop}
        hitSlop={8}
        accessibilityRole="button"
        style={{ alignSelf: 'center' }}
      >
        <Text variant="footnote" weight="600" color="secondaryLabel">
          Stop links I’ve shared
        </Text>
      </Pressable>
    </View>
  );
}

/** Nobody left to add: say so warmly, show who's in, and offer the link for everyone else. */
function AllIn({
  everyone,
  coordinator,
  people,
  busy,
  onShare,
  onStop,
}: {
  everyone: boolean;
  coordinator: boolean;
  people: BringInCandidate[];
  busy: boolean;
  onShare: () => void;
  onStop: () => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <Animated.View
      entering={reduce ? undefined : FadeInDown.duration(360)}
      style={{
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.xl,
        paddingHorizontal: space.lg,
        borderRadius: radius.card,
        borderCurve: 'continuous',
        backgroundColor: c.surface,
      }}
    >
      {people.length ? (
        <View style={{ flexDirection: 'row', marginBottom: space.xs }}>
          {people.slice(0, 5).map((x, i) => (
            <Animated.View
              key={x.userId}
              entering={reduce ? undefined : FadeIn.delay(i * 60).duration(180)}
              style={{
                marginLeft: i ? -12 : 0,
                borderRadius: 26,
                borderWidth: 3,
                borderColor: c.surface,
              }}
            >
              <PersonPhoto userId={x.userId} style={{ width: 46, height: 46, borderRadius: 23 }} />
            </Animated.View>
          ))}
        </View>
      ) : (
        <Icon
          name={everyone ? 'checkCircle' : 'people'}
          size={40}
          color={everyone ? c.green : c.tint}
          duo
          bounce
        />
      )}
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text variant="title3" weight="800" align="center" style={{ fontFamily: rounded }}>
          {everyone ? 'All your friends are in' : 'No friends here yet'}
        </Text>
        <Text variant="subheadline" color="secondaryLabel" align="center" style={{ maxWidth: 290 }}>
          {coordinator
            ? 'Know someone else single? Send them a link. They join once they’re set up.'
            : 'Know someone else single? Send them a link. The coordinator approves who joins.'}
        </Text>
      </View>
      <View style={{ alignSelf: 'stretch', marginTop: space.sm }}>
        <Button
          title={busy ? 'Getting your link…' : 'Share a Link'}
          icon="share"
          disabled={busy}
          onPress={onShare}
        />
      </View>
      <Pressable onPress={onStop} hitSlop={8} accessibilityRole="button">
        <Text variant="footnote" weight="600" color="secondaryLabel">
          Stop links I’ve shared
        </Text>
      </Pressable>
    </Animated.View>
  );
}

function HeroChip({ icon, label }: { icon: IconName; label: string }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        height: 28,
        paddingHorizontal: 11,
        borderRadius: 14,
        backgroundColor: c.fill,
      }}
    >
      <Icon name={icon} size={11} color={c.tint} />
      <Text variant="caption1" weight="700" color="secondaryLabel">
        {label}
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
        accessibilityLabel={asked ? `${x.name}, asked` : `${coordinator ? 'Add' : 'Ask'} ${x.name}`}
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
          // Flat iOS-style capsule (the whole row is the button): a soft coral wash, coral label.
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
