import { LinearGradient } from 'expo-linear-gradient';
import { ID_CHECK } from '@/lib/config';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  LinearTransition,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { PROFILE_PROMPTS, type CircleMemberEntry, type CircleMemberState, type CirclePeopleView, type MyCircleView } from '@alarina/shared';
import { minePath } from '@/features/active-circle';
import { reportPerson } from '@/features/report-person';
import { api, errorMessage } from '@/lib/api';
import { rememberMembers } from '@/lib/circle-people';
import { messageFriend, messageMember } from '@/lib/friend-chat';
import { askMemberOptions } from '@/lib/member-options';
import { rememberPeople } from '@/lib/people';
import { useScreen } from '@/lib/screen';
import { serif } from '@/theme/tokens';
import { showActionSheet } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, GlassButton, PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Text } from '@/ui/primitives';

const STATE: Record<CircleMemberState, string | null> = {
  NEW: null,
  INTERESTED: 'You said Interested',
  NOT_NOW: 'Not now',
  CHATTING: 'Chatting',
  MATCHED: 'Matched',
};

/** How far the photo drifts against the swipe: a touch of depth, never a gap at the edges. */
const DRIFT = 0.16;
const WHITE = '#FFFFFF';
const SOFT = 'rgba(255,255,255,0.78)';

/**
 * The people in a circle, one at a time and full screen (ADR 0053's list, another way to look).
 * Swipe up for the next person: the photo drifts, their details settle in, and the phone gives a
 * light tap as each person arrives. Shows exactly who the list shows, nothing more.
 */
export default function CirclePeopleFull() {
  // `mine`: the coordinator looking through their own circle (every active member's card).
  const { circleId, start, mine } = useLocalSearchParams<{ circleId?: string; start?: string; mine?: string }>();
  const owner = mine === '1';
  const { height: H } = useScreen();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<CirclePeopleView | null>(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const y = useSharedValue(0);
  const last = useSharedValue(0);

  useEffect(() => {
    let live = true;
    (owner ? ownCircle(circleId) : api<CirclePeopleView>(`/circles/${circleId}/people`))
      .then((v) => {
        if (!live) return;
        rememberPeople(v.members.map((m) => m.card));
        rememberMembers(v.members);
        const at = Math.max(0, v.members.findIndex((m) => m.card.userId === start));
        last.set(at);
        setIndex(at);
        setView(v);
      })
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [circleId, start, last, owner]);

  const first = Math.max(0, view?.members.findIndex((m) => m.card.userId === start) ?? 0);

  const arrive = useCallback((i: number) => {
    setIndex(i);
    haptic.impact();
  }, []);

  const onScroll = useAnimatedScrollHandler((e) => {
    y.set(e.contentOffset.y);
    const i = Math.round(e.contentOffset.y / H);
    if (i !== last.get() && i >= 0) {
      last.set(i);
      scheduleOnRN(arrive, i);
    }
  });

  const members = view?.members ?? [];
  const current = members[index];

  const openProfile = (e: CircleMemberEntry) => {
    haptic.tap();
    router.push({ pathname: '/person/[id]', params: owner ? { id: e.card.userId } : { id: e.card.userId, from: e.canLike ? 'discover' : 'circle' } });
  };
  const message = async (e: CircleMemberEntry) => {
    haptic.tap();
    if (e.conversationId) return router.push(`/chats/${e.conversationId}`);
    setBusy(true);
    try {
      // A coordinator is every member's friend (ADR 0056): their friend chat.
      if (owner) await messageFriend(e.card.userId);
      else if (circleId) await messageMember(circleId, e.card.userId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const more = () => {
    if (!current) return;
    const p = current.card;
    showActionSheet(p.firstName, undefined, [
      // The coordinator's own options (pass, Spotlight, remove…) stay on the Members screen.
      ...(owner
        ? [{ label: 'Member Options', icon: 'sliders' as IconName, onPress: () => {
            askMemberOptions(p.userId);
            router.back();
          } }]
        : []),
      { label: 'View Full Profile', icon: 'person', onPress: () => openProfile(current) },
      ...(p.setUpBy ? [] : [{ label: `Message ${p.firstName}`, icon: 'bubble' as IconName, onPress: () => void message(current) }]),
      {
        label: `Report ${p.firstName}`,
        destructive: true,
        onPress: () =>
          reportPerson(p.firstName, p.userId, (blocked) => {
            if (blocked) setView((v) => v && { ...v, members: v.members.filter((m) => m.card.userId !== p.userId) });
          }),
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#0A0A0D' }}>
      <StatusBar style="light" />
      {!view ? (
        error ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Capsule label="Try Again" onPress={() => router.replace({ pathname: '/circle/people', params: { circleId, mine } })} />
          </View>
        ) : (
          <Placeholder bottom={insets.bottom} />
        )
      ) : (
        <Animated.FlatList
          data={members}
          keyExtractor={(m) => m.card.userId}
          renderItem={({ item, index: i }) => (
            <Page
              e={item}
              i={i}
              y={y}
              H={H}
              circle={view.name}
              bottom={insets.bottom}
              busy={busy && i === index}
              onProfile={() => openProfile(item)}
              onMessage={() => void message(item)}
            />
          )}
          onScroll={onScroll}
          scrollEventThrottle={16}
          pagingEnabled
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          initialScrollIndex={first}
          getItemLayout={(_, i) => ({ length: H, offset: H * i, index: i })}
          initialNumToRender={2}
          windowSize={3}
          maxToRenderPerBatch={2}
          contentInsetAdjustmentBehavior="never"
          bounces={false}
          ListEmptyComponent={
            <View style={{ height: H, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 8 }}>
              <Text variant="title2" weight="800" style={{ color: WHITE, textAlign: 'center' }}>
                Your circle&apos;s people show here
              </Text>
              <Text variant="subheadline" style={{ color: SOFT, textAlign: 'center' }}>
                As soon as someone chooses to be shown.
              </Text>
            </View>
          }
        />
      )}

      {/* Top: back and more, on glass. A soft shade keeps them clear on bright photos. */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0.38)', 'rgba(0,0,0,0)']}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 110 }}
      />
      <View
        style={{
          position: 'absolute',
          top: insets.top + 8,
          left: 20,
          right: 20,
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <GlassButton icon="back" label="Back" onPhoto size={48} onPress={() => router.back()} />
        {current ? <GlassButton icon="more" label="More" onPhoto size={48} onPress={more} /> : null}
      </View>

      {members.length > 1 ? <Pager count={members.length} index={index} bottom={insets.bottom} /> : null}

      {error ? <Banner message={error} /> : null}
    </View>
  );
}

/** One person: the photo fills the screen, their details sit crisply at the bottom. */
function Page({
  e,
  i,
  y,
  H,
  circle,
  bottom,
  busy,
  onProfile,
  onMessage,
}: {
  e: CircleMemberEntry;
  i: number;
  y: SharedValue<number>;
  H: number;
  circle: string;
  bottom: number;
  busy: boolean;
  onProfile: () => void;
  onMessage: () => void;
}) {
  const reduce = useReducedMotion();
  const p = e.card;
  const at = i * H;

  const photo = useAnimatedStyle(() => {
    if (reduce) return {};
    const d = y.get() - at;
    return {
      transform: [
        { translateY: interpolate(d, [-H, 0, H], [-H * DRIFT, 0, H * DRIFT], Extrapolation.CLAMP) },
        { scale: interpolate(Math.abs(d), [0, H], [1, 1.06], Extrapolation.CLAMP) },
      ],
    };
  });
  const details = useAnimatedStyle(() => {
    const d = y.get() - at;
    return {
      opacity: interpolate(Math.abs(d), [0, H * 0.45], [1, 0], Extrapolation.CLAMP),
      transform: reduce ? [] : [{ translateY: interpolate(d, [-H, 0, H], [70, 0, -70], Extrapolation.CLAMP) }],
    };
  });

  const note = STATE[e.state];
  const eyebrow = (p.newcomer ? 'New here' : note ?? circle ?? '').toUpperCase();
  const quote = p.prompts[0] ? { label: PROFILE_PROMPTS[p.prompts[0].prompt], text: p.prompts[0].answer } : p.bio ? { label: 'About me', text: p.bio } : null;
  const facts: { icon: IconName; text: string }[] = [
    ...(p.work ? [{ icon: 'workLine' as IconName, text: p.work }] : []),
    ...(p.location ? [{ icon: 'pinLine' as IconName, text: p.location }] : []),
    ...(p.intention ? [{ icon: 'heartLine' as IconName, text: p.intention }] : []),
    ...(ID_CHECK && p.verified ? [{ icon: 'shieldLine' as IconName, text: 'ID verified' }] : []),
  ];

  return (
    <View style={{ height: H, overflow: 'hidden' }}>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: -H * DRIFT, height: H * (1 + DRIFT * 2) }, photo]}>
        <PersonPhoto userId={p.userId} position={p.photos[0] ?? 0} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.88)']}
        locations={[0.32, 0.58, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Animated.View
        style={[{ position: 'absolute', left: 28, right: 76, bottom: bottom + 36, gap: 14 }, details]}
      >
        {eyebrow ? (
          <Text variant="caption1" weight="800" style={{ color: SOFT, letterSpacing: 2.6 }} numberOfLines={1}>
            {eyebrow}
          </Text>
        ) : null}

        <Text style={{ fontFamily: serif, fontSize: 46, lineHeight: 52, fontWeight: '700', color: WHITE }} numberOfLines={1} adjustsFontSizeToFit>
          {p.firstName}
          {p.age ? <Text style={{ fontFamily: serif, fontSize: 46, fontWeight: '400', color: SOFT }}>{`, ${p.age}`}</Text> : null}
        </Text>

        {facts.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 }}>
            {facts.map((f) => (
              <View key={f.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={f.icon} size={15} color={SOFT} />
                <Text variant="subheadline" weight="600" style={{ color: SOFT }} numberOfLines={1}>
                  {f.text}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {quote ? (
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
            <View style={{ width: 3, borderRadius: 2, backgroundColor: WHITE }} />
            <View style={{ flex: 1, gap: 8 }}>
              <Text variant="caption2" weight="800" style={{ color: SOFT, letterSpacing: 1.6 }} numberOfLines={1}>
                {quote.label.toUpperCase()}
              </Text>
              <Text style={{ fontFamily: serif, fontSize: 22, lineHeight: 30, fontWeight: '600', color: WHITE }} numberOfLines={4}>
                {quote.text}
              </Text>
            </View>
          </View>
        ) : null}

        <Text variant="footnote" style={{ color: SOFT }} numberOfLines={1}>
          {p.setUpBy ? `Profile set up by ${p.setUpBy}` : p.vouch}
        </Text>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          <Capsule label="View Profile" filled onPress={onProfile} />
          {/* A profile shown before its owner joined (ADR 0055) can't be messaged yet. */}
          {p.setUpBy ? null : <Capsule label={busy ? 'Opening…' : 'Message'} onPress={onMessage} disabled={busy} />}
        </View>
      </Animated.View>
    </View>
  );
}

function Capsule({ label, filled, disabled, onPress }: { label: string; filled?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        height: 44,
        paddingHorizontal: 22,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: WHITE,
        backgroundColor: filled ? WHITE : 'transparent',
        opacity: disabled ? 0.6 : 1,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Text variant="subheadline" weight="700" style={{ color: filled ? '#0A0A0D' : WHITE }}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Where you are, as a glass pill of dots on the right: the current person is a long bar. With many
 * people it shows a window of five, the ones at the edges smaller, like iOS.
 */
function Pager({ count, index, bottom }: { count: number; index: number; bottom: number }) {
  const span = Math.min(5, count);
  const from = Math.max(0, Math.min(index - Math.floor(span / 2), count - span));
  const dots = Array.from({ length: span }, (_, k) => from + k);
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={`${index + 1} of ${count}`}
      style={{ position: 'absolute', right: 18, bottom: bottom + 150 }}
    >
      <Glass onPhoto style={{ width: 30, paddingVertical: 12, borderRadius: 15, alignItems: 'center', gap: 7 }}>
        {dots.map((d, k) => {
          const on = d === index;
          const edge = !on && ((k === 0 && from > 0) || (k === span - 1 && from + span < count));
          const size = edge ? 5 : 7;
          return (
            <Animated.View
              key={d}
              layout={LinearTransition.springify().damping(18).stiffness(220)}
              style={{
                width: on ? 8 : size,
                height: on ? 26 : size,
                borderRadius: 4,
                backgroundColor: on ? WHITE : 'rgba(255,255,255,0.5)',
              }}
            />
          );
        })}
      </Glass>
    </View>
  );
}

/** While loading: the page's own shape, in soft bars on the dark screen. */
function Placeholder({ bottom }: { bottom: number }) {
  const bar = (w: number | `${number}%`, h: number, r = 6) => <View style={{ width: w, height: h, borderRadius: r, backgroundColor: 'rgba(255,255,255,0.08)' }} />;
  return (
    <View style={{ flex: 1, backgroundColor: '#141418' }}>
      <View style={{ position: 'absolute', left: 28, right: 76, bottom: bottom + 36, gap: 14 }}>
        {bar(90, 10)}
        {bar('62%', 40, 10)}
        {bar('48%', 14)}
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
          {bar(3, 96, 2)}
          <View style={{ flex: 1, gap: 10 }}>
            {bar('40%', 10)}
            {bar('100%', 18)}
            {bar('84%', 18)}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          {bar(130, 44, 22)}
          {bar(110, 44, 22)}
        </View>
      </View>
    </View>
  );
}

/** Your own circle, as the coordinator: the members whose profile is active, in the same shape. */
async function ownCircle(id: string | undefined): Promise<CirclePeopleView> {
  const r = await api<{ circle: MyCircleView | null }>(minePath('', id ?? null));
  const members: CircleMemberEntry[] = (r.circle?.members ?? []).flatMap((m) =>
    m.person ? [{ card: m.person, state: 'NEW' as const, conversationId: null, canLike: false }] : [],
  );
  return { circleId: r.circle?.circle.id ?? id ?? '', name: r.circle?.circle.name ?? '', members, fresh: 0 };
}
