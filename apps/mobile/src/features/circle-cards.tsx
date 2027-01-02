import { timeOfDay } from '@/lib/format';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { REQUIREMENT_LABELS, VISITOR_PASS_HOURS, type CircleCoverKey, type RequirementCheck, type VisitView, type VouchConfirm } from '@alarina/shared';
import { isPlusRequired, usePlus } from '@/lib/plus';
import { PlusSheet } from './plus-sheet';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { api, ApiError, errorMessage } from '@/lib/api';
import { showActionSheet } from '@/ui/action-sheet';
import { Button, haptic, Text } from '@/ui/primitives';
import { CircleCover, CoverChip, daysLeft } from './circle-ui';
import { JoinSheet } from './join-sheet';
import { ConfirmedLines } from './vouch-confirms';

/** "Sat, 6 Dec": when a pass ends. */
export function untilDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short' });
}

const PASS_DAYS = 7;

/**
 * No pass yet: ask the recommender for one. Once asked it just says so; a "Not now" is never
 * shown (ADR 0031), and after a few days you can ask again.
 */
export function AskPass({ circleId, owner, askedAt, onAsked }: { circleId: string; owner: string; askedAt: string | null; onAsked: () => void }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const first = owner.split(' ')[0];
  const ask = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/circles/${circleId}/pass-ask`, { method: 'POST' });
      haptic.success();
      onAsked();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ padding: space.md, gap: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: askedAt ? c.fill : c.tintedFill }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Icon name={askedAt ? 'clock' : 'ticket'} size={22} color={askedAt ? c.secondaryLabel : c.tint} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="subheadline" weight="800">
            {askedAt ? `You asked ${first} for a pass` : 'Get a pass'}
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {askedAt ? `Asked ${untilDate(askedAt)}. It shows up here when ${first} gives you one.` : `A 7-day pass lets you meet ${first}'s single friends.`}
          </Text>
        </View>
      </View>
      {askedAt ? null : <Button size="medium" title={busy ? 'Asking…' : `Ask ${first} for a Pass`} icon="ticket" disabled={busy} onPress={() => void ask()} />}
      {error ? (
        <Text variant="footnote" style={{ color: c.red }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Share of the pass still left, 0 to 1. */
function passLeft(expiresAt: string): number {
  return Math.max(0, Math.min(1, (new Date(expiresAt).getTime() - Date.now()) / (PASS_DAYS * 86_400_000)));
}

/** A pass, said plainly: who gave it, until when, and how much time is left. */
export function PassStrip({ owner, expiresAt, onBrowse }: { owner: string; expiresAt: string; onBrowse?: () => void }) {
  const c = useColors();
  const left = passLeft(expiresAt);
  return (
    <View style={{ padding: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.tintedFill, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="ticket" size={20} color={c.tint} />
        <View style={{ flex: 1 }}>
          <Text variant="subheadline" weight="700">
            {owner} gave you a pass
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            Browse until {untilDate(expiresAt)}
          </Text>
        </View>
        {onBrowse ? (
          <Pressable
            onPress={() => {
              haptic.tap();
              onBrowse();
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Browse people"
            style={({ pressed }) => ({ height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: c.tint, justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}
          >
            <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
              Browse
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: c.fill, overflow: 'hidden' }} accessibilityLabel={daysLeft(expiresAt)}>
        <View style={{ width: `${Math.max(4, left * 100)}%`, height: '100%', borderRadius: 2, backgroundColor: c.tint }} />
      </View>
    </View>
  );
}

/** Inline metrics with hairline dividers, like an App Store header. */
export function Metrics({ items }: { items: { value: string; label: string }[] }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {items.map((it, i) => (
        <View key={it.label} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? StyleSheet.hairlineWidth : 0, borderLeftColor: c.separator, gap: 2, paddingHorizontal: 4 }}>
          <Text variant="headline" weight="800" numberOfLines={1}>
            {it.value}
          </Text>
          <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
            {it.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Facts({ state, size }: { state?: string | null; size?: string | null }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      {state ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="location" size={11} color={c.secondaryLabel} />
          <Text variant="footnote" color="secondaryLabel">
            {state}
          </Text>
        </View>
      ) : null}
      {size ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="people" size={11} color={c.secondaryLabel} />
          <Text variant="footnote" color="secondaryLabel">
            {size}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * A circle as a listing: cover on top, then its name, who runs it, a line about it and the facts.
 * `compact` lays it out as a row for long lists.
 */
export function CircleCard({
  id,
  cover,
  name,
  owner,
  bio,
  state,
  size,
  badge,
  status,
  action = 'View',
  compact,
  width,
  footer,
  onPress,
}: {
  id: string;
  cover?: CircleCoverKey | null;
  name: string;
  owner: string;
  bio?: string | null;
  state?: string | null;
  size?: string | null;
  /** e.g. "You know Ngozi". */
  badge?: string | null;
  /** Your own status, e.g. "Joined" or "Applied". Replaces the action button. */
  status?: string | null;
  action?: string;
  compact?: boolean;
  width?: number;
  /** Actions under the card, e.g. Ask to join and Visit. Replaces the action button. */
  footer?: ReactNode;
  onPress: () => void;
}) {
  const c = useColors();
  const label = [name, `by ${owner}`, badge, status].filter(Boolean).join(', ');
  const press = () => {
    haptic.tap();
    onPress();
  };

  if (compact) {
    const row = (
      <Pressable
        onPress={press}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, paddingRight: space.md, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface })}
      >
        <CircleCover id={id} cover={cover} ringScale={0.45} style={{ width: 76, height: 76, borderRadius: radius.lg, borderCurve: 'continuous' }} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="headline" numberOfLines={1}>
            {name}
          </Text>
          <Text variant="footnote" color={badge ? 'tint' : 'secondaryLabel'} weight={badge ? '600' : '400'} numberOfLines={1}>
            {badge ?? `by ${owner}`}
          </Text>
          <Facts state={state} size={size} />
        </View>
        {status ? (
          <Text variant="footnote" weight="700" color="secondaryLabel">
            {status}
          </Text>
        ) : (
          <Icon name="chevron" size={13} color={c.tertiaryLabel} />
        )}
      </Pressable>
    );
    if (!footer) return row;
    return (
      <View style={{ borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface, paddingBottom: space.md, gap: space.xs }}>
        {row}
        <View style={{ paddingHorizontal: space.md }}>{footer}</View>
      </View>
    );
  }

  return (
    <Pressable
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width,
        padding: 6,
        borderRadius: radius.card,
        borderCurve: 'continuous',
        backgroundColor: c.surface,
        transform: [{ scale: pressed ? 0.98 : 1 }],
        shadowColor: '#000',
        shadowOpacity: 0.06,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        elevation: 2,
      })}
    >
      <CircleCover id={id} cover={cover} style={{ height: 150, borderRadius: radius.card - 6, borderCurve: 'continuous' }}>
        {badge ? (
          <View style={{ position: 'absolute', top: space.md, left: space.md }}>
            <CoverChip icon="link" label={badge} />
          </View>
        ) : null}
      </CircleCover>
      <View style={{ padding: space.md, gap: 4 }}>
        <Text variant="title3" weight="800" numberOfLines={1}>
          {name}
        </Text>
        <Text variant="subheadline" color="secondaryLabel" numberOfLines={1}>
          by {owner}
        </Text>
        {bio ? (
          <Text variant="footnote" color="tertiaryLabel" numberOfLines={2} style={{ marginTop: 2 }}>
            {bio}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space.sm, minHeight: 32 }}>
          <View style={{ flex: 1 }}>
            <Facts state={state} size={size} />
          </View>
          {status ? (
            <Text variant="footnote" weight="700" color="secondaryLabel">
              {status}
            </Text>
          ) : footer ? null : (
            <View style={{ height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: c.tint, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
                {action}
              </Text>
              <Icon name="arrowRight" size={11} color="#FFFFFF" />
            </View>
          )}
        </View>
        {footer && !status ? <View style={{ marginTop: space.sm }}>{footer}</View> : null}
      </View>
    </Pressable>
  );
}

/**
 * An invitation into a Singles Circle (ADR 0032). Brought in by a member: saying yes sends your
 * profile to the coordinator, who decides. Added by the coordinator: saying yes and you're in.
 * "Not now" is never shown to anyone.
 */
export function InviteCard({
  circleId,
  circleName,
  owner,
  broughtBy,
  confirms,
  cover,
  onDone,
}: {
  circleId: string;
  circleName: string;
  owner: string;
  broughtBy: string | null;
  /** What the coordinator says about you: on your card here once you say yes (ADR 0084). */
  confirms: VouchConfirm[];
  cover: CircleCoverKey | null;
  onDone: () => void;
}) {
  const c = useColors();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  // Not set up yet (invited by email, ADR 0037): finish your details and photo, then join.
  const [setup, setSetup] = useState(false);
  const ownerFirst = owner.split(' ')[0];
  const send = async (key: string, path: string, body?: object) => {
    setBusy(key);
    setError(undefined);
    try {
      await api(`/circles/${circleId}/${path}`, { method: 'POST', body });
      haptic.success();
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NOT_READY') setSetup(true);
      else setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  };
  const join = () =>
    showActionSheet(
      broughtBy ? `Say yes to ${circleName}?` : `Join ${circleName}?`,
      broughtBy ? `${ownerFirst} will see your profile and decide.` : 'New members are shown first for 3 days.',
      [
        { label: broughtBy ? 'Yes, Ask to Join' : 'Join', onPress: () => void send('yes', 'invite/accept', {}) },
        { label: 'Join Without an Announcement', onPress: () => void send('yes', 'invite/accept', { quietEntrance: true }) },
      ],
    );
  return (
    <View style={{ borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3 }}>
      <CircleCover id={circleId} cover={cover} ringScale={1} style={{ height: 112 }}>
        <View style={{ position: 'absolute', top: space.md, left: space.md }}>
          <CoverChip icon="invite" label="You're invited" tone="tint" />
        </View>
      </CircleCover>
      <View style={{ padding: space.lg, gap: space.md }}>
        <View style={{ gap: 4 }}>
          <Text variant="title3" weight="800">
            {broughtBy ? `${broughtBy} wants you in ${circleName}` : `${ownerFirst} added you to ${circleName}`}
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            {broughtBy ? `For singles only. Say yes and ${ownerFirst} sees your profile and decides.` : `For singles only. ${ownerFirst} knows you personally; say yes and you're in.`}
          </Text>
        </View>
        {confirms.length ? (
          <View style={{ gap: space.sm }}>
            <Text variant="footnote" weight="700" color="secondaryLabel">
              {`On your card here, from ${ownerFirst}`}
            </Text>
            <ConfirmedLines items={confirms} as="you" />
          </View>
        ) : null}
        {setup ? (
          <View style={{ gap: space.sm }}>
            <Text variant="subheadline" weight="600">
              First, add your details and a photo. Your invite will wait here.
            </Text>
            <Button size="medium" title="Finish Setting Up" icon="arrowRight" onPress={() => router.push('/onboarding/about')} />
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm, display: setup ? 'none' : 'flex' }}>
          <Button size="medium" kind="gray" title="Not Now" disabled={!!busy} onPress={() => void send('no', 'invite/decline')} style={{ flex: 1 }} />
          <Button size="medium" title={busy === 'yes' ? 'Joining…' : broughtBy ? 'Say Yes' : 'Join'} icon="check" disabled={!!busy} onPress={join} style={{ flex: 1.4 }} />
        </View>
        {error ? (
          <Text variant="footnote" style={{ color: c.red }}>
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const daysLabel = (d: number) => (d === 1 ? '1 day' : d === 7 ? 'a week' : `${d} days`);

/**
 * A friend offered you a pass to their circle (ADR 0049). It starts only when you say yes;
 * "Not now" is never shown to them.
 */
export function PassOfferCard({
  offerId,
  circleId,
  circleName,
  owner,
  days,
  cover,
  onDone,
}: {
  offerId: string;
  circleId: string;
  circleName: string;
  owner: string;
  days: number;
  cover: CircleCoverKey | null;
  onDone: (accepted: boolean) => void;
}) {
  const c = useColors();
  const [busy, setBusy] = useState<'yes' | 'no'>();
  const [error, setError] = useState<string>();
  const [setup, setSetup] = useState(false);
  const ownerFirst = owner.split(' ')[0];
  const send = async (accept: boolean) => {
    setBusy(accept ? 'yes' : 'no');
    setError(undefined);
    try {
      await api(`/circles/pass-offers/${offerId}/respond`, { method: 'POST', body: { accept } });
      if (accept) haptic.success();
      onDone(accept);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NOT_READY') setSetup(true);
      else setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <View style={{ borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3 }}>
      <CircleCover id={circleId} cover={cover} ringScale={1} style={{ height: 100 }}>
        <View style={{ position: 'absolute', top: space.md, left: space.md }}>
          <CoverChip icon="ticket" label={`Pass · ${daysLabel(days)}`} tone="tint" />
        </View>
      </CircleCover>
      <View style={{ padding: space.lg, gap: space.md }}>
        <View style={{ gap: 4 }}>
          <Text variant="title3" weight="800">
            {`${ownerFirst} offered you a pass to ${circleName}`}
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            {`Browse the singles there for ${daysLabel(days)}, from when you say yes.`}
          </Text>
        </View>
        {setup ? (
          <View style={{ gap: space.sm }}>
            <Text variant="subheadline" weight="600">
              First, add your details and a photo. The offer will wait here.
            </Text>
            <Button size="medium" title="Finish Setting Up" icon="arrowRight" onPress={() => router.push('/onboarding/about')} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button size="medium" kind="gray" title="Not Now" disabled={!!busy} onPress={() => void send(false)} style={{ flex: 1 }} />
            <Button size="medium" title={busy === 'yes' ? 'Starting…' : 'Start My Pass'} icon="ticket" disabled={!!busy} onPress={() => void send(true)} style={{ flex: 1.4 }} />
          </View>
        )}
        {error ? (
          <Text variant="footnote" style={{ color: c.red }}>
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** You're a member: browse everyone here in Discover, and bring friends in. */
export function MemberStrip({ circleId, onBrowse }: { circleId: string; onBrowse: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <Pressable
        onPress={() => {
          haptic.tap();
          onBrowse();
        }}
        accessibilityRole="button"
        accessibilityLabel="Browse people in this circle"
        style={({ pressed }) => ({ flex: 1.3, height: 44, borderRadius: 22, backgroundColor: c.tint, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.85 : 1 })}
      >
        <Icon name="heart" size={14} color="#FFFFFF" />
        <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>
          Browse
        </Text>
      </Pressable>
      <Pressable
        onPress={() => {
          haptic.tap();
          router.push({ pathname: '/circle/bring', params: { circleId } });
        }}
        accessibilityRole="button"
        accessibilityLabel="Bring a friend in"
        style={({ pressed }) => ({ flex: 1, height: 44, borderRadius: 22, backgroundColor: c.tintedFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.85 : 1 })}
      >
        <Icon name="personAdd" size={14} color={c.tint} />
        <Text variant="subheadline" weight="800" color="tint">
          Bring a Friend
        </Text>
      </Pressable>
    </View>
  );
}


/** ✓ / ✗ for a circle's entry requirements (MyAlárinà checks; nobody sees documents). */
export function Checks({ checks, compact }: { checks: RequirementCheck[]; compact?: boolean }) {
  const c = useColors();
  if (!checks.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {checks.map((x) => (
        <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: compact ? 24 : 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: x.ok ? `${c.green}1F` : c.fill }}>
          <Icon name={x.ok ? 'check' : 'close'} size={11} color={x.ok ? c.green : c.secondaryLabel} />
          <Text variant={compact ? 'caption1' : 'footnote'} weight="700" style={{ color: x.ok ? c.green : c.secondaryLabel }}>
            {REQUIREMENT_LABELS[x.key]}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Visiting a circle you're not in (ADR 0032): the circle's requirements, then a 24-hour pass
 * (automatic) or an ask to the coordinator. A "Not now" never shows.
 */
export function VisitCard({ circleId, owner }: { circleId: string; owner: string }) {
  const c = useColors();
  const plus = usePlus();
  const [view, setView] = useState<VisitView | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sheet, setSheet] = useState(false);
  const first = owner.split(' ')[0];
  useEffect(() => {
    let live = true;
    api<VisitView>(`/circles/${circleId}/visit`)
      .then((v) => {
        if (live) setView(v);
      })
      .catch(() => {
        if (live) setView(null);
      });
    return () => {
      live = false;
    };
  }, [circleId]);
  if (!view) return null;
  const go = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setView(await api<VisitView>(`/circles/${circleId}/visit`, { method: 'POST' }));
      haptic.success();
    } catch (e) {
      if (isPlusRequired(e)) setSheet(true);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  // Plus (ADR 0065 §2.7): longer passes, and visiting again sooner. Offered only while it applies.
  const offerPlus = !!plus?.paywall && !plus.plus;
  const sooner = view.plusSooner && offerPlus;
  const length = passLength(view.passHours);
  const until = view.pass ? (view.passHours > VISITOR_PASS_HOURS ? untilDate(view.pass.expiresAt) : timeOfDay(view.pass.expiresAt)) : null;
  // A browse pass: look through members who chose to be shown to visitors, without joining.
  // Automatic when the coordinator allows it (you meet the requirements), or by asking them.
  const title = view.pass
    ? `Browse pass · until ${until}`
    : view.asked
      ? 'Browse pass asked'
      : view.blocked === 'OFF'
        ? 'Members only for now'
        : view.mode === 'ASK'
          ? 'Ask for a browse pass'
          : `Get a ${length} browse pass`;
  const body = view.pass
    ? 'You see members who chose to be shown to visitors.'
    : view.asked
      ? `It shows up here if ${first} says yes.`
      : view.blocked === 'OFF'
        ? `${first} only lets members browse. Ask to join instead.`
        : view.blocked === 'NOT_READY'
          ? 'Finish your profile to get one.'
          : view.blocked === 'REQUIREMENTS'
            ? 'This circle asks for a few things first.'
            : view.blocked === 'RECENT'
              ? sooner
                ? 'Loved it? Go again now with Plus.'
                : 'Back for another look soon.'
              : view.blocked === 'FULL'
                ? 'Passes are full for today. Try tomorrow.'
                : view.mode === 'ASK'
                  ? `Look around for ${length.replace('-', ' ')}s without joining. ${first} decides.`
                  : `Look around for ${length.replace('-', ' ')}s without joining.`;
  return (
    <View style={{ padding: space.lg, gap: space.md, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 28, alignItems: 'center' }}>
          <Icon name={view.pass ? 'hourglass' : view.blocked === 'OFF' ? 'lockLine' : 'ticket'} size={22} color={view.blocked === 'OFF' ? c.secondaryLabel : c.label} weight="regular" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" weight="800">
            {title}
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {body}
          </Text>
        </View>
      </View>
      {!view.pass && view.blocked !== 'OFF' ? <Checks checks={view.checks} compact /> : null}
      {/* Never the main button: on this page that's Request to join. */}
      {view.pass ? (
        <Button size="medium" kind="tinted" title="Browse Now" icon="arrowRight" onPress={() => router.navigate({ pathname: '/discover', params: { circle: circleId } })} />
      ) : !view.asked && !view.blocked ? (
        <Button size="medium" kind="gray" title={busy ? '…' : view.mode === 'ASK' ? 'Ask for a Pass' : 'Get Browse Pass'} icon="ticket" disabled={busy} onPress={() => void go()} />
      ) : sooner ? (
        <Button size="medium" kind="tinted" title="Go Again with Plus" icon="sparklesLine" onPress={() => setSheet(true)} />
      ) : null}
      {offerPlus && !view.pass && !view.asked && !view.blocked ? <PlusHint onPress={() => setSheet(true)} /> : null}
      {error ? (
        <Text variant="footnote" style={{ color: c.red }}>
          {error}
        </Text>
      ) : null}
      <PlusSheet feature="PASSES" visible={sheet} onClose={() => setSheet(false)} />
    </View>
  );
}

/** "24-hour" or "3-day": how long a visitor pass lasts. */
function passLength(hours: number): string {
  return hours >= 48 && hours % 24 === 0 ? `${hours / 24}-day` : `${hours}-hour`;
}

/** The quiet Plus line under a pass you can take (ADR 0065 §2.7): coral, tappable, one line. */
function PlusHint({ onPress }: { onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="3 days with Plus" hitSlop={8} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', opacity: pressed ? 0.6 : 1 })}>
      <Icon name="sparklesLine" size={14} color={c.tint} />
      <Text variant="footnote" weight="800" style={{ color: c.tint }}>
        3 days with Plus
      </Text>
    </Pressable>
  );
}

/**
 * On a circle's card when you're not in it (single members only): ask to join, or look around for
 * 24 hours (automatic, or the coordinator decides). A "Not now" never shows: an unanswered ask
 * just reads as asked.
 */
export function JoinOrVisit({ circleId, circleName, owner, onChanged, prefetch }: { circleId: string; circleName: string; owner: string; onChanged?: () => void; /** Load where you stand first (a few cards only; long lists check on tap). */ prefetch?: boolean }) {
  const c = useColors();
  const plus = usePlus();
  const [sheet, setSheet] = useState(false);
  const [joining, setJoining] = useState(false);
  const [visit, setVisit] = useState<VisitView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!prefetch) return;
    let live = true;
    api<VisitView>(`/circles/${circleId}/visit`).then(
      (v) => live && setVisit(v),
      () => live && setVisit(null),
    );
    return () => {
      live = false;
    };
  }, [circleId, prefetch]);

  async function go() {
    setBusy(true);
    setError(undefined);
    try {
      const v = await api<VisitView>(`/circles/${circleId}/visit`, { method: 'POST' });
      setVisit(v);
      haptic.success();
      if (v.pass) router.navigate({ pathname: '/discover', params: { circle: circleId } });
    } catch (e) {
      if (isPlusRequired(e)) {
        setSheet(true);
        // Learn where they stand, so the card shows "Go again with Plus" from now on.
        void api<VisitView>(`/circles/${circleId}/visit`).then(setVisit, () => undefined);
      } else {
        setError(errorMessage(e));
        haptic.warning();
      }
    } finally {
      setBusy(false);
    }
  }

  const visitButton = !visit ? (
    prefetch ? null : <SmallAction icon="ticket" label={busy ? '…' : 'Browse pass'} disabled={busy} onPress={() => void go()} />
  ) : visit.blocked === 'OFF' ? null : visit.pass ? (
    <SmallAction icon="heart" label="Browse" onPress={() => router.navigate({ pathname: '/discover', params: { circle: circleId } })} />
  ) : visit.asked ? (
    <SmallAction icon="clock" label="Pass asked" disabled />
  ) : visit.plusSooner && plus?.paywall && !plus.plus ? (
    <SmallAction icon="sparklesLine" label="Go again" onPress={() => setSheet(true)} />
  ) : visit.blocked ? (
    <SmallAction icon="ticket" label="Browse pass" disabled />
  ) : (
    <SmallAction icon="ticket" label={busy ? '…' : visit.mode === 'ASK' ? 'Ask for pass' : 'Browse pass'} disabled={busy} onPress={() => void go()} />
  );
  const note = visit?.blocked === 'NOT_READY' ? 'Finish your profile to get a browse pass.' : visit?.blocked === 'REQUIREMENTS' ? 'This circle asks for a few things first.' : visit?.blocked === 'RECENT' ? (visit.plusSooner && plus?.paywall && !plus.plus ? 'Go again now with Plus.' : 'Back for another look soon.') : visit && !visit.blocked && !visit.pass && visit.passHours > VISITOR_PASS_HOURS ? 'Your browse pass lasts 3 days.' : visit?.blocked === 'FULL' ? 'Passes are full today.' : visit?.asked ? `It shows here if ${owner} says yes.` : null;

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <SmallAction primary icon="personAdd" label="Ask to join" onPress={() => setJoining(true)} />
        {visitButton}
      </View>
      {note || error ? (
        <Text variant="caption1" style={{ color: error ? c.red : c.secondaryLabel }}>
          {error ?? note}
        </Text>
      ) : null}
      <PlusSheet feature="PASSES" visible={sheet} onClose={() => setSheet(false)} />
      <JoinSheet
        open={joining}
        circleId={circleId}
        circleName={circleName}
        owner={owner}
        onClose={() => setJoining(false)}
        onSent={() => {
          setJoining(false);
          onChanged?.();
        }}
      />
    </View>
  );
}

function SmallAction({ icon, label, onPress, primary, disabled }: { icon: IconName; label: string; onPress?: () => void; primary?: boolean; disabled?: boolean }) {
  const c = useColors();
  const fg = primary ? '#FFFFFF' : disabled ? c.secondaryLabel : c.label;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress?.();
      }}
      disabled={disabled || !onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ flex: 1, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: primary ? c.tint : c.fill, opacity: pressed ? 0.85 : 1 })}
    >
      <Icon name={icon} size={14} color={fg} />
      <Text variant="subheadline" weight="700" numberOfLines={1} style={{ color: fg }}>
        {label}
      </Text>
    </Pressable>
  );
}
