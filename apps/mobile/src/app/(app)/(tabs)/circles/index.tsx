import { TourTarget } from '@/features/tour';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CIRCLE_OPENS_AT, VISIBILITY_LABELS, VOUCH_LABELS, type FriendRequestView, type FriendSettings, type FriendView, type JoinRequestView, type MembershipView, type MyCircleView, type OwnedCircleSummary, type OwnerMemberView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { showActionSheet } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, GlassButton, MODELS, PersonPhoto, TabHeader } from '@/ui/kit';
import { Banner, Button, EmptyState, haptic, Loading, Text } from '@/ui/primitives';
import { CircleCover, CoverChip, QuietButton, RequestCard, Segmented } from '@/features/circle-ui';
import { FriendGrid, FriendRequests } from '@/features/friends-list';
import { Heading, InboxButton, JoinedCard, WaitingRow } from '@/features/joined-circles';
import { getActiveCircle, minePath, setActiveCircle } from '@/features/active-circle';
import { CircleSwitcher } from '@/features/circle-switcher';
import { CircleTools, MemberRail } from '@/features/circle-tools';
import { shareCircleLink } from '@/features/circle-link';
import { matches, NoResults, SearchField } from '@/ui/search-field';
import { Toggle } from '@/ui/toggle';

type Tab = 'joined' | 'friends' | 'mine';
type Run = (key: string, fn: () => Promise<unknown>) => Promise<void>;


/**
 * Singles Circles (ADR 0031, 0032):
 * - Joined: invites waiting for your yes, the circles you're in (browse them freely), passes and
 *   any Spotlight offer.
 * - Friends: people you both agreed you know; add more with your friend code.
 * - Mine: your own Singles Circle, who's waiting for you, and matchmaker actions.
 */
export default function Circles() {
  const c = useColors();
  const { data, error, setError, refreshing, refresh, reload } = useLoad(async () => {
    const [owned, memberships, network, requests, settings] = await Promise.all([
      api<OwnedCircleSummary[]>('/circles/owned'),
      api<MembershipView[]>('/circles/memberships'),
      api<FriendView[]>('/circles/friends'),
      api<FriendRequestView[]>('/friends/requests'),
      api<FriendSettings>('/friends/settings'),
    ]);
    // The circle you were looking at, if it's still yours; else your first.
    const pick = owned.find((o) => o.id === getActiveCircle())?.id ?? owned[0]?.id ?? null;
    setActiveCircle(pick);
    const mine = pick ? (await api<{ circle: MyCircleView | null }>(minePath('', pick))).circle : null;
    return { owned, mine, memberships, network, requests, settings };
  });
  const [tab, setTab] = useState<Tab | null>(null);
  const [busy, setBusy] = useState<string>();

  const run: Run = async (key, fn) => {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
      haptic.success();
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  };

  if (!data && !error) return <Loading kind="circles" />;
  const mine = data?.mine ?? null;
  const joined = (data?.memberships ?? []).filter((m) => m.status === 'ACTIVE' || m.status === 'REQUESTED' || m.status === 'INVITED');
  const offers = joined.filter((m) => m.spotlightOffer || m.status === 'INVITED');
  const requests = data?.requests ?? [];
  const owned = data?.owned ?? [];
  const waitingOnYou = owned.reduce((n, o) => n + o.waiting, 0) + (mine ? mine.members.filter((x) => x.passAsked).length : 0);
  const current: Tab = tab ?? (waitingOnYou ? 'mine' : joined.length ? 'joined' : 'friends');

  return (
    <RefreshScroll onRefresh={refresh} refreshing={refreshing}
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingBottom: 130 }}
      stickyHeaderIndices={[1]}
    >
      <TourTarget id="circles.header">
      <TabHeader title="Circles" subtitle="Singles Circles, through people you know" trailing={
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <InboxButton count={offers.length} />
            <GlassButton icon="search" label="Find a circle" onPress={() => router.push('/circle/find')} />
          </View>
        } />
      </TourTarget>
      <View style={{ paddingBottom: space.md, backgroundColor: c.background }}>
        <Segmented<Tab>
          value={current}
          onChange={setTab}
          options={[
            { key: 'joined', label: 'Joined' },
            { key: 'friends', label: 'Friends', badge: requests.length || undefined },
            { key: 'mine', label: 'Mine', badge: waitingOnYou || undefined },
          ]}
        />
      </View>
      {error ? <Banner message={error} /> : null}

      <View key={current}>
        {current === 'joined' ? (
          <Joined list={joined.filter((m) => m.status !== 'INVITED')} onFriends={() => setTab('friends')} onChanged={() => void reload()} />
        ) : current === 'friends' ? (
          <Friends list={data?.network ?? []} requests={requests} share={data?.settings.shareWithFriends ?? false} busy={busy} run={run} />
        ) : (
          <Mine circle={mine} owned={owned} active={mine?.circle.id ?? null} busy={busy} run={run} onPick={(id) => {
            setActiveCircle(id);
            void reload();
          }} />
        )}
      </View>
    </RefreshScroll>
  );
}

/* ───────────────────────── Joined ───────────────────────── */

function Joined({ list, onFriends, onChanged }: { list: MembershipView[]; onFriends: () => void; onChanged: () => void }) {
  const [q, setQ] = useState('');
  const all = list.filter((m) => m.status === 'ACTIVE');
  const active = all.filter((m) => matches(`${m.circleName} ${m.ownerName}`, q));
  const pending = list.filter((m) => m.status === 'REQUESTED');

  if (!list.length) {
    return (
      <Empty
        icon="people"
        title="No Singles Circles yet"
        body="Ask to join one, or a friend inside brings you in."
        action={{ label: 'Your Friends', onPress: onFriends }}
      />
    );
  }

  return (
    <View style={{ gap: space.md }}>
      {all.length > 3 ? <SearchField value={q} onChange={setQ} placeholder="Search your circles" style={{ marginHorizontal: space.lg }} /> : null}
      {all.length && !active.length ? <NoResults query={q} /> : null}
      {active.length ? (
        <>
          <Heading title="Your circles" count={all.length} />
          <View style={{ gap: space.lg }}>
            {active.map((m, i) => (
              <JoinedCard key={m.circleId} m={m} index={i} onChanged={onChanged} />
            ))}
          </View>
        </>
      ) : null}

      {pending.length ? (
        <>
          <Heading title="Waiting" count={pending.length} />
          <View style={{ gap: space.sm }}>
            {pending.map((m) => (
              <WaitingRow key={m.circleId} m={m} />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}


/* ───────────────────────── Friends ───────────────────────── */

function Friends({ list, requests, share, busy, run }: { list: FriendView[]; requests: FriendRequestView[]; share: boolean; busy?: string; run: Run }) {
  const respond = (id: string, accept: boolean) => run(id, () => api(`/friends/requests/${id}/respond`, { method: 'POST', body: { accept } }));
  const add = () => router.push('/friends/add');
  return (
    <>
      {!list.length ? <AddFriends /> : null}

      <FriendRequests requests={requests} busy={busy} onRespond={(id, accept) => void respond(id, accept)} />

      {list.length ? (
        <FriendGrid list={list} onAdd={add} />
      ) : requests.length ? null : (
        <Empty icon="people" title="Your friends show up here" body="Share your friend code with people you know, or enter theirs. You're friends once you both agree." />
      )}

      <ShareWithFriends on={share} busy={busy === 'share'} onChange={(v) => void run('share', () => api('/friends/settings', { method: 'PUT', body: { shareWithFriends: v } }))} />

      <ExploreBanner />
    </>
  );
}

/** "Friends can see my photos and basics" (ADR 0032). Never what you're looking for. */
function ShareWithFriends({ on, busy, onChange }: { on: boolean; busy: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <Icon name="photo" size={22} color={on ? c.tint : c.secondaryLabel} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" weight="700">
          Friends can see my photos
        </Text>
        <Text variant="footnote" color="secondaryLabel">
          All of them, plus age, area, bio and interests. Your main photo shows in friend chats.
        </Text>
      </View>
      <Toggle value={on} disabled={busy} onValueChange={onChange} trackColor={{ true: c.tint }} accessibilityLabel="Friends can see my photos and basics" />
    </View>
  );
}

/** The way to add friends: your private code, or theirs. */
function AddFriends() {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push('/friends/add');
      }}
      accessibilityRole="button"
      accessibilityLabel="Add friends"
      style={({ pressed }) => ({ marginHorizontal: space.lg, marginBottom: space.sm, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.98 : 1 }] })}
    >
      <LinearGradient colors={['#FF8A6B', '#F2454B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', inset: 0 }} />
      <View style={{ position: 'absolute', right: -36, top: -36, width: 130, height: 130, borderRadius: 65, borderWidth: 16, borderColor: 'rgba(255,255,255,0.18)' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
        <Icon name="personAdd" size={25} color="#FFFFFF" />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
            Add friends
          </Text>
          <Text variant="footnote" weight="600" style={{ color: 'rgba(255,255,255,0.9)' }}>
            Share your code or enter theirs
          </Text>
        </View>
        <Icon name="chevron" size={14} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}


/** The way out to Find a Circle: a dark banner with the brand rings. */
function ExploreBanner() {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push('/circle/find');
      }}
      accessibilityRole="button"
      accessibilityLabel="Explore all circles"
      style={({ pressed }) => ({ marginHorizontal: space.lg, marginTop: space.xl, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.98 : 1 }] })}
    >
      <LinearGradient colors={['#2A2A33', '#111114']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', inset: 0 }} />
      <View style={{ position: 'absolute', right: -40, top: -50, width: 170, height: 170, borderRadius: 85, borderWidth: 20, borderColor: 'rgba(242,69,75,0.55)' }} />
      <View style={{ position: 'absolute', right: 40, bottom: -70, width: 140, height: 140, borderRadius: 70, borderWidth: 16, borderColor: 'rgba(255,255,255,0.12)' }} />
      <View style={{ padding: space.lg, gap: space.md }}>
        <Icon name="search" size={23} color="#FFFFFF" />
        <View style={{ gap: 2 }}>
          <Text variant="title3" weight="800" style={{ color: '#FFFFFF' }}>
            Explore all circles
          </Text>
          <Text variant="subheadline" style={{ color: 'rgba(255,255,255,0.75)' }}>
            See who runs what, and ask to join.
          </Text>
        </View>
        <View style={{ alignSelf: 'flex-start', height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text variant="subheadline" weight="800" style={{ color: '#111114' }}>
            Find a Circle
          </Text>
          <Icon name="arrowRight" size={12} color="#111114" />
        </View>
      </View>
    </Pressable>
  );
}

/* ───────────────────────── Mine ───────────────────────── */

/**
 * Mine, as a short dashboard: your circle, who's waiting on you (only when someone is), one row of
 * actions, and a slim "Match two members". The circle's own page holds everything else.
 */
function Mine({ circle, owned, active, busy, run, onPick }: { circle: MyCircleView | null; owned: OwnedCircleSummary[]; active: string | null; busy?: string; run: Run; onPick: (id: string) => void }) {
  if (!circle) {
    return (
      <View style={{ gap: space.lg }}>
        <StartCircle />
        <MatchBanner />
        <ActionRow actions={[ACTIONS.ask]} />
      </View>
    );
  }
  return (
    <View style={{ gap: space.lg }}>
      <CircleSwitcher circles={owned} active={active} onPick={onPick} />
      <CircleSummary circle={circle} />
      <MainActions circle={circle} />
      <Waiting circle={circle} busy={busy} run={run} />
      <MemberRail circle={circle} onOpen={() => router.push('/circle/members')} />
      <View style={{ gap: space.sm }}>
        <Text variant="footnote" weight="700" color="secondaryLabel" style={{ marginHorizontal: space.xl, letterSpacing: 0.4 }}>
          MORE WAYS TO HELP
        </Text>
        <CircleTools circle={circle} />
      </View>
    </View>
  );
}

/**
 * The two things a coordinator does most, side by side: add a friend already on Alárinà, or share
 * a link with someone who isn't. Flat and equal, so neither shouts.
 */
function MainActions({ circle }: { circle: MyCircleView }) {
  const c = useColors();
  const [sharing, setSharing] = useState(false);
  const count = circle.members.length;
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: -space.xs, gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Pressable
          onPress={() => {
            haptic.tap();
            router.push('/circle/bring');
          }}
          accessibilityRole="button"
          accessibilityLabel="Add friends to your circle"
          style={({ pressed }) => ({ flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: c.tint, opacity: pressed ? 0.85 : 1 })}
        >
          <Icon name="personAdd" size={15} color="#FFFFFF" />
          <Text variant="headline" weight="700" style={{ color: '#FFFFFF' }}>
            Add friends
          </Text>
        </Pressable>
        <Pressable
          onPress={async () => {
            if (sharing) return;
            haptic.tap();
            setSharing(true);
            await shareCircleLink(circle.circle.id);
            setSharing(false);
          }}
          accessibilityRole="button"
          accessibilityLabel="Share a link to join"
          style={({ pressed }) => ({ flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: pressed ? c.surfacePressed : c.surface, opacity: sharing ? 0.6 : 1 })}
        >
          <Icon name="link" size={15} color={c.label} />
          <Text variant="headline" weight="700">
            {sharing ? 'Getting link…' : 'Share link'}
          </Text>
        </Pressable>
      </View>
      {count < CIRCLE_OPENS_AT ? (
        <Text variant="caption1" color="secondaryLabel" align="center">
          It opens at {CIRCLE_OPENS_AT} singles · {count} in so far
        </Text>
      ) : null}
    </View>
  );
}

const ACTIONS = {
  pass: { icon: 'ticket', label: 'Give pass', colors: ['#FF8A6B', '#F2454B'], go: () => router.push({ pathname: '/circle/pick', params: { action: 'pass' } }) },
  spotlight: { icon: 'sparkles', label: 'Spotlight', colors: ['#9B7BFF', '#5B4BDB'], go: () => router.push({ pathname: '/circle/pick', params: { action: 'spotlight' } }) },
  ask: { icon: 'arrows', label: 'Ask around', colors: ['#3CCFB0', '#14907F'], go: () => router.push('/refer') },
} as const satisfies Record<string, { icon: IconName; label: string; colors: readonly [string, string]; go: () => void }>;

/** One row of small round actions. */
function ActionRow({ actions }: { actions: (typeof ACTIONS)[keyof typeof ACTIONS][] }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', justifyContent: actions.length > 1 ? 'space-between' : 'flex-start', marginHorizontal: space.xl }}>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          onPress={() => {
            haptic.tap();
            a.go();
          }}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          style={({ pressed }) => ({ alignItems: 'center', gap: 6, width: 72, transform: [{ scale: pressed ? 0.92 : 1 }] })}
        >
          <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 }}>
            <Icon name={a.icon} size={21} color={c.label} />
          </View>
          <Text variant="caption1" weight="700" numberOfLines={1}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Your circle in one compact card; tap to manage it. */
function CircleSummary({ circle }: { circle: MyCircleView }) {
  const title = circle.circle.name ?? 'My Singles Circle';
  const faces = circle.members.filter((m) => m.photoCount > 0).map((m) => m.userId);
  const shown = circle.members.filter((m) => m.ready && m.shown).length;
  const passes = circle.members.filter((m) => m.pass).length;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push('/circle/mine');
      }}
      accessibilityRole="button"
      accessibilityLabel={`Manage ${title}`}
      style={({ pressed }) => ({ marginHorizontal: space.lg, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.985 : 1 }] })}
    >
      <CircleCover id={circle.circle.id} cover={circle.circle.cover} faces={faces} faceSize={44} style={{ height: 168 }} />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.6)']} locations={[0.3, 1]} style={{ position: 'absolute', inset: 0 }} pointerEvents="none" />
      <View style={{ position: 'absolute', top: space.md, left: space.md }}>
        <CoverChip icon={circle.circle.visibility === 'PUBLIC' ? 'globe' : circle.circle.visibility === 'FRIENDS' ? 'people' : 'lock'} label={VISIBILITY_LABELS[circle.circle.visibility]} />
      </View>
      <View style={{ position: 'absolute', top: space.md, right: space.md, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(18,18,22,0.45)' }}>
        <Icon name="gear" size={14} color="#FFFFFF" />
      </View>
      <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.md, gap: 4 }}>
        <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 22, fontFamily: rounded }}>
          {title}
        </Text>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
          <StatChip value={circle.members.length} label={circle.members.length === 1 ? 'member' : 'members'} />
          <StatChip value={shown} label="shown" />
          {passes ? <StatChip value={passes} label="on a pass" /> : null}
        </View>
      </View>
    </Pressable>
  );
}

function StatChip({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingHorizontal: 11, borderRadius: 14, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' }}>
      <Text variant="footnote" weight="800" style={{ color: '#FFFFFF', lineHeight: 16, includeFontPadding: false }}>
        {value}
      </Text>
      <Text variant="caption1" weight="600" style={{ color: 'rgba(255,255,255,0.85)', lineHeight: 16, includeFontPadding: false }}>
        {label}
      </Text>
    </View>
  );
}

/** Everyone waiting on you, in one list: the first two, then "See all". Hidden when empty. */
function Waiting({ circle, busy, run }: { circle: MyCircleView; busy?: string; run: Run }) {
  const c = useColors();
  const [all, setAll] = useState(false);
  const decide = (memberId: string, body: object) => run(memberId, () => api(`/circles/mine/requests/${memberId}`, { method: 'POST', body }));
  const accept = (r: JoinRequestView) =>
    !r.broughtBy && r.relation === 'NOT_MET'
      ? void decide(r.memberId, { decision: 'APPROVE' })
      : vouchFor(r.memberId, r.name);
  const vouchFor = (memberId: string, name: string) =>
    showActionSheet(`Let ${name} in`, 'How do you know them? Others in your circle will see this.', [
      { label: VOUCH_LABELS.KNOWN_PERSONALLY, onPress: () => void decide(memberId, { decision: 'APPROVE', vouch: 'KNOWN_PERSONALLY' }) },
      { label: VOUCH_LABELS.THROUGH_FRIEND, onPress: () => void decide(memberId, { decision: 'APPROVE', vouch: 'THROUGH_FRIEND' }) },
    ]);
  const items: ReactNode[] = [
    ...circle.requests.map((r) => <RequestCard key={`j-${r.memberId}`} r={r} busy={busy === r.memberId} onAccept={() => accept(r)} onDecline={() => void decide(r.memberId, { decision: 'DECLINE' })} />),
    ...circle.members
      .filter((m) => m.passAsked)
      .map((m) => (
        <View key={`p-${m.memberId}`} style={{ paddingHorizontal: space.lg }}>
          <PassAsk m={m} busy={busy === m.memberId} onGive={() => void run(m.memberId, () => api('/circles/mine/passes', { method: 'POST', body: { memberId: m.memberId } }))} onNotNow={() => void run(m.memberId, () => api(`/circles/mine/pass-asks/${m.memberId}/dismiss`, { method: 'POST' }))} />
        </View>
      )),
    ...circle.visitRequests.map((v) => (
      <RequestCard
        key={`v-${v.id}`}
        r={{ memberId: v.id, userId: v.userId, name: v.name, note: null, requestedAt: v.createdAt, photoCount: v.person?.photoCount ?? 0, relation: null, mutualFriend: null, person: v.person, broughtBy: null, checks: v.checks }}
        busy={busy === v.id}
        acceptLabel="Give 24 hours"
        onAccept={() => void run(v.id, () => api(`/circles/mine/visit-requests/${v.id}`, { method: 'POST', body: { approve: true } }))}
        onDecline={() => void run(v.id, () => api(`/circles/mine/visit-requests/${v.id}`, { method: 'POST', body: { approve: false } }))}
      />
    )),
  ];
  if (!items.length) return null;
  const FIRST = 2;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.xl }}>
        <Text weight="700" style={{ fontSize: 20, fontFamily: rounded }}>
          Waiting for you
        </Text>
        <View style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
          <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
            {items.length}
          </Text>
        </View>
      </View>
      {all ? items : items.slice(0, FIRST)}
      {items.length > FIRST ? (
        <Pressable
          onPress={() => {
            haptic.tap();
            setAll((v) => !v);
          }}
          accessibilityRole="button"
          style={({ pressed }) => ({ alignSelf: 'center', height: 34, paddingHorizontal: 16, borderRadius: 17, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: pressed ? c.surfacePressed : c.surface })}
        >
          <Text variant="footnote" weight="700" style={{ color: c.tint }}>
            {all ? 'Show less' : `See all ${items.length}`}
          </Text>
          <View style={all ? { transform: [{ rotate: '180deg' }] } : undefined}>
            <Icon name="chevronDown" size={11} color={c.tint} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

/** "Match two members", as a slim banner rather than a hero. */
function MatchBanner() {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push('/introduce');
      }}
      accessibilityRole="button"
      accessibilityLabel="Match two members. They each say yes before anything is shared."
      style={({ pressed }) => ({ marginHorizontal: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.98 : 1 }] })}
    >
      <LinearGradient colors={['#FF7A8A', '#E0457B', '#B02E6A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', inset: 0 }} />
      <View style={{ position: 'absolute', right: -30, top: -40, width: 120, height: 120, borderRadius: 60, borderWidth: 16, borderColor: 'rgba(255,255,255,0.14)' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, paddingLeft: space.lg }}>
        <Icon name="heart" size={21} color="#FFFFFF" />
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
            Match two members
          </Text>
          <Text variant="caption1" weight="600" style={{ color: 'rgba(255,255,255,0.88)' }}>
            They each say yes first
          </Text>
        </View>
        <Icon name="arrowRight" size={18} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

function StartCircle() {
  return (
    <View style={{ marginHorizontal: space.lg }}>
      <View style={{ borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', height: 260 }}>
        <PersonPhoto local={MODELS[0]} style={{ position: 'absolute', inset: 0 }} />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.55)']} style={{ position: 'absolute', inset: 0 }} />
        <Glass onPhoto style={{ position: 'absolute', left: space.sm, right: space.sm, bottom: space.sm, borderRadius: radius.lg + 2, padding: space.lg, gap: space.sm }}>
          <Text variant="title2" weight="800" style={{ color: '#FFFFFF' }}>
            Start your Singles Circle
          </Text>
          <Text variant="subheadline" style={{ color: 'rgba(255,255,255,0.9)' }}>
            Gather your single friends so they can meet each other.
          </Text>
          <Button title="Start My Circle" icon="plus" onPress={() => router.push('/circle/mine')} />
        </Glass>
      </View>
    </View>
  );
}

/** A friend in your circle asking for a pass. "Not now" is never shown to them. */
function PassAsk({ m, busy, onGive, onNotNow }: { m: OwnerMemberView; busy: boolean; onGive: () => void; onNotNow: () => void }) {
  const c = useColors();
  return (
    <View style={{ padding: space.sm, gap: space.sm, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.xs }}>
        <View>
          {m.photoCount ? (
            <PersonPhoto userId={m.userId} style={{ width: 58, height: 58, borderRadius: 29 }} />
          ) : (
            <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: c.tintedFill, alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="title3" weight="800" style={{ color: c.tint }}>
                {m.name.charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ position: 'absolute', right: -4, bottom: -2, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, borderWidth: 2.5, borderColor: c.surface }}>
            <Icon name="ticket" size={11} color="#FFFFFF" />
          </View>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" weight="800" numberOfLines={1}>
            {m.name}
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
            {m.ready ? 'Would love a 7-day pass to meet your friends' : 'Wants a pass · needs to finish their profile'}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: 4, paddingBottom: 4 }}>
        <QuietButton label="Not now" onPress={onNotNow} disabled={busy} a11y={`Not now, ${m.name}`} />
        <QuietButton label="Give a pass" icon="ticket" accent onPress={onGive} disabled={busy || !m.ready} a11y={`Give ${m.name} a pass`} />
      </View>
    </View>
  );
}

/* ───────────────────────── Pieces ───────────────────────── */




function Empty({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: { label: string; onPress: () => void } }) {
  return <EmptyState icon={icon} title={title} message={body} action={action ? <Button size="medium" title={action.label} onPress={action.onPress} /> : undefined} />;
}
