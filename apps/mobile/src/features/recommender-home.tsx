import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { VISIBILITY_LABELS, type FriendView, type OwnedCircleSummary } from '@alarina/shared';
import { api } from '@/lib/api';
import { greeting } from '@/lib/format';
import { useScreen } from '@/lib/screen';
import { useLoad } from '@/lib/use-load';
import { setActiveCircle } from '@/features/active-circle';
import { CircleCover } from '@/features/circle-ui';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { MODELS, PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

/**
 * Discover for someone who isn't single (ADR 0048): they're here for their friends, so there's
 * nobody to browse and nobody browses them. A small dashboard: how their circles are doing, the
 * things they do most, and their circles as cards.
 */
/** Counts "open this circle" requests, so the Circles tab acts on each one once. */
let opened = 0;

export function RecommenderHome() {
  const c = useColors();
  const reduce = useReducedMotion();
  const { data } = useLoad(async () => {
    const [owned, friends] = await Promise.all([api<OwnedCircleSummary[]>('/circles/owned'), api<FriendView[]>('/circles/friends')]);
    return { owned, friends: friends.length };
  });
  const owned = data?.owned ?? [];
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
  const enter = (i: number) => (reduce ? undefined : FadeInDown.delay(60 * i).duration(380));

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 140, gap: space.xl }} showsVerticalScrollIndicator={false}>
      {/* Hello */}
      <Animated.View entering={enter(0)} style={{ paddingHorizontal: space.xl, gap: 6 }}>
        <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
          {`${hello.local} · ${hello.en}`}
        </Text>
        <Text weight="800" style={{ fontFamily: rounded, fontSize: 30, lineHeight: 35, letterSpacing: -0.6 }}>
          Help your friends find love
        </Text>
        <Text variant="subheadline" color="secondaryLabel">
          You’re here as a recommender. Nobody browses or matches with you.
        </Text>
      </Animated.View>

      {/* How it's going */}
      <Animated.View entering={enter(1)} style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg }}>
        <Stat value={singles} label={singles === 1 ? 'Single in your circles' : 'Singles in your circles'} />
        <Stat value={data?.friends ?? 0} label={data?.friends === 1 ? 'Friend' : 'Friends'} onPress={() => go('/circles')} />
        <Stat value={waiting} label="Waiting for you" accent={waiting > 0} onPress={waiting ? () => go('/circles') : undefined} />
      </Animated.View>

      {/* The things they do most */}
      <Animated.View entering={enter(2)} style={{ gap: space.sm }}>
        <Section title="Quick actions" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
          <Action icon="personAdd" title="Add friends" body="Share your code" onPress={() => go('/friends/add')} />
          <Action icon="heartOutline" title="Match two" body={owned.length ? 'From your circle' : 'Start a circle first'} disabled={!owned.length} onPress={() => go('/introduce')} />
          <Action icon="chatsOutline" title="Ask around" body="Another matchmaker" onPress={() => go('/refer')} />
          <Action icon="plus" title="New circle" body="Name it, pick friends" onPress={start} />
        </View>
      </Animated.View>

      {/* Their circles */}
      <Animated.View entering={enter(3)} style={{ gap: space.sm }}>
        <Section title={owned.length > 1 ? 'Your circles' : 'Your circle'} action={owned.length ? { label: 'See all', onPress: () => go('/circles') } : undefined} />
        {owned.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
            {owned.map((k) => (
              <CircleTile key={k.id} k={k} onPress={() => open(k.id)} />
            ))}
            <NewTile onPress={start} />
          </ScrollView>
        ) : data ? (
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

/** A number and what it counts. The "waiting" one turns coral when someone is. */
function Stat({ value, label, accent, onPress }: { value: number; label: string; accent?: boolean; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={
        onPress
          ? () => {
              haptic.tap();
              onPress();
            }
          : undefined
      }
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${value} ${label}`}
      style={({ pressed }) => ({ flex: 1, minHeight: 96, padding: space.md, justifyContent: 'space-between', borderRadius: 20, borderCurve: 'continuous', backgroundColor: accent ? c.tint : pressed ? c.surfacePressed : c.surface })}
    >
      <Text weight="800" style={{ fontFamily: rounded, fontSize: 30, lineHeight: 34, color: accent ? '#FFFFFF' : c.label }}>
        {value}
      </Text>
      <Text variant="caption1" weight="600" numberOfLines={2} style={{ color: accent ? 'rgba(255,255,255,0.9)' : c.secondaryLabel }}>
        {label}
      </Text>
    </Pressable>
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
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Start a Singles Circle" style={({ pressed }) => ({ marginHorizontal: space.lg, height: 220, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <PersonPhoto local={MODELS[0]} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.7)']} locations={[0.3, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: space.sm }}>
        <Text variant="title2" weight="800" style={{ color: '#FFFFFF' }}>
          Start a Singles Circle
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
