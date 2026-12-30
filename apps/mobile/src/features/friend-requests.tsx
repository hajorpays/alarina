import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import type { FriendRequestView } from '@alarina/shared';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { closeGap, rowIn, rowOut } from '@/ui/motion';
import { Button, haptic, Text } from '@/ui/primitives';

type Respond = (id: string, accept: boolean) => void;

const mutualText = (r: FriendRequestView) => (r.introducedBy ? `Introduced by ${r.introducedBy}` : r.mutualFriends ? `${r.mutualFriends} mutual friend${r.mutualFriends === 1 ? '' : 's'}` : 'Wants to be friends');
const sinceText = (r: FriendRequestView) => `On MyAlárinà since ${new Date(`${r.memberSince}T12:00:00Z`).toLocaleDateString('en-NG', { month: 'short', year: 'numeric' })}`;

/**
 * Friend requests on Circles: compact rows, the newest few, then "See all" (the Inbox lists every
 * one). Tap a row to see who it is before you answer.
 */
export function FriendRequests({ requests, busy, onRespond, limit = 3 }: { requests: FriendRequestView[]; busy?: string; onRespond: Respond; limit?: number }) {
  const c = useColors();
  if (!requests.length) return null;
  const more = requests.length > limit;
  return (
    <View style={{ marginTop: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.xl, marginBottom: space.sm }}>
        <Text variant="title3" weight="800">
          Requests
        </Text>
        <View style={{ minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
          <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
            {requests.length}
          </Text>
        </View>
        <View style={{ flex: 1 }} />
        {more ? (
          <Pressable
            onPress={() => {
              haptic.tap();
              router.push({ pathname: '/circle/inbox', params: { filter: 'friends' } });
            }}
            hitSlop={8}
            accessibilityRole="button"
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
              See all
            </Text>
          </Pressable>
        ) : null}
      </View>
      <RequestList requests={requests.slice(0, limit)} busy={busy} onRespond={onRespond} />
    </View>
  );
}

/** Request rows in one card, with the details sheet. */
export function RequestList({ requests, busy, onRespond }: { requests: FriendRequestView[]; busy?: string; onRespond: Respond }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState<FriendRequestView | null>(null);
  return (
    <>
      <View style={{ marginHorizontal: space.lg, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
        {requests.map((r, i) => (
          <Animated.View key={r.id} entering={rowIn(i, reduce)} exiting={rowOut(reduce)} layout={reduce ? undefined : closeGap}>
            {i ? <View style={{ height: 1, marginLeft: 76, backgroundColor: c.separator }} /> : null}
            <RequestRow r={r} busy={busy === r.id} onRespond={(accept) => onRespond(r.id, accept)} onOpen={() => setOpen(r)} />
          </Animated.View>
        ))}
      </View>
      <RequestSheet
        r={open}
        busy={!!open && busy === open.id}
        onClose={() => setOpen(null)}
        onRespond={(accept) => {
          if (!open) return;
          onRespond(open.id, accept);
          setOpen(null);
        }}
      />
    </>
  );
}

function RequestRow({ r, busy, onRespond, onOpen }: { r: FriendRequestView; busy: boolean; onRespond: (accept: boolean) => void; onOpen: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onOpen();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${r.name}, ${mutualText(r)}. Open to see more.`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm + 2, paddingHorizontal: space.md, backgroundColor: pressed ? c.fill : 'transparent' })}
    >
      <PersonPhoto userId={r.userId} style={{ width: 48, height: 48, borderRadius: 24 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="headline" weight="700" numberOfLines={1}>
          {r.name}
        </Text>
        <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
          {mutualText(r)}
        </Text>
      </View>
      <Pressable
        disabled={busy}
        onPress={() => {
          haptic.tap();
          onRespond(false);
        }}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={`Not now, ${r.name}`}
        style={({ pressed }) => ({ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, transform: [{ scale: pressed ? 0.9 : 1 }] })}
      >
        <Icon name="close" size={14} color={c.secondaryLabel} />
      </Pressable>
      <Pressable
        disabled={busy}
        onPress={() => {
          haptic.success();
          onRespond(true);
        }}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={`Accept ${r.name}`}
        style={({ pressed }) => ({ height: 38, paddingHorizontal: 16, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, opacity: busy ? 0.5 : 1, transform: [{ scale: pressed ? 0.95 : 1 }] })}
      >
        <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
          Accept
        </Text>
      </Pressable>
    </Pressable>
  );
}

/** Who's asking: their face, name, the friends you share and when they joined. Never whether they're single. */
function RequestSheet({ r, busy, onClose, onRespond }: { r: FriendRequestView | null; busy: boolean; onClose: () => void; onRespond: (accept: boolean) => void }) {
  return (
    <BottomSheet visible={!!r} onClose={onClose}>
      {r ? (
        <View style={{ alignItems: 'center', gap: space.md, paddingTop: space.md }}>
          <PersonPhoto userId={r.userId} style={{ width: 112, height: 112, borderRadius: 56 }} />
          <View style={{ alignItems: 'center', gap: 2 }}>
            <Text variant="title2" weight="800" align="center">
              {r.name}
            </Text>
            <Text variant="subheadline" color="secondaryLabel" align="center">
              Wants to be friends
            </Text>
          </View>
          <View style={{ alignSelf: 'stretch', gap: space.sm, paddingVertical: space.sm }}>
            {r.introducedBy ? <Fact icon="introductions" text={`Introduced by ${r.introducedBy}`} /> : null}
            {r.mutualFriends ? <Fact icon="people" text={`${r.mutualFriends} mutual friend${r.mutualFriends === 1 ? '' : 's'}`} /> : null}
            <Fact icon="calendar" text={sinceText(r)} />
          </View>
          <View style={{ alignSelf: 'stretch', gap: space.sm }}>
            <Button title="Accept" icon="check" disabled={busy} onPress={() => onRespond(true)} />
            <Button title="Not Now" kind="plain" disabled={busy} onPress={() => onRespond(false)} />
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}

function Fact({ icon, text }: { icon: 'introductions' | 'calendar' | 'people'; text: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.sm }}>
      <Icon name={icon} size={18} color={c.secondaryLabel} />
      <Text variant="body">{text}</Text>
    </View>
  );
}
