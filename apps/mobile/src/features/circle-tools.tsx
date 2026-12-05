import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import type { MyCircleView, OwnerMemberView } from '@alarina/shared';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

const daysUntil = (iso: string) => Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

interface Tool {
  key: string;
  icon: IconName;
  title: string;
  status: string;
  /** A live number on the right (how many on a pass…), when there is one. */
  count?: number;
  go: () => void;
}

/**
 * The coordinator's extra tools as one quiet grouped list, below the main actions. Passes appear
 * only when members can't browse on their own (ADR 0032), or while one is running.
 */
export function CircleTools({ circle }: { circle: MyCircleView }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const members = circle.members;
  const onPass = members.filter((m) => m.pass).length;
  const ready = members.filter((m) => m.ready).length;
  const inSpot = members.find((m) => m.spotlight);
  const tools: Tool[] = [
    {
      key: 'spotlight',
      icon: 'sparkles',
      title: 'Spotlight a member',
      status: inSpot ? (inSpot.spotlight!.status === 'SENT' ? `${inSpot.name.split(' ')[0]} is in the Spotlight` : `Waiting for ${inSpot.name.split(' ')[0]}’s yes`) : circle.nextSpotlightAt ? `Next one in ${daysUntil(circle.nextSpotlightAt)}d` : 'Show their card to a few who fit. They agree first',
      go: () => router.push({ pathname: '/circle/pick', params: { action: 'spotlight' } }),
    },
    {
      key: 'match',
      icon: 'heart',
      title: 'Match two members',
      status: 'They each say yes first',
      go: () => router.push('/introduce'),
    },
    {
      key: 'ask',
      icon: 'arrows',
      title: 'Ask around',
      status: 'Find someone for a friend through another matchmaker',
      go: () => router.push('/refer'),
    },
    ...(!circle.circle.membersBrowse || onPass
      ? [
          {
            key: 'pass',
            icon: 'ticket' as const,
            title: 'Give a pass',
            status: onPass ? `${onPass} browsing now` : ready ? '7 days to browse the singles here' : 'Once a friend finishes their profile',
            count: onPass || undefined,
            go: () => router.push({ pathname: '/circle/pick', params: { action: 'pass' } }),
          },
        ]
      : []),
  ];
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(320)} style={{ marginHorizontal: space.lg, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
      {tools.map((t, i) => (
        <Pressable
          key={t.key}
          onPress={() => {
            haptic.tap();
            t.go();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${t.title}. ${t.status}`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
        >
          <Icon name={t.icon} size={19} color={c.tint} />
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 62, paddingVertical: 10, paddingRight: space.lg, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="body" weight="600">
                {t.title}
              </Text>
              <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
                {t.status}
              </Text>
            </View>
            {t.count ? (
              <Text variant="subheadline" weight="700" color="secondaryLabel">
                {t.count}
              </Text>
            ) : null}
            <Icon name="chevron" size={12} color={c.tertiaryLabel} />
          </View>
        </Pressable>
      ))}
    </Animated.View>
  );
}

/** Your members in one swipeable row, each with what's going on for them. Tap opens the circle. */
export function MemberRail({ circle, onOpen }: { circle: MyCircleView; onOpen: () => void }) {
  const c = useColors();
  const list = circle.members;
  if (!list.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: space.xl }}>
        <Text weight="700" style={{ flex: 1, fontSize: 20, fontFamily: rounded }}>
          Members
        </Text>
        <Pressable onPress={onOpen} hitSlop={8} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, opacity: pressed ? 0.6 : 1 })}>
          <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
            Manage
          </Text>
          <Icon name="chevron" size={11} color={c.tint} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
        {list.map((m) => (
          <MemberBubble key={m.memberId} m={m} onPress={onOpen} />
        ))}
      </ScrollView>
    </View>
  );
}

function MemberBubble({ m, onPress }: { m: OwnerMemberView; onPress: () => void }) {
  const c = useColors();
  const badge: { icon: IconName; color: string } | null = m.pass
    ? { icon: 'ticket', color: '#F2454B' }
    : m.spotlightPending
      ? { icon: 'sparkles', color: '#6E58E6' }
      : !m.ready
        ? { icon: 'clock', color: '#E8961C' }
        : null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={m.name} style={({ pressed }) => ({ alignItems: 'center', gap: 6, width: 70, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
      <View style={{ width: 64, height: 64, borderRadius: 32, padding: 2.5, borderWidth: 2, borderColor: m.pass ? '#F2454B' : m.shown ? c.separator : 'transparent' }}>
        {m.photoCount ? (
          <PersonPhoto userId={m.userId} style={{ flex: 1, borderRadius: 30 }} />
        ) : (
          <View style={{ flex: 1, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tintedFill }}>
            <Text variant="title3" weight="800" style={{ color: c.tint }}>
              {m.name.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}
        {badge ? (
          <View style={{ position: 'absolute', right: -3, bottom: -3, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: badge.color, borderWidth: 2.5, borderColor: c.background }}>
            <Icon name={badge.icon} size={10} color="#FFFFFF" />
          </View>
        ) : null}
      </View>
      <Text variant="caption1" weight="700" numberOfLines={1}>
        {m.name.split(' ')[0]}
      </Text>
    </Pressable>
  );
}
