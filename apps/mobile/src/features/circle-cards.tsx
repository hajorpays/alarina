import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { REQUIREMENT_LABELS, VISITOR_PASS_HOURS, type CircleCoverKey, type RequirementCheck, type VisitView } from '@alarina/shared';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { api, ApiError, errorMessage } from '@/lib/api';
import { showActionSheet } from '@/ui/action-sheet';
import { Button, haptic, Text } from '@/ui/primitives';
import { CircleCover, CoverChip, daysLeft } from './circle-ui';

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
            {askedAt ? `You asked ${first} for a pass` : 'No pass yet'}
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
  onPress: () => void;
}) {
  const c = useColors();
  const label = [name, `by ${owner}`, badge, status].filter(Boolean).join(', ');
  const press = () => {
    haptic.tap();
    onPress();
  };

  if (compact) {
    return (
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
          ) : (
            <View style={{ height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: c.tint, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
                {action}
              </Text>
              <Icon name="arrowRight" size={11} color="#FFFFFF" />
            </View>
          )}
        </View>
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
  cover,
  onDone,
}: {
  circleId: string;
  circleName: string;
  owner: string;
  broughtBy: string | null;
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
        { label: 'Join Quietly (No Entrance)', onPress: () => void send('yes', 'invite/accept', { quietEntrance: true }) },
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
            {broughtBy ? `For singles only. Say yes and ${ownerFirst} sees your profile and decides.` : `For singles only. ${ownerFirst} vouched for you; say yes and you're in.`}
          </Text>
        </View>
        {setup ? (
          <View style={{ gap: space.sm }}>
            <Text variant="subheadline" weight="600">
              First, add your details and a photo. Your invite will wait here.
            </Text>
            <Button size="medium" title="Finish Setting Up" icon="arrowRight" onPress={() => router.push('/onboarding/about')} />
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm, display: setup ? 'none' : 'flex' }}>
          <Button size="medium" kind="gray" title="Not now" disabled={!!busy} onPress={() => void send('no', 'invite/decline')} style={{ flex: 1 }} />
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


/** ✓ / ✗ for a circle's entry requirements (Alárinà checks; nobody sees documents). */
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
  const [view, setView] = useState<VisitView | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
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
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const until = view.pass ? new Date(view.pass.expiresAt).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' }) : null;
  const title = view.pass
    ? `Visiting until ${until}`
    : view.asked
      ? `You asked ${first}`
      : view.blocked === 'OFF'
        ? 'Members only'
        : `Look around for ${VISITOR_PASS_HOURS} hours`;
  const body = view.pass
    ? 'You see members who chose to be shown to visitors.'
    : view.asked
      ? `It shows up here if ${first} says yes.`
      : view.blocked === 'OFF'
        ? `${first} isn't taking visitors. You join through a friend inside.`
        : view.blocked === 'NOT_READY'
          ? 'Finish your profile to visit.'
          : view.blocked === 'REQUIREMENTS'
            ? 'This circle asks for a few things first.'
            : view.blocked === 'RECENT'
              ? 'One visit a month. You can visit again later.'
              : view.blocked === 'FULL'
                ? 'Visits are full for today. Try tomorrow.'
                : view.mode === 'ASK'
                  ? `${first} sees your profile and decides.`
                  : 'See members who chose to be shown to visitors.';
  return (
    <View style={{ padding: space.lg, gap: space.md, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: view.pass ? c.tintedFill : c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Icon name={view.pass ? 'clock' : view.blocked === 'OFF' ? 'lock' : 'ticket'} size={22} color={c.tint} />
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
      {view.pass ? (
        <Button size="medium" title="Browse" icon="heart" onPress={() => router.navigate({ pathname: '/discover', params: { circle: circleId } })} />
      ) : !view.asked && !view.blocked ? (
        <Button size="medium" title={busy ? '…' : view.mode === 'ASK' ? `Ask ${first} to Visit` : 'Visit for 24 Hours'} icon="ticket" disabled={busy} onPress={() => void go()} />
      ) : null}
      {error ? (
        <Text variant="footnote" style={{ color: c.red }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
