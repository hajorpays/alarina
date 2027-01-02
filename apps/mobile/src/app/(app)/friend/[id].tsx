import { confirm, showActionSheet } from '@/ui/action-sheet';
import { toast } from '@/ui/toast-store';
import { reportPerson } from '@/features/report-person';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NIGERIAN_STATES, type DiscoverView, type FriendCircle, type FriendView, type MyCircleView, type PersonCard } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { messageFriend } from '@/lib/friend-chat';
import { minePath } from '@/features/active-circle';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { nameAge, rememberPeople } from '@/lib/people';
import { useLoad } from '@/lib/use-load';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { GlassButton, PersonPhoto } from '@/ui/kit';
import { Banner, Button, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { CircleCover } from '@/features/circle-ui';
import { AskPass, InviteCard, JoinOrVisit, PassOfferCard, untilDate } from '@/features/circle-cards';
import { FriendAvatar, howLabel } from '@/features/friend-ui';
import { ImmersiveProfile } from '@/features/immersive-profile';

/**
 * A friend (ADR 0031): who they are and their single friends. The people in their circle only
 * show while you hold their pass (the same rule as Discover); otherwise this says how to get in.
 */
export default function Friend() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload, refreshing, refresh } = useLoad(async () => {
    const [friend, mine] = await Promise.all([api<FriendView>(`/circles/friends/${id}`), api<{ circle: MyCircleView | null }>(minePath()).then((r) => r.circle)]);
    // A member (or pass holder) can browse; the same rule as Discover.
    const view = friend.circle?.pass || friend.circle?.yours === 'MEMBER' ? await api<DiscoverView>(`/discover?circle=${friend.circle.id}`) : null;
    const browse = !!view && view.circleId === friend.circle?.id;
    const people = browse ? view.cards : [];
    rememberPeople(people);
    const inMine = !!mine && [...mine.members, ...mine.requests].some((m) => m.userId === friend.userId);
    return { friend, people, browse, mine, inMine };
  });
  const [chatError, setChatError] = useState<string | null>(null);
  async function message() {
    setChatError(null);
    try {
      haptic.tap();
      await messageFriend(id);
    } catch (e) {
      setChatError(errorMessage(e));
    }
  }

  if (!data) {
    return error ? (
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + space.lg, backgroundColor: c.background }}>
        <Stack.Screen options={{ headerShown: false }} />
        <ErrorState message={error} onRetry={reload} />
        <Button kind="plain" title="Go Back" onPress={() => router.back()} />
      </View>
    ) : (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <Loading kind="friend" />
      </>
    );
  }
  const { friend: f, people, browse, mine, inMine } = data;
  const circle = f.circle;
  const hero = 230 + insets.top;
  const first = f.name.split(' ')[0];
  const since = new Date(f.since).toLocaleDateString('en-NG', { month: 'short', year: 'numeric' });
  const how = howLabel(f).split(' · ')[0];
  const addable = !!mine && !inMine;

  // One dark primary action, and at most one quiet secondary one. Joining and visiting live on
  // each circle's card, since a friend can run several.
  const actions = (
    <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg }}>
      <ActionButton primary icon="bubble" label="Message" onPress={() => void message()} />
      {addable ? <ActionButton icon="personAdd" label="Add to Circle" onPress={() => router.push('/circle/bring')} /> : null}
    </View>
  );

  const about = (
    <AboutCard
      bio={f.profile?.bio ?? null}
      interests={f.profile?.interests ?? []}
      facts={[
        { icon: 'people', label: how },
        { icon: 'calendar', label: `Friends since ${since}` },
      ]}
    />
  );

  const statusOf = (k: FriendCircle) =>
    k.yours === 'MEMBER'
      ? k.pass
        ? `You're in · pass until ${untilDate(k.pass.expiresAt)}`
        : "You're in"
      : k.yours === 'REQUESTED'
        ? `Request sent · ${first} decides`
        : k.yours === 'INVITED'
          ? "You're invited"
          : k.pass
            ? `Your pass · until ${untilDate(k.pass.expiresAt)}`
            : f.canJoin
            ? `Run by ${first}`
            : `Run by ${first} for single friends`;

  const circleSection = f.circles.length ? (
    <View style={{ gap: space.md }}>
      <SectionTitle icon="people" title={f.circles.length > 1 ? `Circles ${first} runs · ${f.circles.length}` : `Circle ${first} runs`} />
      {f.circles.map((k) => (
        <View key={k.id} style={{ gap: space.md }}>
          <CircleCard circle={k} owner={f} status={statusOf(k)}>
            {!k.yours && f.canJoin && !k.passOffer ? <JoinOrVisit prefetch circleId={k.id} circleName={k.name} owner={first} onChanged={() => void reload()} /> : null}
          </CircleCard>
          {k.passOffer ? (
            <PassOfferCard
              offerId={k.passOffer.id}
              circleId={k.id}
              circleName={k.name}
              owner={f.name}
              days={k.passOffer.days}
              cover={k.cover}
              onDone={(yes) => (yes ? router.push('/discover') : void reload())}
            />
          ) : k.yours === 'INVITED' ? (
            <InviteCard circleId={k.id} circleName={k.name} owner={f.name} broughtBy={null} confirms={k.confirms} cover={k.cover} onDone={() => void reload()} />
          ) : k.yours === 'MEMBER' && k.id === circle?.id && !browse ? (
            <AskPass circleId={k.id} owner={f.name} askedAt={k.passAskedAt} onAsked={() => void reload()} />
          ) : null}
        </View>
      ))}
      {browse ? (
        <View style={{ gap: space.md }}>
          <Text variant="title3" weight="800">
            {people.length ? `New faces · ${people.length}` : 'New faces'}
          </Text>
          {people.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              {people.map((p) => (
                <PersonTile key={p.userId} p={p} />
              ))}
            </View>
          ) : (
            <Text variant="subheadline" color="secondaryLabel">
              {`You've seen everyone for now. New people appear as ${first}'s friends join.`}
            </Text>
          )}
        </View>
      ) : null}
    </View>
  ) : null;

  // ADR 0064: vouch for a friend. Offered for every friend alike, so it never says who is looking.
  const vouch = f.recommend ? (
    <Pressable
      onPress={f.recommend === 'SENT' ? undefined : () => router.push(f.recommend === 'CAN' ? { pathname: '/friend/recommend', params: { id: f.userId, name: first } } : '/recommender')}
      disabled={f.recommend === 'SENT'}
      accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 22, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface })}
    >
      <Icon name={f.recommend === 'SENT' ? 'checkCircle' : 'shield'} size={20} color={c.tint} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" weight="700">
          {f.recommend === 'SENT' ? `You recommended ${first}` : `Recommend ${first}`}
        </Text>
        <Text variant="footnote" color="secondaryLabel">
          {f.recommend === 'SENT'
            ? 'Thanks for vouching.'
            : f.recommend === 'CAN'
              ? 'Vouch for them so they can start meeting people.'
              : 'Become a recommender to vouch for friends.'}
        </Text>
      </View>
      {f.recommend === 'SENT' ? null : <Icon name="chevron" size={13} color={c.tertiaryLabel} />}
    </Pressable>
  ) : null;

  const body = (
    <View style={{ gap: space.xl }}>
      {chatError ? <Banner inline message={chatError} /> : null}
      {circleSection}
      {vouch}
      {f.profile?.bio || f.profile?.interests.length || f.circles.length ? <SectionTitle icon="person" title={`About ${first}`} /> : null}
      {about}
      {addable && f.circles.some((k) => k.yours !== 'MEMBER') ? (
        <Pressable
          onPress={() => router.push('/circle/bring')}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 22, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface })}
        >
          <Icon name="personAdd" size={17} color={c.label} />
          <Text variant="headline" weight="700" style={{ flex: 1 }}>
            {`Add ${first} to ${mine?.circle.name ?? 'your circle'}`}
          </Text>
          <Icon name="chevron" size={13} color={c.tertiaryLabel} />
        </Pressable>
      ) : null}
    </View>
  );

  // Report a friend (ADR 0053): private, and they're never told who.
  const more = () =>
    showActionSheet(first, undefined, [
      {
        label: 'Remove Friend',
        onPress: () =>
          confirm(`Remove ${first} as a friend?`, `${first} isn’t told. You can add each other again anytime.`, 'Remove', () =>
            void api(`/friends/${f.userId}`, { method: 'DELETE' })
              .then(() => router.back())
              .catch((e: unknown) => toast.error(errorMessage(e))),
          ),
      },
      { label: `Report ${first}`, destructive: true, onPress: () => reportPerson(first, f.userId, (blocked) => blocked && router.back()) },
    ]);

  // A friend who shares their photos opens full screen, then settles into their page (ADR 0032).
  if (f.profile && f.photo) {
    const pf = f.profile;
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <ImmersiveProfile
          userId={f.userId}
          photos={Array.from({ length: Math.max(1, pf.photoCount) }, (_, i) => i)}
          name={first}
          age={pf.age}
          location={pf.location}
          badge={how}
          onClose={() => router.back()}
          onMore={more}
          moreLabel={f.circles.length ? (f.circles.length > 1 ? `See ${f.circles.length} circles` : 'See circle') : undefined}
          actions={actions}
        >
          {body}
          <Text variant="footnote" color="tertiaryLabel" align="center">
            Shared with friends. Please don&apos;t screenshot or pass on.
          </Text>
        </ImmersiveProfile>
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentContainerStyle={{ paddingBottom: insets.bottom + 120 }} showsVerticalScrollIndicator={false}>
        {circle ? (
          <CircleCover id={circle.id} cover={circle.cover} ringScale={1.4} style={{ height: hero }} />
        ) : (
          <View style={{ height: hero, backgroundColor: '#1C1C20' }} />
        )}

        <View style={{ alignItems: 'center', marginTop: -54, paddingHorizontal: space.xl, gap: 4 }}>
          <View style={{ borderRadius: 60, borderWidth: 4, borderColor: c.background }}>
            <FriendAvatar f={f} size={104} />
          </View>
          <Text variant="title1" weight="800" align="center" style={{ marginTop: space.sm }}>
            {f.name}
          </Text>
          {/* Why there's no profile here: sharing with friends is the friend's own choice, off by default. */}
          {!f.profile ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.xs, height: 28, paddingHorizontal: 12, borderRadius: 14, backgroundColor: c.fill }}>
              <Icon name="lock" size={11} color={c.secondaryLabel} />
              <Text variant="footnote" weight="600" color="secondaryLabel">
                {`${first} keeps their profile private`}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: space.lg, marginTop: space.xl }}>{body}</View>
        {!f.circles.length ? (
          <Text variant="subheadline" color="secondaryLabel" align="center" style={{ marginTop: space.xl, paddingHorizontal: space.xl }}>
            {`${first} hasn't started a circle yet.`}
          </Text>
        ) : null}
      </RefreshScroll>

      <View style={{ position: 'absolute', top: insets.top + space.sm, left: space.lg }}>
        <GlassButton icon="back" label="Back" onPhoto onPress={() => router.back()} />
      </View>
      <View style={{ position: 'absolute', top: insets.top + space.sm, right: space.lg }}>
        <GlassButton icon="more" label="More" onPhoto onPress={more} />
      </View>

      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: space.md, paddingBottom: insets.bottom + space.md, backgroundColor: c.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
        {actions}
      </View>
    </View>
  );
}

/** A heading that separates the circles a friend runs from who they are. */
function SectionTitle({ icon, title }: { icon: IconName; title: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: -space.xs }}>
      <Icon name={icon} size={16} color={c.secondaryLabel} />
      <Text variant="title3" weight="800">
        {title}
      </Text>
    </View>
  );
}

/** A big, flat action: dark when primary, a quiet surface otherwise. */
function ActionButton({ icon, label, onPress, primary, disabled }: { icon: IconName; label: string; onPress?: () => void; primary?: boolean; disabled?: boolean }) {
  const c = useColors();
  const fg = primary ? c.background : disabled ? c.secondaryLabel : c.label;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress?.();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        height: 56,
        borderRadius: 28,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.sm,
        paddingHorizontal: space.md,
        backgroundColor: primary ? c.label : c.surface,
        borderWidth: primary ? 0 : StyleSheet.hairlineWidth,
        borderColor: c.separator,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Icon name={icon} size={17} color={fg} />
      <Text variant="headline" weight="700" numberOfLines={1} style={{ color: fg, flexShrink: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Who they are, in one card: their words, what they're into, and how you know each other. */
function AboutCard({ bio, interests, facts }: { bio: string | null; interests: string[]; facts: { icon: IconName; label: string }[] }) {
  const c = useColors();
  return (
    <View style={{ padding: space.lg, gap: space.lg, borderRadius: 26, borderCurve: 'continuous', backgroundColor: c.surface }}>
      {bio ? (
        <Text variant="body" weight="500" style={{ fontSize: 20, lineHeight: 28 }}>
          {bio}
        </Text>
      ) : null}
      {interests.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {interests.map((i) => (
            <View key={i} style={{ height: 32, paddingHorizontal: 13, borderRadius: 16, justifyContent: 'center', backgroundColor: c.fill }}>
              <Text variant="subheadline" weight="600">
                {i}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {bio || interests.length ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.separator }} /> : null}
      <View style={{ flexDirection: 'row', gap: space.md }}>
        {facts.map((f) => (
          <View key={f.label} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name={f.icon} size={18} color={c.label} />
            <Text variant="footnote" weight="600" color="secondaryLabel" style={{ flex: 1 }} numberOfLines={2}>
              {f.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Their circle: the cover, its name and size, and where you stand with it. Tap to open. */
function CircleCard({ circle, owner, status, children }: { circle: FriendCircle; owner: FriendView; status: string; children?: ReactNode }) {
  const c = useColors();
  const meta = [circle.state ? NIGERIAN_STATES[circle.state] : null, circle.membersBand ? `${circle.membersBand} singles` : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/circle/[id]', params: { id: circle.id } })}
      accessibilityRole="button"
      accessibilityLabel={`Open ${circle.name}`}
      style={({ pressed }) => ({ borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface, transform: [{ scale: pressed ? 0.985 : 1 }] })}
    >
      <View style={{ height: 170 }}>
        <CircleCover id={circle.id} cover={circle.cover} ringScale={0.8} style={{ position: 'absolute', inset: 0 }} />
        <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.32)' }} />
        <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.md, gap: 2 }}>
          {/* Whose circle it is, at a glance. */}
          <View style={{ alignSelf: 'flex-start', marginBottom: 6, borderRadius: 22, borderWidth: 2, borderColor: '#FFFFFF' }}>
            <FriendAvatar f={owner} size={38} />
          </View>
          <Text variant="title3" weight="800" numberOfLines={1} style={{ color: '#FFFFFF' }}>
            {circle.name}
          </Text>
          {meta ? (
            <Text variant="footnote" weight="600" style={{ color: 'rgba(255,255,255,0.85)' }}>
              {meta}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={{ padding: space.lg, gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Text variant="subheadline" color="secondaryLabel" style={{ flex: 1 }}>
            {status}
          </Text>
          <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
            Open
          </Text>
          <Icon name="chevron" size={13} color={c.tint} />
        </View>
        {children}
      </View>
    </Pressable>
  );
}

/** One single friend: photo, name and age, where they are and the recommender's vouch. */
function PersonTile({ p }: { p: PersonCard }) {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push({ pathname: '/person/[id]', params: { id: p.userId, from: 'discover' } });
      }}
      accessibilityRole="button"
      accessibilityLabel={`${nameAge(p)}${p.location ? `, ${p.location}` : ''}`}
      style={({ pressed }) => ({ width: '47.5%', aspectRatio: 0.74, borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      <PersonPhoto userId={p.userId} style={{ position: 'absolute', inset: 0 }} />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.65)']} locations={[0.45, 1]} style={{ position: 'absolute', inset: 0 }} />
      <View style={{ position: 'absolute', left: space.md, right: space.md, bottom: space.md, gap: 2 }}>
        <Text variant="headline" weight="800" numberOfLines={1} style={{ color: '#FFFFFF' }}>
          {nameAge(p)}
        </Text>
        {p.location ? (
          <Text variant="caption1" weight="600" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)' }}>
            {p.location}
          </Text>
        ) : null}
      </View>
      {p.intention ? (
        <View style={{ position: 'absolute', top: space.sm, left: space.sm, maxWidth: '85%', paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}>
          <Text variant="caption2" weight="700" numberOfLines={1} style={{ color: '#FFFFFF' }}>
            {p.intention}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

