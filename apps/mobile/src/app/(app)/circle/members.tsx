import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type { MyCircleView, OwnerMemberView, RemoveReason } from '@alarina/shared';
import { minePath } from '@/features/active-circle';
import { MemberSheet, type MemberActions } from '@/features/member-sheet';
import { RemoveSheet } from '@/features/remove-sheet';
import { FULL_SCREEN_TIP } from '@/features/circle-people';
import { takeMemberOptions } from '@/lib/member-options';
import { CoachTip, tipSeen } from '@/ui/coach-tip';
import { PillButton } from '@/ui/pill-button';
import { prefs } from '@/lib/storage';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Button, EmptyState, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';
import { matches, NoResults, SearchField } from '@/ui/search-field';

const VIEW_KEY = 'alarina.members.view.v1';

type Filter = 'all' | 'pass' | 'shown' | 'unfinished';
const FILTERS: { key: Filter; label: string; test: (m: OwnerMemberView) => boolean }[] = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'pass', label: 'On a pass', test: (m) => !!m.pass },
  { key: 'shown', label: 'Shown', test: (m) => m.shown },
  { key: 'unfinished', label: 'Unfinished', test: (m) => !m.ready },
];

/** Everyone in the circle you're looking at, as photo tiles. Tap one for everything you can do. */
export default function Members() {
  const c = useColors();
  const reduce = useReducedMotion();
  const { data, setData, error, refreshing, refresh, reload } = useLoad(() =>
    api<{ circle: MyCircleView | null }>(minePath()).then((r) => r.circle),
  );
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<OwnerMemberView | null>(null);
  const [tipped, setTipped] = useState(false);
  const [removing, setRemoving] = useState<OwnerMemberView | null>(null);
  // Tiles or a list, remembered on this phone. Long-press either to start removing (iOS-style).
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    void prefs
      .get(VIEW_KEY)
      .then((v) => (v === 'list' || v === 'grid') && setView(v))
      .catch(() => undefined);
  }, []);
  const switchView = (v: 'grid' | 'list') => {
    haptic.tap();
    setView(v);
    void prefs.set(VIEW_KEY, v).catch(() => undefined);
  };
  const startEditing = () => {
    if (editing) return;
    haptic.impact();
    setEditing(true);
  };

  /** A member with a profile opens full screen; anyone else (not set up yet) opens their options. */
  function tap(m: OwnerMemberView) {
    if (!m.person) return setOpen(m);
    haptic.tap();
    tipSeen(FULL_SCREEN_TIP);
    setTipped(true);
    router.push({ pathname: '/circle/people', params: { mine: '1', circleId: data?.circle.id, start: m.userId } });
  }

  // Back from full screen with "Member Options": open them here, where they live.
  useFocusEffect(
    useCallback(() => {
      const id = takeMemberOptions();
      const m = id ? data?.members.find((x) => x.userId === id) : undefined;
      if (m) setOpen(m);
    }, [data]),
  );

  async function run(fn: () => Promise<MyCircleView>, done?: string) {
    try {
      setData(await fn());
      if (done) toast.success(done);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  const actions: MemberActions = {
    givePass: (m) =>
      void run(
        () => api('/circles/mine/passes', { method: 'POST', body: { memberId: m.memberId } }),
        `${m.name.split(' ')[0]} can browse your circle for 7 days.`,
      ),
    endPass: (m) =>
      void run(
        () => api(`/circles/mine/passes/${m.pass!.id}`, { method: 'DELETE' }),
        'Pass ended.',
      ),
    withdrawSpotlight: (m) =>
      void run(
        () => api(`/circles/mine/spotlights/${m.spotlight!.id}`, { method: 'DELETE' }),
        'Spotlight withdrawn.',
      ),
    spotlight: (m) =>
      void run(
        () => api('/circles/mine/spotlights', { method: 'POST', body: { memberId: m.memberId } }),
        `We've asked ${m.name.split(' ')[0]}. Nothing is sent unless they agree.`,
      ),
    askRemove: (m) => setRemoving(m),
  };
  const remove = (m: OwnerMemberView, reason: RemoveReason, note?: string) =>
    void (async () => {
      try {
        const next = await api<MyCircleView | null>(`/circles/mine/members/${m.memberId}`, {
          method: 'DELETE',
          body: { reason, note },
        });
        // That was the last person: a circle never exists without people (ADR 0036).
        if (!next || next.circle.id !== data?.circle.id) {
          toast.success(
            `${m.name.split(' ')[0]} was removed. The circle has closed. You can start a new one anytime.`,
          );
          router.back();
          return;
        }
        setData(next);
        toast.success(`${m.name.split(' ')[0]} was removed.`);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    })();

  if (data === undefined)
    return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="members" />;
  const all = data?.members ?? [];
  // Passes only matter when members can't browse freely; otherwise hide that filter.
  const browse = data?.circle.membersBrowse ?? true;
  const filters = FILTERS.filter((f) => !(browse && f.key === 'pass' && !all.some((m) => m.pass)));
  const list = all
    .filter(FILTERS.find((f) => f.key === filter)!.test)
    .filter((m) => matches(m.name, q));

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: data?.circle.name ?? 'Members' }} />
      <RefreshScroll
        onRefresh={refresh}
        refreshing={refreshing}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: 60 }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
            marginHorizontal: space.xl,
            marginTop: space.md,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text weight="800" style={{ fontSize: 30, lineHeight: 36, fontFamily: rounded }}>
              {all.length} {all.length === 1 ? 'member' : 'members'}
            </Text>
            <Text variant="footnote" color="secondaryLabel">
              {editing ? 'Tap − to remove someone' : 'Tap to see full screen · hold to remove'}
            </Text>
          </View>
          {editing ? (
            <PillButton title="Done" tone="gray" size="medium" onPress={() => setEditing(false)} />
          ) : (
            <PillButton title="Add" icon="plus" size="medium" accessibilityLabel="Add friends" onPress={() => router.push('/circle/bring')} />
          )}
        </View>

        {all.length ? (
          <SearchField
            value={q}
            onChange={setQ}
            placeholder="Search members"
            style={{ marginHorizontal: space.lg, marginTop: space.lg }}
          />
        ) : null}
        <View
          style={{
            backgroundColor: c.background,
            paddingVertical: space.md,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: space.sm, paddingLeft: space.lg, paddingRight: space.sm }}
          >
            {filters.map((f) => {
              const on = f.key === filter;
              const n = all.filter(f.test).length;
              return (
                <Pressable
                  key={f.key}
                  onPress={() => {
                    haptic.tap();
                    setFilter(f.key);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => ({
                    height: 36,
                    paddingHorizontal: 14,
                    borderRadius: 18,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: on ? c.label : c.surface,
                    transform: [{ scale: pressed ? 0.95 : 1 }],
                  })}
                >
                  <Text
                    variant="subheadline"
                    weight="700"
                    style={{ color: on ? c.background : c.label }}
                  >
                    {f.label}
                  </Text>
                  <Text
                    variant="caption1"
                    weight="800"
                    style={{ color: on ? c.background : c.secondaryLabel, opacity: 0.8 }}
                  >
                    {n}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <ViewToggle
            view={view}
            onChange={switchView}
            onFull={
              all.some((m) => m.person)
                ? () => {
                    haptic.tap();
                    router.push({ pathname: '/circle/people', params: { mine: '1', circleId: data?.circle.id } });
                  }
                : undefined
            }
          />
        </View>

        {list.some((m) => m.person) && !editing ? (
          <View style={{ marginHorizontal: space.lg }}>
            <CoachTip id={FULL_SCREEN_TIP} icon="expand" text="Tap anyone to see them full screen. Swipe for the next." show={!tipped} />
          </View>
        ) : null}
        {list.length ? (
          view === 'grid' ? (
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: space.md,
                paddingHorizontal: space.lg,
              }}
            >
              {list.map((m, i) => (
                <Animated.View
                  key={m.memberId}
                  entering={reduce ? undefined : FadeInDown.delay(35 * i).duration(320)}
                  style={{ width: '47.5%' }}
                >
                  <Wiggle on={editing} index={i}>
                    <MemberCard
                      m={m}
                      editing={editing}
                      onPress={() => (editing ? undefined : tap(m))}
                      onLongPress={startEditing}
                    />
                    {editing ? <RemoveBadge name={m.name} onPress={() => setRemoving(m)} /> : null}
                  </Wiggle>
                </Animated.View>
              ))}
            </View>
          ) : (
            <View
              style={{
                marginHorizontal: space.lg,
                borderRadius: radius.card - 6,
                borderCurve: 'continuous',
                backgroundColor: c.surface,
                overflow: 'hidden',
              }}
            >
              {list.map((m, i) => (
                <MemberRow
                  key={m.memberId}
                  m={m}
                  top={i === 0}
                  editing={editing}
                  onPress={() => (editing ? undefined : tap(m))}
                  onLongPress={startEditing}
                  onRemove={() => setRemoving(m)}
                />
              ))}
            </View>
          )
        ) : q.trim() ? (
          <NoResults query={q} />
        ) : (
          <EmptyState
            icon={all.length ? 'search' : 'people'}
            title={all.length ? 'Try another filter' : 'Ready for its first member'}
            message={all.length ? 'Everyone else is a tap away.' : 'Add a single friend to get it going.'}
            action={
              all.length ? undefined : (
                <Button
                  size="medium"
                  title="Add Friends"
                  icon="personAdd"
                  onPress={() => router.push('/circle/bring')}
                />
              )
            }
          />
        )}
      </RefreshScroll>
      <MemberSheet
        member={open}
        actions={actions}
        membersBrowse={browse}
        onClose={() => setOpen(null)}
      />
      <RemoveSheet
        key={removing?.memberId ?? 'none'}
        member={removing}
        onClose={() => setRemoving(null)}
        onRemove={(m, reason, note) => {
          setRemoving(null);
          remove(m, reason, note);
        }}
      />
    </View>
  );
}

const status = (m: OwnerMemberView) =>
  m.ready
    ? m.pass
      ? 'Browsing on a pass'
      : m.shown
        ? 'Shown in circle'
        : 'Hidden'
    : 'Profile unfinished';

/** Tiles or list, like a file browser's view switch. */
function ViewToggle({
  view,
  onChange,
  onFull,
}: {
  view: 'grid' | 'list';
  onChange: (v: 'grid' | 'list') => void;
  /** Look through members one at a time, full screen. */
  onFull?: () => void;
}) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        marginRight: space.lg,
        padding: 3,
        borderRadius: 18,
        backgroundColor: c.surface,
      }}
    >
      {(['grid', 'list'] as const).map((v) => {
        const on = v === view;
        return (
          <Pressable
            key={v}
            onPress={() => onChange(v)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={v === 'grid' ? 'Show as tiles' : 'Show as a list'}
            style={{
              width: 34,
              height: 30,
              borderRadius: 15,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? c.label : 'transparent',
            }}
          >
            <Icon name={v} size={13} color={on ? c.background : c.secondaryLabel} />
          </Pressable>
        );
      })}
      {onFull ? (
        <Pressable
          onPress={onFull}
          accessibilityRole="button"
          accessibilityLabel="Full screen"
          style={({ pressed }) => ({
            width: 34,
            height: 30,
            borderRadius: 15,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.5 : 1,
          })}
        >
          <Icon name="expand" size={13} color={c.secondaryLabel} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The iOS "jiggle" while removing: a small, steady rock, each tile slightly out of step. */
function Wiggle({
  on,
  index,
  children,
}: {
  on: boolean;
  index: number;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const r = useSharedValue(0);
  useEffect(() => {
    if (!on || reduce) {
      r.set(withTiming(0, { duration: 120 }));
      return;
    }
    const d = 120 + (index % 3) * 12;
    r.set(
      withRepeat(
        withSequence(
          withTiming(-1.4, { duration: d, easing: Easing.inOut(Easing.sin) }),
          withTiming(1.4, { duration: d, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      ),
    );
  }, [on, reduce, index, r]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get()}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

function RemoveBadge({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={`Remove ${name}`}
      style={{
        position: 'absolute',
        top: -7,
        left: -7,
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#E5383E',
        borderWidth: 2.5,
        borderColor: '#FFFFFF',
      }}
    >
      <Icon name="minus" size={12} color="#FFFFFF" />
    </Pressable>
  );
}

function MemberRow({
  m,
  top,
  editing,
  onPress,
  onLongPress,
  onRemove,
}: {
  m: OwnerMemberView;
  top: boolean;
  editing: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onRemove: () => void;
}) {
  const c = useColors();
  const first = m.name.split(' ')[0]!;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${m.name}, ${status(m)}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingLeft: space.md,
        backgroundColor: pressed && !editing ? c.surfacePressed : 'transparent',
      })}
    >
      {editing ? (
        <Pressable
          onPress={onRemove}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${m.name}`}
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#E5383E',
          }}
        >
          <Icon name="minus" size={11} color="#FFFFFF" />
        </Pressable>
      ) : null}
      <View
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#F2454B',
        }}
      >
        <Text weight="800" style={{ color: '#FFFFFF', fontSize: 18 }}>
          {first.charAt(0).toUpperCase()}
        </Text>
        {m.photoCount ? (
          <PersonPhoto
            userId={m.userId}
            style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]}
          />
        ) : null}
      </View>
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 66,
          paddingRight: space.md,
          borderTopWidth: top ? 0 : StyleSheet.hairlineWidth,
          borderTopColor: c.separator,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text variant="headline" weight="700" numberOfLines={1}>
            {m.name}
            {m.person?.age ? (
              <Text
                variant="headline"
                weight="400"
                color="secondaryLabel"
              >{`  ${m.person.age}`}</Text>
            ) : null}
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
            {status(m)}
          </Text>
        </View>
        {!editing ? <Icon name="chevron" size={12} color={c.tertiaryLabel} /> : null}
      </View>
    </Pressable>
  );
}

function MemberCard({
  m,
  editing,
  onPress,
  onLongPress,
}: {
  m: OwnerMemberView;
  editing: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const c = useColors();
  const first = m.name.split(' ')[0];
  const tags: { icon: IconName; color: string }[] = [
    ...(m.pass ? [{ icon: 'ticket' as const, color: '#F2454B' }] : []),
    ...(m.spotlightPending ? [{ icon: 'sparkles' as const, color: '#F2454B' }] : []),
    ...(!m.shown ? [{ icon: 'eyeSlash' as const, color: '#5E5E66' }] : []),
  ];
  return (
    <Pressable
      onPress={() => {
        if (editing) return;
        haptic.tap();
        onPress();
      }}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${m.name}${m.pass ? ', on a pass' : ''}${m.ready ? '' : ', profile unfinished'}`}
      accessibilityHint={editing ? undefined : 'Hold to remove members'}
      style={({ pressed }) => ({
        aspectRatio: 0.78,
        borderRadius: radius.card - 2,
        borderCurve: 'continuous',
        overflow: 'hidden',
        backgroundColor: c.surface,
        transform: [{ scale: pressed && !editing ? 0.97 : 1 }],
      })}
    >
      {m.photoCount ? (
        <PersonPhoto userId={m.userId} style={StyleSheet.absoluteFill} />
      ) : (
        <LinearGradient
          colors={['#F2454B', '#F2454B']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
        >
          <Text
            weight="800"
            style={{ color: '#FFFFFF', fontSize: 54, lineHeight: 60, fontFamily: rounded }}
          >
            {first.charAt(0).toUpperCase()}
          </Text>
        </LinearGradient>
      )}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.7)']}
        locations={[0.45, 1]}
        style={StyleSheet.absoluteFill}
      />
      {tags.length ? (
        <View style={{ position: 'absolute', top: 10, right: 10, flexDirection: 'row', gap: 4 }}>
          {tags.map((t) => (
            <View
              key={t.icon}
              style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: t.color,
                borderWidth: 2,
                borderColor: 'rgba(255,255,255,0.85)',
              }}
            >
              <Icon name={t.icon} size={10} color="#FFFFFF" />
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12, gap: 2 }}>
        <Text variant="headline" weight="800" numberOfLines={1} style={{ color: '#FFFFFF' }}>
          {first}
          {m.person?.age ? (
            <Text
              variant="headline"
              weight="500"
              style={{ color: 'rgba(255,255,255,0.85)' }}
            >{`  ${m.person.age}`}</Text>
          ) : null}
        </Text>
        <Text
          variant="caption1"
          weight="600"
          numberOfLines={1}
          style={{ color: 'rgba(255,255,255,0.85)' }}
        >
          {status(m)}
        </Text>
      </View>
    </Pressable>
  );
}
