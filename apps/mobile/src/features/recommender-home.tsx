import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { VISIBILITY_LABELS, type FriendView, type OwnedCircleSummary } from '@alarina/shared';
import { api } from '@/lib/api';
import { greeting } from '@/lib/format';
import { useScreen } from '@/lib/screen';
import { useLoad } from '@/lib/use-load';
import { FoundingHero } from '@/features/founding';
import { setActiveCircle } from '@/features/active-circle';
import { CircleCover } from '@/features/circle-ui';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { MODELS, PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { useSession } from '@/lib/session';
import { TourTarget } from '@/features/tour';

/**
 * Discover for someone who isn't single (ADR 0048): they're here for their friends, so there's
 * nobody to browse and nobody browses them. A small dashboard: how their circles are doing, the
 * things they do most, and their circles as cards.
 */
/** Counts "open this circle" requests, so the Circles tab acts on each one once. */
let opened = 0;

export function RecommenderHome({ founding }: { founding?: boolean }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const { data } = useLoad(async () => {
    const [owned, friends] = await Promise.all([api<OwnedCircleSummary[]>('/circles/owned'), api<FriendView[]>('/circles/friends')]);
    return { owned, friends };
  });
  const { me } = useSession();
  const owned = data?.owned ?? [];
  const friends = data?.friends ?? [];
  const singles = owned.reduce((n, k) => n + k.members, 0);
  const waiting = owned.reduce((n, k) => n + k.waiting, 0);
  const hello = greeting();

  const go = (to: '/friends/add' | '/profile' | '/introduce' | '/refer' | '/circles') => {
    haptic.tap();
    router.push(to);
  };
  // "Start" always means a new circle: the form to name it and pick friends, never one you run.
  const start = () => {
    haptic.tap();
    router.push({ pathname: '/circle/mine', params: { new: '1' } });
  };
  const open = (id: string) => {
    haptic.tap();
    setActiveCircle(id);
    // Its details, under Circles › Mine (editing is one tap further, from there).
    router.navigate({ pathname: '/circles', params: { tab: 'mine', at: String(++opened) } });
  };
  // Straight to who's waiting: Circles › your circle, where the requests are.
  const waitingFor = () => {
    haptic.tap();
    const first = owned.find((k) => k.waiting > 0);
    if (first) setActiveCircle(first.id);
    router.navigate({ pathname: '/circles', params: { tab: 'mine', at: String(++opened) } });
  };
  // The summary card opens Circles › Mine (Add friends already has its own quick action).
  const mine = () => {
    router.navigate({ pathname: '/circles', params: { tab: 'mine', at: String(++opened) } });
  };
  const enter = (i: number) => (reduce ? undefined : FadeInDown.delay(60 * i).duration(380));

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 140, gap: space.xl }} showsVerticalScrollIndicator={false}>
      {/* Hello (or, while circles come first, the one thing that matters: filling theirs. ADR 0083) */}
      {founding ? <FoundingHero helper /> : <Animated.View entering={enter(0)} style={{ paddingHorizontal: space.xl, gap: 4 }}>
        <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
          {`${hello.local} · ${hello.en}`}
        </Text>
        <Text weight="800" style={{ fontFamily: rounded, fontSize: 30, lineHeight: 35, letterSpacing: -0.6 }}>
          {me?.preferredName ? `${me.preferredName.split(' ')[0]}, who’s next?` : 'Who’s next?'}
        </Text>
      </Animated.View>}

      {/* How it's going: faces and a sentence, not a row of numbers */}
      <Animated.View entering={enter(1)} style={{ paddingHorizontal: space.lg }}>
        <TourTarget id="discover.pulse">
        {founding && !waiting ? null : <Pulse friends={friends} singles={singles} circles={owned.length} waiting={waiting} loaded={!!data} onOpen={mine} onWaiting={waitingFor} />}
        </TourTarget>
      </Animated.View>

      {/* The things they do most */}
      <Animated.View entering={enter(2)} style={{ gap: space.sm }}>
        <Section title="Quick actions" />
        <TourTarget id="discover.quick">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
          <Action icon="personAdd" title="Add friends" body="Share your code" onPress={() => go('/friends/add')} />
          <Action icon="heartOutline" title="Match Two" body={owned.length ? 'From your circle' : 'Start a circle first'} disabled={!owned.length} onPress={() => go('/introduce')} />
          <Action icon="chatsOutline" title="Ask around" body={friends.some((f) => f.circles.length) ? 'Another matchmaker' : 'Add a matchmaker friend'} onPress={() => go('/refer')} />
          <Action icon="plus" title="New circle" body="Name it, pick friends" onPress={start} />
        </View>
        </TourTarget>
      </Animated.View>

      {/* Their circles */}
      <Animated.View entering={enter(3)} style={{ gap: space.sm }}>
        <Section title={owned.length > 1 ? 'Your circles' : 'Your circle'} action={owned.length ? { label: 'See All', onPress: () => go('/circles') } : undefined} />
        {owned.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
            {owned.map((k) => (
              <CircleTile key={k.id} k={k} onPress={() => open(k.id)} />
            ))}
            <NewTile onPress={start} />
          </ScrollView>
        ) : data && !founding ? (
          <StartCard onPress={start} />
        ) : null}
      </Animated.View>

      <Pressable onPress={() => go('/profile')} accessibilityRole="button" style={{ alignSelf: 'center', padding: space.md }}>
        <Text variant="footnote" color="secondaryLabel">
          Single now? Change it in <Text variant="footnote" weight="700" style={{ color: c.tint }}>You</Text>.
        </Text>
      </Pressable>
    </ScrollView>
  );
}

function Section({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl }}>
      <Text weight="700" style={{ flex: 1, fontSize: 20, fontFamily: rounded }}>
        {title}
      </Text>
      {action ? (
        <Pressable onPress={action.onPress} hitSlop={8} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, opacity: pressed ? 0.6 : 1 })}>
          <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
            {action.label}
          </Text>
          <Icon name="chevron" size={11} color={c.tint} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * The top of the page: your friends' faces, one plain sentence about your circles, and, when
 * someone is waiting on you, one coral line to act on. Never a grid of numbers.
 */
function Pulse({
  friends,
  singles,
  circles,
  waiting,
  loaded,
  onOpen,
  onWaiting,
}: {
  friends: FriendView[];
  singles: number;
  circles: number;
  waiting: number;
  loaded: boolean;
  /** Opens Circles › Mine. */
  onOpen: () => void;
  onWaiting: () => void;
}) {
  const c = useColors();
  const faces = [...friends.filter((f) => f.photo), ...friends.filter((f) => !f.photo)].slice(0, 5);
  const more = friends.length - faces.length;
  const line = !loaded
    ? ' '
    : circles
      ? `${singles} ${singles === 1 ? 'single' : 'singles'} in your ${circles === 1 ? 'circle' : `${circles} circles`}`
      : 'Start a circle when you’re ready';
  return (
    <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
      <Pressable
        onPress={() => {
          haptic.tap();
          onOpen();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${line}. ${friends.length} ${friends.length === 1 ? 'friend' : 'friends'}. Open your circles`}
        style={({ pressed }) => ({ padding: space.lg, gap: space.md, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {faces.map((f, i) => (
            <View key={f.userId} style={{ marginLeft: i ? -12 : 0, zIndex: 10 - i, width: 46, height: 46, borderRadius: 23, borderWidth: 3, borderColor: c.surface, overflow: 'hidden' }}>
              {f.photo ? (
                <PersonPhoto userId={f.userId} style={{ width: '100%', height: '100%' }} />
              ) : (
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tintedFill }}>
                  <Text variant="subheadline" weight="800" style={{ color: c.tint }}>
                    {f.name.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
            </View>
          ))}
          {more > 0 ? (
            <View style={{ marginLeft: -12, width: 46, height: 46, borderRadius: 23, borderWidth: 3, borderColor: c.surface, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fillStrong }}>
              <Text variant="caption1" weight="800">{`+${more}`}</Text>
            </View>
          ) : null}
          <View style={{ marginLeft: faces.length ? 6 : 0, width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="plus" size={16} color={c.tint} />
          </View>
        </View>
        <View style={{ gap: 2 }}>
          <Text weight="800" style={{ fontFamily: rounded, fontSize: 22, lineHeight: 27, letterSpacing: -0.3 }}>
            {line}
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            {loaded ? `${friends.length} ${friends.length === 1 ? 'friend' : 'friends'} on MyAlárinà · You help, you don’t date` : ' '}
          </Text>
        </View>
      </Pressable>
      {waiting > 0 ? (
        <Pressable
          onPress={() => {
            haptic.tap();
            onWaiting();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${waiting} waiting for you. Review`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: c.tint, opacity: pressed ? 0.85 : 1 })}
        >
          <Icon name="bellBadge" size={17} color="#FFFFFF" />
          <Text variant="body" weight="700" style={{ flex: 1, color: '#FFFFFF' }}>
            {waiting === 1 ? '1 person is waiting for you' : `${waiting} people are waiting for you`}
          </Text>
          <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>
            Review
          </Text>
          <Icon name="chevron" size={11} color="#FFFFFF" />
        </Pressable>
      ) : loaded && circles ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
          <Icon name="checkCircle" size={16} color={c.green} />
          <Text variant="subheadline" weight="600" color="secondaryLabel">
            All caught up. Lovely work!
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** One quick action: an SF Symbol, a name and a short line, on a plain tile. */
function Action({ icon, title, body, onPress, disabled }: { icon: IconName; title: string; body: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  const { width } = useScreen();
  const w = (width - space.lg * 2 - space.sm) / 2;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      style={({ pressed }) => ({ width: w, minHeight: 112, padding: space.lg, gap: space.sm, justifyContent: 'space-between', borderRadius: 22, borderCurve: 'continuous', opacity: disabled ? 0.5 : 1, backgroundColor: pressed ? c.surfacePressed : c.surface, transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      <Icon name={icon} size={24} color={c.tint} weight="regular" />
      <View style={{ gap: 1 }}>
        <Text variant="headline" weight="800" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
          {body}
        </Text>
      </View>
    </Pressable>
  );
}

/** A circle as a card: its cover, name, who can see it and how many are in. */
function CircleTile({ k, onPress }: { k: OwnedCircleSummary; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open ${k.name}`}
      style={({ pressed }) => ({ width: 236, height: 168, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      <CircleCover id={k.id} cover={k.cover} ringScale={0.9} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.65)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      {k.waiting ? (
        <View style={{ position: 'absolute', top: space.md, right: space.md, minWidth: 26, height: 26, paddingHorizontal: 8, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
          <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
            {k.waiting}
          </Text>
        </View>
      ) : null}
      <View style={{ position: 'absolute', left: space.md, right: space.md, bottom: space.md, gap: 2 }}>
        <Text variant="headline" weight="800" numberOfLines={1} style={{ color: '#FFFFFF' }}>
          {k.name}
        </Text>
        <Text variant="caption1" weight="600" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)' }}>
          {`${VISIBILITY_LABELS[k.visibility]} · ${k.members} ${k.members === 1 ? 'member' : 'members'}`}
        </Text>
      </View>
    </Pressable>
  );
}

function NewTile({ onPress }: { onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Start a new circle"
      style={({ pressed }) => ({ width: 120, height: 168, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.separator, alignItems: 'center', justifyContent: 'center', gap: space.sm, backgroundColor: pressed ? c.surfacePressed : c.surface })}
    >
      <Icon name="plus" size={24} color={c.tint} />
      <Text variant="footnote" weight="800">
        New circle
      </Text>
    </Pressable>
  );
}

/** Nobody's circle yet: one inviting card with a real photo (models, not members). */
function StartCard({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Start a circle" style={({ pressed }) => ({ marginHorizontal: space.lg, height: 220, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <PersonPhoto local={MODELS[0]} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.7)']} locations={[0.3, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: space.sm }}>
        <Text variant="title2" weight="800" style={{ color: '#FFFFFF' }}>
          Start a Circle
        </Text>
        <Text variant="subheadline" style={{ color: 'rgba(255,255,255,0.9)' }}>
          Bring your single friends together to meet each other.
        </Text>
        <View style={{ alignSelf: 'flex-start', marginTop: 4, height: 38, paddingHorizontal: 16, borderRadius: 19, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF' }}>
          <Icon name="plus" size={13} color="#111114" />
          <Text variant="subheadline" weight="800" style={{ color: '#111114' }}>
            Start My Circle
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
