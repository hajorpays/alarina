import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import type { CircleMemberEntry, CircleMemberState, CirclePeopleView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { rememberMembers } from '@/lib/circle-people';
import { messageMember } from '@/lib/friend-chat';
import { rememberPeople } from '@/lib/people';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { CoachTip, tipSeen } from '@/ui/coach-tip';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { stagger } from '@/ui/motion';

/** The one-time tip for the full-screen view, shared with the coordinator's Members screen. */
export const FULL_SCREEN_TIP = 'full-screen-people';
const TIP = FULL_SCREEN_TIP;

const STATE: Record<CircleMemberState, string | null> = {
  NEW: null,
  INTERESTED: 'You said Interested',
  NOT_NOW: 'Not now',
  CHATTING: 'Chatting',
  MATCHED: 'Matched',
};

/**
 * Everyone shown in a circle you're in (ADR 0053): people you haven't answered first, to browse,
 * then everyone else, so you can still message someone you passed on. Never says who liked you.
 */
export function CirclePeople({
  circleId,
  onBrowse,
  onError,
}: {
  circleId: string;
  onBrowse: () => void;
  onError: (m: string) => void;
}) {
  const c = useColors();
  const [view, setView] = useState<CirclePeopleView | null>(null);
  const [busy, setBusy] = useState<string>();
  const [tipped, setTipped] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      api<CirclePeopleView>(`/circles/${circleId}/people`)
        .then((v) => {
          if (!live) return;
          rememberPeople(v.members.map((m) => m.card));
          rememberMembers(v.members);
          setView(v);
        })
        .catch(() => live && setView({ circleId, name: '', members: [], fresh: 0 }));
      return () => {
        live = false;
      };
    }, [circleId]),
  );
  if (!view) return null;

  const fresh = view.members.filter((m) => m.canLike);
  // Tapping anyone opens the full-screen view on them; swipe for the rest.
  const open = (e?: CircleMemberEntry) => {
    haptic.tap();
    tipSeen(TIP);
    setTipped(true);
    router.push({ pathname: '/circle/people', params: { circleId, ...(e ? { start: e.card.userId } : {}) } });
  };
  const message = async (e: CircleMemberEntry) => {
    haptic.tap();
    if (e.conversationId) return router.push(`/chats/${e.conversationId}`);
    setBusy(e.card.userId);
    try {
      await messageMember(circleId, e.card.userId);
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <View style={{ gap: space.xl }}>
      <View style={{ gap: space.md }}>
        <Head
          title={fresh.length ? `${fresh.length} new for you` : 'All caught up'}
          action={fresh.length ? { label: 'Browse', onPress: onBrowse } : undefined}
        />
        {fresh.length ? (
          <FreshRow list={fresh} onOpen={open} />
        ) : (
          <Text variant="subheadline" color="secondaryLabel" style={{ marginTop: -space.xs }}>
            You&apos;ve seen everyone here. Message anyone below, or wait for someone new.
          </Text>
        )}
      </View>

      {view.members.length ? (
        <View style={{ gap: space.md }}>
          <Head title={`Everyone here · ${view.members.length}`} />
          <CoachTip id={TIP} icon="expand" text="Tap anyone to see them full screen. Swipe for the next." show={!tipped} />
          <SeeEveryone list={view.members} onPress={() => open()} />
          <View
            style={{
              borderRadius: radius.card - 4,
              borderCurve: 'continuous',
              overflow: 'hidden',
              backgroundColor: c.surface,
            }}
          >
            {view.members.map((e, i) => (
              <Row
                key={e.card.userId}
                e={e}
                first={i === 0}
                busy={busy === e.card.userId}
                onOpen={() => open(e)}
                onMessage={() => void message(e)}
              />
            ))}
          </View>
          <Text variant="caption1" color="tertiaryLabel">
            Only people who chose to be shown here.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** The way in: faces of the people here, and one tap to see them all full screen. */
function SeeEveryone({ list, onPress }: { list: CircleMemberEntry[]; onPress: () => void }) {
  const c = useColors();
  const faces = list.slice(0, 4);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`See everyone, ${list.length}, full screen`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.md,
        borderRadius: radius.card - 4,
        borderCurve: 'continuous',
        backgroundColor: pressed ? c.surfacePressed : c.surface,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <View style={{ flexDirection: 'row' }}>
        {faces.map((e, i) => (
          <View
            key={e.card.userId}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              marginLeft: i ? -14 : 0,
              borderWidth: 2.5,
              borderColor: c.surface,
              overflow: 'hidden',
              backgroundColor: c.fill,
              zIndex: faces.length - i,
            }}
          >
            <PersonPhoto userId={e.card.userId} position={e.card.photos[0] ?? 0} style={{ flex: 1 }} />
          </View>
        ))}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" weight="800">
          See everyone
        </Text>
        <Text variant="footnote" color="secondaryLabel">
          Full screen · swipe through
        </Text>
      </View>
      <Icon name="expand" size={17} color={c.tint} />
    </Pressable>
  );
}

function FreshRow({
  list,
  onOpen,
}: {
  list: CircleMemberEntry[];
  onOpen: (e: CircleMemberEntry) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space.sm, paddingRight: space.lg }}
      style={{ marginHorizontal: -space.lg }}
    >
      <View style={{ width: space.lg - space.sm }} />
      {list.slice(0, 12).map((e, i) => {
        const p = e.card;
        return (
          <Animated.View
            key={p.userId}
            entering={reduce ? undefined : FadeInDown.delay(stagger(i)).duration(360)}
          >
            <Pressable
              onPress={() => onOpen(e)}
              accessibilityRole="button"
              accessibilityLabel={`${p.firstName}${p.age ? `, ${p.age}` : ''}. Open full screen`}
              style={({ pressed }) => ({
                width: 132,
                height: 176,
                borderRadius: 22,
                borderCurve: 'continuous',
                overflow: 'hidden',
                backgroundColor: c.fill,
                transform: [{ scale: pressed ? 0.96 : 1 }],
              })}
            >
              <PersonPhoto
                userId={p.userId}
                position={p.photos[0] ?? 0}
                style={StyleSheet.absoluteFill}
              />
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  padding: 10,
                  backgroundColor: 'rgba(0,0,0,0.42)',
                }}
              >
                <Text
                  variant="subheadline"
                  weight="800"
                  numberOfLines={1}
                  style={{ color: '#FFFFFF' }}
                >
                  {p.firstName}
                  {p.age ? `, ${p.age}` : ''}
                </Text>
              </View>
              {p.newcomer ? (
                <View
                  style={{
                    position: 'absolute',
                    top: 8,
                    left: 8,
                    paddingHorizontal: 8,
                    height: 22,
                    borderRadius: 11,
                    justifyContent: 'center',
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  <Text variant="caption2" weight="800" style={{ color: '#0A0A0D' }}>
                    NEW
                  </Text>
                </View>
              ) : null}
            </Pressable>
          </Animated.View>
        );
      })}
    </ScrollView>
  );
}

function Row({
  e,
  first,
  busy,
  onOpen,
  onMessage,
}: {
  e: CircleMemberEntry;
  first: boolean;
  busy: boolean;
  onOpen: () => void;
  onMessage: () => void;
}) {
  const c = useColors();
  const p = e.card;
  const note = STATE[e.state];
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${p.firstName}${note ? `, ${note}` : ''}. Open full screen`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingLeft: space.md,
        backgroundColor: pressed ? c.surfacePressed : 'transparent',
      })}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          overflow: 'hidden',
          backgroundColor: c.fill,
        }}
      >
        <PersonPhoto userId={p.userId} position={p.photos[0] ?? 0} style={{ flex: 1 }} />
      </View>
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingVertical: space.md,
          paddingRight: space.md,
          borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
          borderTopColor: c.separator,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" weight="700" numberOfLines={1}>
            {p.firstName}
            {p.age ? `, ${p.age}` : ''}
          </Text>
          <Text
            variant="footnote"
            color={e.state === 'MATCHED' || e.state === 'CHATTING' ? 'tint' : 'secondaryLabel'}
            numberOfLines={1}
          >
            {note ?? (p.newcomer ? 'New here' : p.vouch)}
          </Text>
        </View>
        {/* A profile shown before its owner joined (ADR 0055) can't be messaged yet. */}
        {p.setUpBy ? null : (
          <Pressable
            onPress={onMessage}
            disabled={busy}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Message ${p.firstName}`}
            style={({ pressed }) => ({
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.tintedFill,
              opacity: busy ? 0.5 : pressed ? 0.7 : 1,
            })}
          >
            <Icon name="bubble" size={17} color={c.tint} />
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

function Head({
  title,
  action,
}: {
  title: string;
  action?: { label: string; icon?: IconName; onPress: () => void };
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text variant="title3" weight="800">
        {title}
      </Text>
      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          hitSlop={8}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, opacity: pressed ? 0.6 : 1 })}
        >
          {action.icon ? <Icon name={action.icon} size={14} color={c.tint} /> : null}
          <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
