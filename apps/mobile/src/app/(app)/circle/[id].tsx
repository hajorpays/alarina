import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import { useScreen } from '@/lib/screen';
import Animated, { Extrapolation, FadeInDown, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NIGERIAN_STATES, type DirectoryEntry, type MembershipView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { messageFriend } from '@/lib/friend-chat';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { useLoad } from '@/lib/use-load';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm, showActionSheet } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, GlassButton, PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { DarkButton } from '@/features/immersive-profile';
import { CircleCover } from '@/features/circle-ui';
import { InviteCard, VisitCard } from '@/features/circle-cards';
import { MemberHome } from '@/features/circle-member';
import { JoinSheet } from '@/features/join-sheet';
import { setActiveCircle } from '@/features/active-circle';
import { useState } from 'react';
import { useMatchmakerMode } from '@/lib/participation';

/** One circle: what it is, how you're connected, your place in it, and the next step. */
export default function CircleDetail() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { height } = useScreen();
  const reduce = useReducedMotion();
  const coverH = Math.max(380, Math.round(height * 0.56));
  const scrollY = useSharedValue(0);
  const coverStyle = useAnimatedStyle(() => {
    const y = scrollY.get();
    return {
      transform: [
        { translateY: y > 0 ? -y * 0.45 : -y * 0.5 },
        { scale: y < 0 ? 1 + -y / coverH : 1 },
      ],
    };
  });
  const titleStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.get(), [0, coverH * 0.45], [1, 0], Extrapolation.CLAMP) }));
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.get(), [coverH - 200, coverH - 110], [0, 1], Extrapolation.CLAMP) }));
  const { data, setData, error, setError, reload, refreshing, refresh } = useLoad(async () => {
    // The circle itself comes from its own route, so a page opened from anywhere (a friend's
    // page, a link, a notification) always has its name and details.
    const [entry, network, memberships] = await Promise.all([
      api<DirectoryEntry>(`/circles/${id}/summary`),
      api<DirectoryEntry[]>('/circles/network').catch(() => [] as DirectoryEntry[]),
      api<MembershipView[]>('/circles/memberships'),
    ]);
    return {
      entry,
      known: network.find((d) => d.circleId === id),
      membership: memberships.find((m) => m.circleId === id),
    };
  });

  async function toggle(field: 'showInCircle' | 'showToVisitors' | 'spotlightOptIn' | 'inSisterCircles', value: boolean) {
    setData((d) => d && d.membership && { ...d, membership: { ...d.membership, [field]: value } });
    try {
      await api(`/circles/${id}/membership`, { method: 'PATCH', body: { [field]: value } });
      haptic.tap();
    } catch (e) {
      setError(errorMessage(e));
      await reload();
    }
  }

  async function leave() {
    try {
      await api(`/circles/${id}/leave`, { method: 'POST' });
      haptic.success();
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const [joining, setJoining] = useState(false);
  // Only singles join or visit; a recommender just looks (ADR 0048).
  const helper = useMatchmakerMode();

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="hero" />;
  const { entry, known, membership: m } = data;
  const name = entry?.name ?? m?.circleName ?? 'Circle';
  const owner = entry?.ownerName ?? m?.ownerName ?? '';
  const state = entry?.state ?? m?.state ?? null;
  const bio = entry?.bio ?? m?.bio ?? null;
  const members = entry?.membersBand ?? m?.membersBand ?? null;
  const status = entry?.yours === 'OWNER' ? 'OWNER' : m?.status === 'ACTIVE' ? 'MEMBER' : m?.status === 'REQUESTED' ? 'REQUESTED' : m?.status === 'INVITED' ? 'INVITED' : null;
  const knownLine = known?.ownerKnown ? `You know ${owner}` : known?.knownHere ? `${known.knownHere} ${known.knownHere === 1 ? 'person' : 'people'} you know ${known.knownHere === 1 ? 'is' : 'are'} here` : null;
  const browse = () => router.navigate({ pathname: '/discover', params: { circle: id } });
  const ownerFriendId = m?.ownerFriendId ?? null;
  const messageOwner = ownerFriendId ? () => void messageFriend(ownerFriendId).catch((e: unknown) => setError(errorMessage(e))) : undefined;

  const menu = () =>
    showActionSheet(name, undefined, [
      { label: 'Leave Circle', destructive: true, onPress: () => confirm(`Leave ${name}?`, 'You stop showing here and any pass ends.', 'Leave', () => void leave()) },
    ]);

  const cta =
    status === 'OWNER'
      ? {
          title: 'Manage your circle',
          icon: 'gear' as const,
          onPress: () => {
            setActiveCircle(id);
            router.replace('/circle/mine');
          },
        }
      : status === null && (entry || known) && !helper
          ? { title: 'Request to join', icon: 'personAdd' as const, onPress: () => setJoining(true) }
          : null;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {/* The cover sits behind the page and drifts slower than it (parallax). */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: coverH }, coverStyle]}>
        <CircleCover id={id} cover={entry?.cover ?? m?.cover} faces={m?.preview} faceSize={64} ringScale={1.7} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['rgba(0,0,0,0.35)', 'transparent', 'transparent', 'rgba(0,0,0,0.78)']} locations={[0, 0.25, 0.5, 1]} style={StyleSheet.absoluteFill} />
      </Animated.View>

      <RefreshScroll scrollY={scrollY} onRefresh={refresh} refreshing={refreshing} contentContainerStyle={{ paddingBottom: insets.bottom + (cta ? 120 : 50) }} showsVerticalScrollIndicator={false}>
        {/* Over the cover: status, name, owner, who you know. */}
        <Animated.View style={[{ height: coverH - SHEET_OVERLAP, justifyContent: 'flex-end', paddingHorizontal: space.xl, paddingBottom: space.xl + SHEET_OVERLAP, gap: space.sm }, titleStyle]}>
          {status ? <StatusPill status={status} /> : null}
          <Text weight="800" numberOfLines={2} style={{ color: '#FFFFFF', fontSize: 38, lineHeight: 42, letterSpacing: -1, textShadowColor: 'rgba(0,0,0,0.3)', textShadowRadius: 12 }}>
            {name}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <View style={styles.glass}>
              <Icon name="crown" size={12} color="#FFD27A" />
              <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
                Run by {owner}
              </Text>
            </View>
            {knownLine ? (
              <View style={styles.glass}>
                <Icon name="link" size={12} color="#FFFFFF" />
                <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
                  {knownLine}
                </Text>
              </View>
            ) : null}
          </View>
        </Animated.View>

        {/* The sheet. */}
        <View style={{ marginTop: -SHEET_OVERLAP, minHeight: height - coverH + SHEET_OVERLAP, paddingTop: space.xl, paddingHorizontal: space.lg, gap: space.lg, backgroundColor: c.background, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero }}>
          {status === 'MEMBER' && m ? (
            <MemberHome circleId={id} owner={owner} m={m} onBrowse={browse} onToggle={(f, v) => void toggle(f, v)} onMessageOwner={messageOwner} onError={setError} />
          ) : null}

          {error ? <Banner message={error} /> : null}

          <View style={{ gap: space.md }}>
            {status === 'MEMBER' ? (
              <Text variant="title3" weight="800">
                About
              </Text>
            ) : null}
            {bio ? (
              <Animated.View entering={reduce ? undefined : FadeInDown.delay(120).duration(400)} style={{ padding: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: c.surface, gap: space.sm }}>
                <Text variant="body" style={{ fontSize: 17, lineHeight: 25 }}>
                  “{bio}”
                </Text>
                <Text variant="footnote" weight="700" color="secondaryLabel">
                  {owner}, who runs it
                </Text>
              </Animated.View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Stat icon="peopleLine" value={members ?? '—'} label="Singles" delay={0} />
              <Stat icon="heartLine" value={entry?.matchesBand ?? '—'} label="Matches made" delay={70} />
              <Stat icon="pinLine" value={state ? NIGERIAN_STATES[state] : '—'} label="Area" delay={140} />
            </View>
          </View>

          {status === 'INVITED' && m ? (
            <InviteCard circleId={id} circleName={name} owner={owner} broughtBy={m.invite?.broughtBy ?? null} confirms={m.confirms} cover={m.cover} onDone={() => void reload()} />
          ) : status === 'REQUESTED' ? (
            <Note icon="clock" tone="orange" title="Request sent" body={`${owner} sees your profile and decides. We'll let you know.`} />
          ) : status === null && !helper ? (
            <>
              <VisitCard circleId={id} owner={owner} />
              <SectionHead icon="helpLine" title="How people join" />
              <View style={{ padding: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: c.surface }}>
                <Timeline
                  steps={[
                    { icon: 'personAdd', title: 'Ask, or a friend brings you in', body: `Request to join, or someone already here asks you in.` },
                    { icon: 'eyeLine', title: `${owner} decides`, body: 'They see your profile and decide.' },
                    { icon: 'heartLine', title: 'Meet people', body: 'Members browse everyone who chose to be shown.' },
                  ]}
                />
              </View>
            </>
          ) : null}
        </View>
      </RefreshScroll>

      {/* A glass title bar fades in once the cover scrolls away. */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 56 }, barStyle]}>
        <Glass style={{ flex: 1, borderRadius: 0, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 16 }}>
          <Text variant="headline" weight="800" numberOfLines={1} style={{ maxWidth: '62%' }}>
            {name}
          </Text>
        </Glass>
      </Animated.View>

      <View style={{ position: 'absolute', top: insets.top + space.xs, left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between' }}>
        <DarkButton icon="back" label="Back" onPress={() => router.back()} />
        {status === 'MEMBER' ? <GlassButton icon="more" label="More" onPhoto onPress={menu} /> : null}
      </View>

      {cta ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: insets.bottom + space.md }}>
          <Pressable
            onPress={() => {
              haptic.impact();
              cta.onPress();
            }}
            accessibilityRole="button"
            accessibilityLabel={cta.title}
            style={({ pressed }) => ({ borderRadius: radius.capsule, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}
          >
            <View style={{ backgroundColor: c.tint, height: 62, borderRadius: radius.capsule, flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: space.lg, gap: space.md }}>
              {status === 'MEMBER' && m?.preview.length ? (
                <View style={{ flexDirection: 'row' }}>
                  {m.preview.slice(0, 3).map((f, i) => (
                    <View key={f} style={{ marginLeft: i ? -14 : 0, width: 46, height: 46, borderRadius: 23, borderWidth: 2.5, borderColor: '#FFFFFF', overflow: 'hidden', backgroundColor: '#FFFFFF33' }}>
                      <PersonPhoto userId={f} style={{ flex: 1 }} />
                    </View>
                  ))}
                </View>
              ) : (
                <Icon name={cta.icon} size={23} color="#FFFFFF" />
              )}
              <Text variant="headline" weight="800" style={{ color: '#FFFFFF', flex: 1 }}>
                {cta.title}
              </Text>
              <Icon name="arrowRight" size={16} color="#FFFFFF" />
            </View>
          </Pressable>
        </View>
      ) : null}

      <JoinSheet
        open={joining}
        circleId={id}
        circleName={name}
        owner={owner}
        onClose={() => setJoining(false)}
        onSent={() => {
          setJoining(false);
          void reload();
        }}
      />
    </View>
  );
}

const SHEET_OVERLAP = 28;

const styles = StyleSheet.create({
  glass: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: 'rgba(18,18,22,0.42)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' },
});

/** One fact about the circle: an icon, a bold value, a small label. Flat. */
function Stat({ icon, value, label, delay }: { icon: IconName; value: string; label: string; delay: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <Animated.View
      entering={reduce ? undefined : FadeInDown.delay(delay).duration(420)}
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{ flex: 1, padding: space.md, gap: space.sm, borderRadius: 20, borderCurve: 'continuous', backgroundColor: c.surface }}
    >
      <Icon name={icon} size={18} color={c.label} weight="regular" />
      <View style={{ gap: 1 }}>
        <Text variant="headline" weight="800" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {value}
        </Text>
        <Text variant="caption1" weight="600" color="secondaryLabel" numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Animated.View>
  );
}

function SectionHead({ icon, title }: { icon: IconName; title: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.sm, marginLeft: space.xs }}>
      <Icon name={icon} size={13} color={c.secondaryLabel} />
      <Text variant="footnote" weight="800" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>
        {title}
      </Text>
    </View>
  );
}

function StatusPill({ status }: { status: 'MEMBER' | 'REQUESTED' | 'OWNER' | 'INVITED' }) {
  const map = { MEMBER: ['Joined', '#30D158'], REQUESTED: ['Waiting', '#C7C7CC'], OWNER: ['Yours', '#FF6B6F'], INVITED: ['Invited', '#FF6B6F'] } as const;
  const [label, color] = map[status];
  return (
    <View style={[styles.glass, { alignSelf: 'flex-start' }]}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text variant="footnote" weight="800" style={{ color: '#FFFFFF' }}>
        {label}
      </Text>
    </View>
  );
}

function Note({ icon, title, body, tone }: { icon: IconName; title: string; body: string; tone?: 'green' | 'orange' }) {
  const c = useColors();
  const color = tone === 'green' ? c.green : tone === 'orange' ? c.orange : c.secondaryLabel;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <View style={{ width: 28, alignItems: 'center' }}>
        <Icon name={icon} size={20} color={color} weight="regular" />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="subheadline" weight="700">
          {title}
        </Text>
        <Text variant="footnote" color="secondaryLabel">
          {body}
        </Text>
      </View>
    </View>
  );
}

function Timeline({ steps }: { steps: { icon: IconName; title: string; body: string }[] }) {
  const c = useColors();
  return (
    <View>
      {steps.map((s, i) => (
        <View key={s.title} style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ alignItems: 'center' }}>
            <View style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={s.icon} size={20} color={c.label} weight="regular" />
            </View>
            {i < steps.length - 1 ? <View style={{ width: StyleSheet.hairlineWidth * 2, flex: 1, minHeight: 14, backgroundColor: c.separator, marginVertical: 4 }} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: i < steps.length - 1 ? space.lg : 0, paddingTop: 7 }}>
            <Text variant="subheadline" weight="700">
              {s.title}
            </Text>
            <Text variant="footnote" color="secondaryLabel">
              {s.body}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

