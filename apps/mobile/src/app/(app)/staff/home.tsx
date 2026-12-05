import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { isAdminRole, type OpsOverview, type Role } from '@alarina/shared';
import { AppearancePicker } from '@/features/appearance-picker';
import { useStaffAction, useStaffRoles } from '@/features/staff-ui';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { toast } from '@/ui/toast-store';

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super admin',
  OPERATIONS_ADMIN: 'Operations',
  VERIFICATION_REVIEWER: 'Verification',
  SAFETY_REVIEWER: 'Safety',
  SUPPORT_AGENT: 'Support',
  ANALYST: 'Analyst',
};

const TOOLS: { href: Href; icon: IconName; title: string; body: string; roles: Role[] }[] = [
  { href: '/staff/pauses', icon: 'pause', title: 'Pause switches', body: 'Stop one part of the app in an incident', roles: ['OPERATIONS_ADMIN', 'SUPER_ADMIN'] },
  { href: '/staff/safety', icon: 'shield', title: 'Safety review', body: 'Reports and appeals', roles: ['SAFETY_REVIEWER', 'SUPER_ADMIN'] },
  { href: '/staff/review', icon: 'checkCircle', title: 'Verification review', body: 'ID checks that need a person', roles: ['VERIFICATION_REVIEWER'] },
  { href: '/staff/support', icon: 'envelope', title: 'Support', body: 'Privacy requests and sign-outs', roles: ['SUPPORT_AGENT', 'SUPER_ADMIN'] },
  { href: '/staff/analytics', icon: 'list', title: 'Pilot analytics', body: 'Totals only, never people', roles: ['ANALYST', 'SUPER_ADMIN'] },
];

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};
const n = (x: number | undefined) => (x === undefined ? '–' : x.toLocaleString('en-NG'));
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

/**
 * Staff home (CLAUDE.md §5.4, §6.13). Operations sees the service at a glance: is everything
 * running, how busy it is, and what's waiting on staff. Totals only, never people. Everyone sees
 * the tools their roles allow; the API checks again, and every visit is logged.
 */
export default function StaffHome() {
  const c = useColors();
  const reduce = useReducedMotion();
  const { has } = useStaffRoles();
  const { me, signOut } = useSession();
  const ops = has('OPERATIONS_ADMIN', 'SUPER_ADMIN');
  const tools = TOOLS.filter((t) => has(...t.roles));
  const roles = (me?.roles ?? []).filter(isAdminRole);
  const [data, setData] = useState<OpsOverview>();
  const [loadError, setLoadError] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const { busy, run, sheet } = useStaffAction();

  const load = useCallback(async () => {
    if (!ops) return;
    try {
      setData(await api<OpsOverview>('/admin/overview'));
      setLoadError(undefined);
    } catch (e) {
      setLoadError(errorMessage(e));
    }
  }, [ops]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const runMatching = () =>
    confirm('Run matching now?', 'It normally runs on its own. This checks who fits right away and tidies up anything expired.', 'Run Now', () =>
      void run('match', async () => {
        const r = await api<{ ran: boolean; reason?: string; proposed: number; expired: number }>('/admin/matching/run', { method: 'POST' });
        haptic.success();
        toast.success(r.ran ? `Done. ${r.proposed} new, ${r.expired} expired.` : 'Matching is paused or switched off.');
        await load();
      }),
    false);

  const paused = data?.pauses.filter((p) => p.paused) ?? [];
  const first = me?.preferredName?.split(' ')[0];
  const enter = (i: number) => (reduce ? undefined : FadeInDown.delay(i * 50).duration(320));

  return (
    <RefreshScroll
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      refreshing={refreshing}
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.lg }}
    >
      {/* Who you are here */}
      <Animated.View entering={enter(0)} style={{ gap: space.sm, paddingHorizontal: space.xs }}>
        <Text weight="800" style={{ fontSize: 26, lineHeight: 31, fontFamily: rounded, letterSpacing: -0.3 }}>
          {greeting()}
          {first ? `, ${first}` : ''}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          {roles.map((r) => (
            <View key={r} style={{ height: 26, paddingHorizontal: 10, borderRadius: 13, justifyContent: 'center', backgroundColor: c.tintedFill }}>
              <Text variant="caption1" weight="700" style={{ color: c.tint }}>
                {ROLE_LABELS[r] ?? r}
              </Text>
            </View>
          ))}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 2 }}>
            <Icon name="lock" size={10} color={c.secondaryLabel} />
            <Text variant="caption1" color="secondaryLabel">
              Everything you open is logged
            </Text>
          </View>
        </View>
      </Animated.View>

      {ops ? (
        <>
          {/* Service status */}
          <Animated.View entering={enter(1)}>
            <Pressable
              onPress={() => {
                haptic.tap();
                router.push('/staff/pauses');
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({ padding: space.lg, gap: space.md, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: '#111114', opacity: pressed ? 0.92 : 1 })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: paused.length ? 'rgba(242,69,75,0.18)' : 'rgba(52,199,89,0.18)' }}>
                  <Icon name={paused.length ? 'pause' : 'checkCircle'} size={20} color={paused.length ? '#FF4F55' : '#34C759'} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="caption1" weight="700" style={{ color: 'rgba(255,255,255,0.6)', letterSpacing: 0.6 }}>
                    SERVICE STATUS
                  </Text>
                  <Text weight="800" style={{ color: '#FFFFFF', fontSize: 20, lineHeight: 25, fontFamily: rounded }}>
                    {!data ? (loadError ? 'Couldn’t check' : 'Checking…') : paused.length ? `${paused.length} part${paused.length > 1 ? 's' : ''} paused` : 'Everything is running'}
                  </Text>
                </View>
                <Icon name="chevron" size={13} color="rgba(255,255,255,0.5)" />
              </View>
              {data ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {data.pauses.map((p) => (
                    <View key={p.surface} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)' }}>
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: p.paused ? '#FF4F55' : '#34C759' }} />
                      <Text variant="caption2" weight="600" style={{ color: 'rgba(255,255,255,0.85)' }}>
                        {SHORT[p.surface] ?? p.label}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : loadError ? (
                <Text variant="footnote" style={{ color: 'rgba(255,255,255,0.7)' }}>
                  {loadError}
                </Text>
              ) : null}
              {data ? (
                <Text variant="caption1" style={{ color: 'rgba(255,255,255,0.5)' }}>
                  Checked {ago(data.checkedAt)} · pull down to refresh
                </Text>
              ) : null}
            </Pressable>
          </Animated.View>

          {/* Needs attention */}
          {data && (data.queues.reportsOpen || data.queues.verificationsToReview) ? (
            <Animated.View entering={enter(2)} style={{ flexDirection: 'row', gap: space.sm }}>
              <Attention icon="flag" value={data.queues.reportsOpen} label="Reports open" href={has('SAFETY_REVIEWER', 'SUPER_ADMIN') ? '/staff/safety' : undefined} />
              <Attention icon="checkCircle" value={data.queues.verificationsToReview} label="ID checks waiting" href={has('VERIFICATION_REVIEWER') ? '/staff/review' : undefined} />
            </Animated.View>
          ) : null}

          {/* Activity */}
          <Animated.View entering={enter(3)} style={{ gap: space.sm }}>
            <Heading>Today and this week</Heading>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <Stat icon="people" value={n(data?.people.members)} label="Members" note={data ? `+${n(data.people.newThisWeek)} this week` : undefined} />
              <Stat icon="device" value={n(data?.activity.signedInToday)} label="Used the app today" />
              <Stat icon="sparkles" value={n(data?.people.openSingles)} label="Open singles" note={data ? `${n(data.people.activeProfiles)} profiles ready` : undefined} />
              <Stat icon="bubble" value={n(data?.activity.messagesToday)} label="Messages today" />
              <Stat icon="introductions" value={n(data?.activity.introductionsWaiting)} label="Intros waiting" />
              <Stat icon="heart" value={n(data?.activity.matchesThisWeek)} label="Matches this week" note={data ? `${n(data.activity.circles)} circles` : undefined} />
            </View>
            {data?.people.suspended ? (
              <Text variant="caption1" color="secondaryLabel" style={{ paddingHorizontal: space.xs }}>
                {n(data.people.suspended)} account{data.people.suspended > 1 ? 's' : ''} suspended.
              </Text>
            ) : null}
          </Animated.View>

          {/* Quick action */}
          <Animated.View entering={enter(4)}>
            <Pressable
              onPress={runMatching}
              disabled={!!busy}
              accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, paddingLeft: space.lg, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface, opacity: busy ? 0.6 : 1 })}
            >
              <Icon name="bolt" size={20} color={c.tint} />
              <View style={{ flex: 1 }}>
                <Text variant="headline" weight="700">
                  {busy === 'match' ? 'Running…' : 'Run matching now'}
                </Text>
                <Text variant="footnote" color="secondaryLabel">
                  Normally runs on its own
                </Text>
              </View>
              <Icon name="chevron" size={13} color={c.tertiaryLabel} />
            </Pressable>
          </Animated.View>
        </>
      ) : null}

      {/* Tools */}
      {tools.length ? (
        <Animated.View entering={enter(5)} style={{ gap: space.sm }}>
          <Heading>Tools</Heading>
          <View style={{ borderRadius: radius.card - 6, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
            {tools.map((t, i) => (
              <Pressable
                key={t.title}
                onPress={() => {
                  haptic.tap();
                  router.push(t.href);
                }}
                accessibilityRole="button"
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
              >
                <Icon name={t.icon} size={20} color={c.label} />
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 62, paddingRight: space.lg, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text variant="headline" weight="700">
                      {t.title}
                    </Text>
                    <Text variant="footnote" color="secondaryLabel">
                      {t.body}
                    </Text>
                  </View>
                  <Icon name="chevron" size={13} color={c.tertiaryLabel} />
                </View>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Heading>Appearance</Heading>
        <AppearancePicker />
      </View>

      <Pressable
        onPress={() => confirm('Sign out?', '', 'Sign Out', () => void signOut())}
        accessibilityRole="button"
        style={({ pressed }) => ({ marginTop: space.sm, height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: pressed ? `${c.red}26` : `${c.red}14` })}
      >
        <Icon name="exit" size={15} color={c.red} />
        <Text variant="headline" weight="700" style={{ color: c.red }}>
          Sign out
        </Text>
      </Pressable>
      <Text variant="caption1" color="tertiaryLabel" align="center">
        Staff account · members are never shown here
      </Text>
      {sheet}
    </RefreshScroll>
  );
}

const SHORT: Record<string, string> = {
  NOMINATIONS: 'Invitations',
  INTRODUCTION_PROPOSALS: 'Introductions',
  MATCHING_ENGINE: 'Matching',
  MESSAGING: 'Messages',
  TEXT_ALERTS: 'Nudges',
};

function Heading({ children }: { children: string }) {
  return (
    <Text variant="footnote" weight="700" color="secondaryLabel" style={{ paddingHorizontal: space.xs, letterSpacing: 0.4 }}>
      {children.toUpperCase()}
    </Text>
  );
}

/** One number, big, with what it counts. */
function Stat({ icon, value, label, note }: { icon: IconName; value: string; label: string; note?: string }) {
  const c = useColors();
  return (
    <View style={{ flexBasis: '48%', flexGrow: 1, padding: space.md, gap: 6, borderRadius: radius.card - 8, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <Icon name={icon} size={16} color={c.secondaryLabel} />
      <Text weight="800" style={{ fontSize: 28, lineHeight: 32, fontFamily: rounded, fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
      <View>
        <Text variant="footnote" weight="600">
          {label}
        </Text>
        {note ? (
          <Text variant="caption1" color="secondaryLabel">
            {note}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Something waiting on staff. Opens the queue if your role can work it. */
function Attention({ icon, value, label, href }: { icon: IconName; value: number; label: string; href?: Href }) {
  const c = useColors();
  const hot = value > 0;
  return (
    <Pressable
      onPress={href ? () => (haptic.tap(), router.push(href)) : undefined}
      disabled={!href}
      accessibilityRole={href ? 'button' : 'text'}
      style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.card - 8, borderCurve: 'continuous', backgroundColor: hot ? c.tintedFill : c.surface, opacity: pressed ? 0.8 : 1 })}
    >
      <Icon name={icon} size={16} color={hot ? c.tint : c.secondaryLabel} />
      <View style={{ flex: 1 }}>
        <Text weight="800" style={{ fontSize: 20, lineHeight: 24, fontFamily: rounded, color: hot ? c.tint : c.label }}>
          {value}
        </Text>
        <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
