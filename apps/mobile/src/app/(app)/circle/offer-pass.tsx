import { LinearGradient } from 'expo-linear-gradient';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PASS_OFFER_DAYS, type FriendView, type MyCircleView, type PassOfferDays } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { minePath } from '@/features/active-circle';
import { FriendAvatar } from '@/features/friend-ui';
import { Segmented } from '@/features/circle-ui';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { Icon } from '@/ui/icon';
import { Glass } from '@/ui/kit';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Banner, EmptyState, ErrorState, haptic, Loading, Text } from '@/ui/primitives';
import { matches, NoResults, SearchField } from '@/ui/search-field';
import { sharePassLink } from '@/features/circle-link';

const COLORS: [string, string, string] = ['#F2454B', '#F2454B', '#F2454B'];
const LABEL: Record<PassOfferDays, string> = { 1: '1 day', 3: '3 days', 7: '1 week' };

/**
 * Give a friend outside your circle a pass (ADR 0049). You pick how long; it starts when they say
 * yes. You only ever see "Offered": never whether they said yes or no.
 */
export default function OfferPass() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { data, setData, error, setError, refreshing, refresh, reload } = useLoad(async () => {
    const [circle, friends] = await Promise.all([api<{ circle: MyCircleView | null }>(minePath()).then((r) => r.circle), api<FriendView[]>('/circles/friends')]);
    return { circle, friends };
  });
  const [chosen, setChosen] = useState<string>();
  const [days, setDays] = useState<PassOfferDays>(3);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string>();

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const circle = data.circle;
  const members = new Set(circle?.members.map((m) => m.userId) ?? []);
  const offered = circle?.passOffers ?? [];
  const offeredIds = new Set(offered.map((o) => o.userId));
  // Everyone in the circle already sees everyone here.
  const outside = data.friends.filter((f) => !members.has(f.userId) && !offeredIds.has(f.userId));
  const shown = outside.filter((f) => matches(f.name, q));
  const pick = outside.find((f) => f.userId === chosen);

  async function send() {
    if (!pick || !circle) return;
    setBusy(true);
    setError(undefined);
    try {
      const next = await api<MyCircleView>('/circles/mine/pass-offers', { method: 'POST', body: { circleId: circle.circle.id, friendId: pick.userId, days } });
      haptic.success();
      setData((d) => (d ? { ...d, circle: next } : d));
      setSent(pick.name.split(' ')[0]);
      setChosen(undefined);
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  /** For someone not on Alárinà yet: a one-use link you send yourself. */
  async function shareLink() {
    if (!circle) return;
    haptic.tap();
    setError(undefined);
    if (await sharePassLink(circle.circle.id, days)) void reload();
  }

  function stopLink(id: string) {
    confirm('Stop this link?', 'Nobody can use it after this.', 'Stop Link', () =>
      void api<MyCircleView>(`/circles/mine/pass-links/${id}`, { method: 'DELETE' })
        .then((next) => setData((d) => (d ? { ...d, circle: next } : d)))
        .catch((e: unknown) => setError(errorMessage(e))),
    );
  }

  function withdraw(id: string, name: string) {
    confirm(`Take back ${name.split(' ')[0]}’s pass?`, 'If it has started, it ends now.', 'Take Back', () =>
      void api<MyCircleView>(`/circles/mine/pass-offers/${id}`, { method: 'DELETE' })
        .then((next) => setData((d) => (d ? { ...d, circle: next } : d)))
        .catch((e: unknown) => setError(errorMessage(e))),
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: 'Pass for a Friend' }} />
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: insets.bottom + 120, gap: space.lg }}>
        <Text variant="subheadline" color="secondaryLabel" align="center" style={{ marginHorizontal: space.xxl, marginTop: space.md }}>
          A friend outside {circle?.circle.name ?? 'your circle'} browses the singles who chose to be shown to visitors. It starts when they say yes.
        </Text>

        {error ? <Banner message={error} /> : null}
        {sent ? (
          <Animated.View entering={reduce ? undefined : FadeIn.duration(220)} style={{ marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: c.tintedFill }}>
            <Icon name="check" size={15} color={c.tint} />
            <Text variant="subheadline" weight="600" style={{ flex: 1 }}>
              {`Offered to ${sent}. It starts when they say yes.`}
            </Text>
          </Animated.View>
        ) : null}

        {!circle ? (
          <EmptyState icon="people" title="Start your circle first" message="Then you can offer friends a pass." />
        ) : (
          <>
            <View style={{ gap: space.sm }}>
              <Text variant="footnote" weight="700" color="secondaryLabel" style={{ marginHorizontal: space.xl }}>
                HOW LONG
              </Text>
              <Segmented<string> value={String(days)} onChange={(v) => setDays(Number(v) as PassOfferDays)} options={PASS_OFFER_DAYS.map((d) => ({ key: String(d), label: LABEL[d] }))} />
            </View>

            <View style={{ gap: space.sm }}>
              <Text variant="title3" weight="800" style={{ marginHorizontal: space.xl, fontFamily: rounded }}>
                Who&apos;s it for?
              </Text>
              {outside.length ? <SearchField value={q} onChange={setQ} placeholder="Search friends" style={{ marginHorizontal: space.lg }} /> : null}
              {outside.length && !shown.length ? <NoResults query={q} /> : null}
              {!outside.length ? (
                <EmptyState icon="personAdd" title="No friends outside your circle" message="Add friends with your friend code, or share a pass link below." />
              ) : (
                <View style={{ marginHorizontal: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
                  {shown.map((f, i) => {
                    const on = chosen === f.userId;
                    return (
                      <Pressable
                        key={f.userId}
                        onPress={() => {
                          haptic.tap();
                          setChosen(on ? undefined : f.userId);
                          setSent(undefined);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={f.name}
                        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10, borderTopWidth: i ? 0.5 : 0, borderTopColor: c.separator, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
                      >
                        <FriendAvatar f={f} size={44} />
                        <Text variant="body" weight="600" style={{ flex: 1 }} numberOfLines={1}>
                          {f.name}
                        </Text>
                        <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 1.5, borderColor: c.tertiaryLabel, backgroundColor: on ? c.tint : 'transparent' }}>
                          {on ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            <Pressable
              onPress={() => void shareLink()}
              accessibilityRole="button"
              accessibilityLabel={`Share a ${LABEL[days]} pass link with a friend not on Alárinà`}
              style={({ pressed }) => ({ marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface })}
            >
              <View style={{ width: 28, alignItems: 'center' }}>
                <Icon name="link" size={20} color={c.label} weight="regular" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="body" weight="700">
                  Not on Alárinà yet?
                </Text>
                <Text variant="footnote" color="secondaryLabel">
                  {`Share a one-use link for a ${LABEL[days]} pass. It starts when they sign up and say yes.`}
                </Text>
              </View>
              <Icon name="share" size={16} color={c.tint} />
            </Pressable>

            {circle.passLinks.length ? (
              <View style={{ gap: space.sm }}>
                <Text variant="title3" weight="800" style={{ marginHorizontal: space.xl, fontFamily: rounded }}>
                  Links not opened yet
                </Text>
                <View style={{ marginHorizontal: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
                  {circle.passLinks.map((l, i) => (
                    <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12, borderTopWidth: i ? 0.5 : 0, borderTopColor: c.separator }}>
                      <Icon name="link" size={17} color={c.secondaryLabel} />
                      <Text variant="body" weight="600" style={{ flex: 1 }}>
                        {`${LABEL[l.days as PassOfferDays] ?? `${l.days} days`} pass link`}
                      </Text>
                      <Pressable onPress={() => stopLink(l.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Stop this link">
                        <Text variant="subheadline" weight="600" style={{ color: c.red }}>
                          Stop
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {offered.length ? (
              <View style={{ gap: space.sm }}>
                <Text variant="title3" weight="800" style={{ marginHorizontal: space.xl, fontFamily: rounded }}>
                  Offered
                </Text>
                <View style={{ marginHorizontal: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
                  {offered.map((o, i) => (
                    <Animated.View key={o.id} entering={reduce ? undefined : FadeInDown.duration(240)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12, borderTopWidth: i ? 0.5 : 0, borderTopColor: c.separator }}>
                      <Icon name="ticket" size={17} color={c.tint} />
                      <View style={{ flex: 1 }}>
                        <Text variant="body" weight="600" numberOfLines={1}>
                          {o.name}
                        </Text>
                        <Text variant="footnote" color="secondaryLabel">
                          {`${LABEL[o.days as PassOfferDays] ?? `${o.days} days`} · Offered`}
                        </Text>
                      </View>
                      <Pressable onPress={() => withdraw(o.id, o.name)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Take back ${o.name}'s pass`}>
                        <Text variant="subheadline" weight="600" style={{ color: c.red }}>
                          Take Back
                        </Text>
                      </Pressable>
                    </Animated.View>
                  ))}
                </View>
              </View>
            ) : null}
          </>
        )}
      </RefreshScroll>

      {circle && outside.length ? (
        <Glass style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: insets.bottom + space.md, borderRadius: radius.capsule, padding: 6 }}>
          <Pressable
            onPress={() => {
              haptic.impact();
              void send();
            }}
            disabled={!pick || busy}
            accessibilityRole="button"
            accessibilityLabel={pick ? `Offer ${pick.name} a pass for ${LABEL[days]}` : 'Choose a friend'}
            style={({ pressed }) => ({ borderRadius: 26, opacity: !pick ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}
          >
            <LinearGradient colors={COLORS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Icon name="ticket" size={15} color="#FFFFFF" />
              <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
                {busy ? 'Sending…' : pick ? `Offer ${pick.name.split(' ')[0]} ${LABEL[days]}` : 'Choose a friend'}
              </Text>
            </LinearGradient>
          </Pressable>
        </Glass>
      ) : null}
    </View>
  );
}
