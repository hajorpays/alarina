import { Image } from 'expo-image';
import { ID_CHECK } from '@/lib/config';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { PROFILE_PROMPTS, type IncomingInterest } from '@alarina/shared';
import { nameAge } from '@/lib/people';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import { cardShadow, haptic, Text } from '@/ui/primitives';
import { Display, PHOTOS } from '@/ui/vibe';
import { stagger } from '@/ui/motion';

/**
 * Likes received (ADR 0065 §1, §2.1). Free members see how many people are Interested and meet
 * them one at a time in Discover; Plus members see them all, here, in any order.
 */

const people = (n: number) => (n === 1 ? '1 person is' : `${n} people are`);

/**
 * The count moment for free members: a bold photo card. `offer` while the paywall is on (opens
 * the Plus sheet); otherwise it simply leads to Discover, where they'll meet them.
 */
export function LikesMoment({ count, offer, onSeeAll, onDiscover }: { count: number; offer: boolean; onSeeAll: () => void; onDiscover: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(420)} style={[{ marginHorizontal: space.lg, marginTop: space.lg }, cardShadow(c.shadow)]}>
      <Pressable
        onPress={() => {
          haptic.impact();
          (offer ? onSeeAll : onDiscover)();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${people(count)} interested in you. ${offer ? 'See them all with Plus.' : 'Meet them in Discover.'}`}
        style={({ pressed }) => ({ height: 208, borderRadius: radius.hero, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fillStrong, transform: [{ scale: pressed ? 0.98 : 1 }] })}
      >
        <Image source={PHOTOS.coupleSeated} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} accessible={false} />
        <LinearGradient colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.78)']} locations={[0.1, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', top: space.lg, left: space.lg, borderRadius: radius.capsule, overflow: 'hidden' }}>
          <Glass onPhoto style={{ borderRadius: radius.capsule, overflow: 'hidden', height: 30, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="heart" size={12} color="#FFFFFF" />
            <Text variant="footnote" weight="800" style={{ color: '#FFFFFF' }}>
              Interested in you
            </Text>
          </Glass>
        </View>
        <View style={{ position: 'absolute', left: space.xl, right: space.xl, bottom: space.lg, gap: 6 }}>
          <Display variant="title" style={{ color: '#FFFFFF' }}>
            {`${people(count)} interested`}
          </Display>
          <Text variant="subheadline" weight="600" style={{ color: 'rgba(255,255,255,0.88)' }}>
            {offer ? 'You’ll meet them one by one in Discover. See them all with Plus.' : 'You’ll meet them one by one in Discover.'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 4 }}>
            {offer ? <Pill label="See them all" solid onPress={onSeeAll} /> : null}
            <Pill label="Go to Discover" onPress={onDiscover} />
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function Pill({ label, solid, onPress }: { label: string; solid?: boolean; onPress: () => void }) {
  const c = useColors();
  const body = (
    <Text variant="subheadline" weight="800" style={{ color: solid ? c.tint : '#FFFFFF' }}>
      {label}
    </Text>
  );
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
    >
      {solid ? (
        <View style={{ height: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: 'center', backgroundColor: '#FFFFFF' }}>{body}</View>
      ) : (
        <Glass onPhoto style={{ height: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: 'center' }}>
          {body}
        </Glass>
      )}
    </Pressable>
  );
}

/** What of yours they liked, in a few words. */
function likedLine(l: IncomingInterest): string | null {
  if (!l.liked) return null;
  if (l.liked.target.kind === 'PHOTO') return 'Liked your photo';
  return `Liked “${PROFILE_PROMPTS[l.liked.target.prompt] ?? 'your answer'}”`;
}

/** One person who likes you (Plus): their photo, full bleed, with what they liked and said. */
export function LikeCard({ like, index, onPress }: { like: IncomingInterest; index: number; onPress: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const p = like.person;
  const line = likedLine(like);
  const facts = [p.location, p.intention].filter(Boolean).join(' · ');
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.delay(stagger(index)).duration(420)} style={cardShadow(c.shadow)}>
      <Pressable
        onPress={() => {
          haptic.tap();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${nameAge(p)} is interested in you.${line ? ` ${line}.` : ''}${like.comment ? ` They said: ${like.comment}` : ''} Open to answer.`}
        style={({ pressed }) => ({ height: 440, borderRadius: radius.hero, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fillStrong, transform: [{ scale: pressed ? 0.985 : 1 }] })}
      >
        <PersonPhoto userId={p.userId} position={like.liked?.target.kind === 'PHOTO' ? like.liked.target.position : (p.photos[0] ?? 0)} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.82)']} locations={[0.4, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', top: space.lg, left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
          <Glass onPhoto style={{ borderRadius: radius.capsule, overflow: 'hidden', height: 30, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
            <Icon name="heart" size={12} color="#FFFFFF" />
            <Text variant="footnote" weight="800" numberOfLines={1} style={{ color: '#FFFFFF', flexShrink: 1 }}>
              {line ?? 'Interested in you'}
            </Text>
          </Glass>
          {ID_CHECK && p.verified ? (
            <Glass onPhoto style={{ borderRadius: radius.capsule, overflow: 'hidden', height: 30, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="checkCircle" size={12} color="#FFFFFF" />
              <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
                ID verified
              </Text>
            </Glass>
          ) : null}
        </View>
        <View style={{ position: 'absolute', left: space.xl, right: space.xl, bottom: space.xl, gap: 6 }}>
          <Display variant="title" style={{ color: '#FFFFFF' }} numberOfLines={1}>
            {nameAge(p)}
          </Display>
          {facts ? (
            <Text variant="subheadline" weight="600" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.88)' }}>
              {facts}
            </Text>
          ) : null}
          {like.comment ? (
            <View style={{ alignSelf: 'flex-start', maxWidth: '100%', marginTop: 4, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, borderBottomLeftRadius: 6, backgroundColor: '#FFFFFF' }}>
              <Text variant="subheadline" weight="600" numberOfLines={3} style={{ color: '#1C1C1E' }}>
                {like.comment}
              </Text>
            </View>
          ) : null}
          <Text variant="caption1" weight="600" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.7)', marginTop: 2 }}>
            {like.circleName}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}
