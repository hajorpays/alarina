import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { useScreen } from '@/lib/screen';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { CIRCLE_OPENS_AT, type MyCircleView, type OwnerMemberView } from '@alarina/shared';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

const daysUntil = (iso: string) => Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

interface Tool {
  key: string;
  /** An SF Symbol outline, as Apple's own apps use them. */
  icon: IconName;
  title: string;
  status: string;
  /** A live number in the corner (how many on a pass…), when there is one. */
  count?: number;
  go: () => void;
}

/**
 * The coordinator's matchmaking actions as a grid of tiles under the main actions. Passes for
 * members appear only when members can't browse on their own (ADR 0032), or while one is running.
 */
export function CircleTools({ circle }: { circle: MyCircleView }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const { width } = useScreen();
  const members = circle.members;
  const onPass = members.filter((m) => m.pass).length;
  const ready = members.filter((m) => m.ready).length;
  const inSpot = members.find((m) => m.spotlight);
  const firstName = (n: string) => n.split(' ')[0];
  // Spotlight and passes only make sense once there are people to show: they appear when the
  // circle opens (ADR 0036), or while one is already running. Fewer ideas for a brand-new circle.
  const opened = ready >= CIRCLE_OPENS_AT;
  const tools: Tool[] = [
    {
      key: 'match',
      icon: 'heartOutline',
      title: 'Match Two',
      status: 'Each says yes first',
      go: () => router.push('/introduce'),
    },
    ...(opened || inSpot ? [{
      key: 'spotlight',
      icon: 'starOutline',
      title: 'Spotlight',
      status: inSpot ? (inSpot.spotlight!.status === 'SENT' ? `${firstName(inSpot.name)} is live` : `Waiting for ${firstName(inSpot.name)}`) : circle.nextSpotlightAt ? `Next in ${daysUntil(circle.nextSpotlightAt)}d` : 'Show a member to a few who fit',
      go: () => router.push({ pathname: '/circle/pick', params: { action: 'spotlight' } }),
    } as Tool] : []),
    {
      key: 'ask',
      icon: 'chatsOutline',
      title: 'Ask around',
      status: 'Through another matchmaker',
      go: () => router.push('/refer'),
    },
    ...(opened || circle.passOffers.length ? [{
      key: 'offer',
      icon: 'ticketOutline',
      title: 'Pass for a friend',
      status: circle.passOffers.length ? `${circle.passOffers.length} offered` : 'Browse for a few days',
      go: () => router.push('/circle/offer-pass'),
    } as Tool] : []),
    ...(opened || circle.sister
      ? [
          {
            key: 'sister',
            icon: 'peopleLine' as const,
            title: 'Sister circle',
            status: !circle.sister
              ? 'Link with a friend’s circle'
              : circle.sister.status === 'ACTIVE'
                ? `With ${circle.sister.circleName} · ${daysUntil(circle.sister.expiresAt)}d left`
                : circle.sister.status === 'WAITING'
                  ? `Waiting for ${firstName(circle.sister.ownerName)}`
                  : `${firstName(circle.sister.ownerName)} asked you`,
            count: circle.sister?.status === 'INCOMING' ? 1 : undefined,
            go: () => router.push('/circle/sister'),
          },
        ]
      : []),
    ...((opened && !circle.circle.membersBrowse) || onPass
      ? [
          {
            key: 'pass',
            icon: 'hourglass' as const,
            title: 'Member pass',
            status: onPass ? `${onPass} browsing now` : ready ? '7 days to browse here' : 'Once a profile is done',
            count: onPass || undefined,
            go: () => router.push({ pathname: '/circle/pick', params: { action: 'pass' } }),
          },
        ]
      : []),
  ];
  const tile = (width - space.lg * 2 - space.sm) / 2;
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(320)} style={{ marginHorizontal: space.lg, flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {tools.map((t, i) => {
        const wide = tools.length % 2 === 1 && i === tools.length - 1;
        return (
          <Pressable
            key={t.key}
            onPress={() => {
              haptic.tap();
              t.go();
            }}
            accessibilityRole="button"
            accessibilityLabel={`${t.title}. ${t.status}`}
            style={({ pressed }) => ({
              width: wide ? '100%' : tile,
              minHeight: wide ? undefined : 128,
              flexDirection: wide ? 'row' : 'column',
              alignItems: wide ? 'center' : 'flex-start',
              gap: wide ? space.md : space.sm,
              padding: space.lg,
              borderRadius: 22,
              borderCurve: 'continuous',
              backgroundColor: pressed ? c.surfacePressed : c.surface,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}
          >
            {/* Plain and in the text colour, like Settings or Files: nothing behind it, no second colour. */}
            <Icon name={t.icon} size={wide ? 22 : 25} color={c.label} weight="regular" />
            <View style={{ flex: wide ? 1 : undefined, gap: 2, marginTop: wide ? 0 : 'auto' }}>
              <Text variant="headline" weight="800" numberOfLines={1}>
                {t.title}
              </Text>
              <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
                {t.status}
              </Text>
            </View>
            {wide ? <Icon name="chevron" size={12} color={c.tertiaryLabel} /> : null}
            {t.count ? (
              <View style={{ position: 'absolute', top: space.md, right: space.md, minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
                <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
                  {t.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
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
      ? { icon: 'sparkles', color: '#F2454B' }
      : !m.ready
        ? { icon: 'clock', color: '#8E8E93' }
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
