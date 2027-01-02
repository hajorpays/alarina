import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { VOUCH_CONFIRMS, type FriendRequestView, type IncomingPassOffer, type MembershipView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { showActionSheet } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Banner, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { untilDate } from '@/features/circle-cards';
import { RequestList } from '@/features/friend-requests';
import { CircleCover, QuietButton } from '@/features/circle-ui';
import { DUR, exitMs, stagger } from '@/ui/motion';

type Filter = 'all' | 'friends' | 'invites' | 'passes' | 'spotlight';
const AMBER = '#F08A24';
const VIOLET = '#6A55E8';

/** Circles inbox: invites into a circle, passes friends offered you, and Spotlight offers, each waiting for your yes. */
export default function CircleInbox() {
  const c = useColors();
  const { data: loaded, error, refresh, refreshing, reload } = useLoad(() =>
    Promise.all([api<MembershipView[]>('/circles/memberships'), api<IncomingPassOffer[]>('/circles/pass-offers'), api<FriendRequestView[]>('/friends/requests')]),
  );
  // "See all" on Circles opens straight on friend requests.
  const { filter: start } = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<Filter>(start === 'friends' ? 'friends' : 'all');
  const [busy, setBusy] = useState<string>();
  const [answered, setAnswered] = useState<string[]>([]);
  if (!loaded) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const [data, passes, allRequests] = loaded;
  const requests = allRequests.filter((r) => !answered.includes(r.id));
  const invites = data.filter((m) => m.status === 'INVITED');
  const offers = data.filter((m) => m.spotlightOffer);
  const total = requests.length + invites.length + offers.length + passes.length;
  const kinds = [requests.length, invites.length, passes.length, offers.length].filter(Boolean).length;
  const done = () => void reload();

  async function respond(id: string, accept: boolean) {
    setBusy(id);
    try {
      await api(`/friends/requests/${id}/respond`, { method: 'POST', body: { accept } });
      setAnswered((a) => [...a, id]);
    } catch (e) {
      haptic.warning();
      showActionSheet('That didn’t go through', errorMessage(e), [{ label: 'OK', onPress: () => undefined }]);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ paddingBottom: 80, gap: space.sm }}>
      {error ? <Banner message={error} /> : null}

      {total ? (
        <>
          <View style={{ marginHorizontal: space.xl, marginTop: space.sm, marginBottom: space.xs }}>
            <Text weight="800" style={{ fontSize: 24, fontFamily: rounded }}>
              {total} waiting for your yes
            </Text>
            <Text variant="footnote" color="secondaryLabel">
              Nothing happens until you say so.
            </Text>
          </View>
          {kinds > 1 ? (
            <View style={{ flexDirection: 'row', gap: 6, marginHorizontal: space.lg, marginBottom: space.xs }}>
              <FilterChip label="All" count={total} on={filter === 'all'} onPress={() => setFilter('all')} />
              {requests.length ? <FilterChip label="Friends" count={requests.length} on={filter === 'friends'} onPress={() => setFilter('friends')} /> : null}
              {invites.length ? <FilterChip label="Invites" count={invites.length} on={filter === 'invites'} onPress={() => setFilter('invites')} /> : null}
              {passes.length ? <FilterChip label="Passes" count={passes.length} on={filter === 'passes'} onPress={() => setFilter('passes')} /> : null}
              {offers.length ? <FilterChip label="Spotlight" count={offers.length} on={filter === 'spotlight'} onPress={() => setFilter('spotlight')} /> : null}
            </View>
          ) : null}
          {(filter === 'all' || filter === 'friends') && requests.length ? (
            <View style={{ marginBottom: space.xs }}>
              <RequestList requests={requests} busy={busy} onRespond={(id, accept) => void respond(id, accept)} />
            </View>
          ) : null}
          {filter === 'all' || filter === 'invites' ? invites.map((m, i) => <InviteItem key={m.circleId} m={m} index={i} onDone={done} />) : null}
          {filter === 'all' || filter === 'passes' ? passes.map((o, i) => <PassItem key={o.id} o={o} index={invites.length + i} onDone={done} />) : null}
          {filter === 'all' || filter === 'spotlight' ? offers.map((m, i) => <SpotlightItem key={m.spotlightOffer!.id} m={m} index={invites.length + passes.length + i} onDone={done} />) : null}
        </>
      ) : (
        <CaughtUp />
      )}
    </RefreshScroll>
  );
}

function FilterChip({ label, count, on, onPress }: { label: string; count: number; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={({ pressed }) => ({ height: 34, paddingHorizontal: 14, borderRadius: 17, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: on ? c.label : pressed ? c.fillStrong : c.surface })}
    >
      <Text variant="footnote" weight="700" style={{ color: on ? c.background : c.label }}>
        {label}
      </Text>
      <Text variant="caption1" weight="700" style={{ color: on ? c.background : c.secondaryLabel, opacity: 0.8 }}>
        {count}
      </Text>
    </Pressable>
  );
}

/** One inbox entry: the circle's cover as a thumb, a badge for the kind, two calm answers. */
function Item({
  m,
  index,
  badge,
  accent,
  title,
  subtitle,
  meta,
  onOpen,
  error,
  children,
}: {
  m: Pick<MembershipView, 'circleId' | 'cover'>;
  index: number;
  badge: IconName;
  accent: string;
  title: string;
  subtitle: string;
  meta?: string;
  onOpen?: () => void;
  error?: string;
  children: ReactNode;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <Animated.View
      entering={reduce ? undefined : FadeInDown.delay(stagger(index)).duration(340)}
      exiting={reduce ? undefined : FadeOut.duration(exitMs(DUR.fast))}
      layout={reduce ? undefined : LinearTransition.duration(200)}
      style={{ marginHorizontal: space.lg, padding: space.md, gap: space.md, borderRadius: radius.card - 2, borderCurve: 'continuous', backgroundColor: c.surface }}
    >
      <Pressable onPress={onOpen} disabled={!onOpen} accessibilityRole={onOpen ? 'button' : undefined} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.7 : 1 })}>
        <View>
          <CircleCover id={m.circleId} cover={m.cover} ringScale={0.25} style={{ width: 56, height: 56, borderRadius: 18 }} />
          <View style={{ position: 'absolute', right: -5, bottom: -5, width: 24, height: 24, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: c.surface, backgroundColor: accent }}>
            <Icon name={badge} size={10} color="#FFFFFF" />
          </View>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight="700" numberOfLines={2} style={{ fontSize: 16, lineHeight: 21, fontFamily: rounded }}>
            {title}
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
            {subtitle}
          </Text>
          {meta ? (
            <Text variant="caption1" weight="600" style={{ color: accent }}>
              {meta}
            </Text>
          ) : null}
        </View>
        {onOpen ? <Icon name="chevron" size={12} color={c.tertiaryLabel} /> : null}
      </Pressable>
      <View style={{ flexDirection: 'row', gap: space.sm }}>{children}</View>
      {error ? (
        <Text variant="footnote" style={{ color: c.red }}>
          {error}
        </Text>
      ) : null}
    </Animated.View>
  );
}

function useAction(onDone: () => void) {
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
      haptic.success();
      onDone();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(undefined);
    }
  };
  return { busy, error, run };
}

/** "Not now" is never shown to anyone (ADR 0032). */
function InviteItem({ m, index, onDone }: { m: MembershipView; index: number; onDone: () => void }) {
  const c = useColors();
  const { busy, error, run } = useAction(onDone);
  const broughtBy = m.invite?.broughtBy ?? null;
  const owner = m.ownerName.split(' ')[0];
  const send = (key: string, path: string, body?: object) => run(key, () => api(`/circles/${m.circleId}/${path}`, { method: 'POST', body }));
  const join = () =>
    showActionSheet(broughtBy ? `Say yes to ${m.circleName}?` : `Join ${m.circleName}?`, broughtBy ? `${owner} will see your profile and decide.` : m.confirms.length ? `${owner} vouches for you on your card there: ${m.confirms.map((k) => VOUCH_CONFIRMS[k].you.replace(/^(You|They)/, (x) => x.toLowerCase())).join(', ')}.` : 'New members are shown first for 3 days.', [
      { label: broughtBy ? 'Yes, Ask to Join' : 'Join', onPress: () => void send('yes', 'invite/accept', {}) },
      { label: 'Join Without an Announcement', onPress: () => void send('yes', 'invite/accept', { quietEntrance: true }) },
    ]);
  return (
    <Item
      m={m}
      index={index}
      badge="personAdd"
      accent={c.tint}
      title={broughtBy ? `${broughtBy} wants you in ${m.circleName}` : `${owner} added you to ${m.circleName}`}
      subtitle={broughtBy ? `Say yes and ${owner} decides.` : `${owner} knows you personally.`}
      onOpen={() => router.push({ pathname: '/circle/[id]', params: { id: m.circleId } })}
      error={error}
    >
      <QuietButton label="Not Now" disabled={!!busy} onPress={() => void send('no', 'invite/decline')} />
      <QuietButton label={busy === 'yes' ? 'Joining…' : broughtBy ? 'Say Yes' : 'Join'} icon="check" accent disabled={!!busy} onPress={join} />
    </Item>
  );
}

const daysLabel = (d: number) => (d === 1 ? '1 day' : d === 7 ? 'a week' : `${d} days`);

/** A friend offered you a pass to their circle (ADR 0049). "Not now" is never shown to them. */
function PassItem({ o, index, onDone }: { o: IncomingPassOffer; index: number; onDone: () => void }) {
  const { busy, error, run } = useAction(onDone);
  const respond = (accept: boolean) =>
    run(accept ? 'yes' : 'no', async () => {
      await api(`/circles/pass-offers/${o.id}/respond`, { method: 'POST', body: { accept } });
      if (accept) router.push('/discover');
    });
  return (
    <Item
      m={o}
      index={index}
      badge="ticket"
      accent={AMBER}
      title={`${o.ownerName.split(' ')[0]} offered you a pass to ${o.circleName}`}
      subtitle={`Browse the singles there for ${daysLabel(o.days)}, from when you say yes.`}
      meta={`Offer ends ${untilDate(o.expiresAt)}`}
      error={error}
    >
      <QuietButton label="Not Now" disabled={!!busy} onPress={() => void respond(false)} />
      <QuietButton label={busy === 'yes' ? 'Starting…' : 'Start My Pass'} icon="ticket" accent disabled={!!busy} onPress={() => void respond(true)} />
    </Item>
  );
}

function SpotlightItem({ m, index, onDone }: { m: MembershipView; index: number; onDone: () => void }) {
  const { busy, error, run } = useAction(onDone);
  const id = m.spotlightOffer!.id;
  return (
    <Item
      m={m}
      index={index}
      badge="sparkles"
      accent={VIOLET}
      title={`${m.ownerName.split(' ')[0]} wants to Spotlight you`}
      subtitle={`Your card goes to up to 10 people in ${m.circleName} who fit you, as an Interested. Only if you say yes.`}
      meta={`Ends ${untilDate(m.spotlightOffer!.expiresAt)}`}
      error={error}
    >
      <QuietButton label="Not Now" disabled={!!busy} onPress={() => void run('off', () => api(`/circles/spotlights/${id}/decline`, { method: 'POST' }))} />
      <Pressable
        onPress={() => {
          haptic.tap();
          void run('on', () => api(`/circles/spotlights/${id}/accept`, { method: 'POST' }));
        }}
        disabled={!!busy}
        accessibilityRole="button"
        style={({ pressed }) => ({ flex: 1, height: 40, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: pressed ? `${VIOLET}33` : `${VIOLET}1F`, opacity: busy ? 0.5 : 1 })}
      >
        <Icon name="sparkles" size={12} color={VIOLET} />
        <Text variant="subheadline" weight="700" style={{ color: VIOLET }}>
          {busy === 'on' ? 'Sending…' : 'Spotlight Me'}
        </Text>
      </Pressable>
    </Item>
  );
}

function CaughtUp() {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', paddingTop: 80, paddingHorizontal: space.xxl, gap: space.md }}>
      <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: c.tintedFill }} />
        <View style={{ position: 'absolute', width: 84, height: 84, borderRadius: 42, backgroundColor: `${c.tint}26` }} />
        <View style={{ width: 54, height: 54, borderRadius: 27, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: c.tint }]} />
          <Icon name="check" size={22} color="#FFFFFF" />
        </View>
      </View>
      <Text weight="800" align="center" style={{ fontSize: 22, fontFamily: rounded }}>
        All caught up
      </Text>
      <Text variant="subheadline" color="secondaryLabel" align="center">
        Circle invites, passes and Spotlight offers land here.
      </Text>
    </View>
  );
}
