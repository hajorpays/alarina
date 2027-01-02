import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import { NOMINEE_RELATIONSHIPS, type ParticipantView, type ReceivedRecommendation } from '@alarina/shared';
import { ConfirmedLines } from '@/features/vouch-confirms';
import { PhotoPage } from '@/features/vouch-ui';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { ContinueButton } from '@/ui/onboard';
import { Avatar, Banner, Button, cardShadow, ErrorState, haptic, Loading, Text } from '@/ui/primitives';
import { Em } from '@/ui/vibe';

/**
 * Get vouched (ADR 0064). Someone you know brings you in: a recommender lets you into their circle
 * or recommends you. Recommendations waiting for your yes come first. Full screen.
 */
export default function Vouch() {
  const c = useColors();
  const { data, setData, error, reload } = useLoad(async () => {
    const me = await api<ParticipantView>('/participants/me');
    const recs = me.status === 'NOT_STARTED' || me.status === 'WITHDRAWN' ? [] : await api<ReceivedRecommendation[]>('/recommendations/me');
    return { me, recs };
  });
  const [busy, setBusy] = useState<string>();
  const [err, setErr] = useState<string>();
  const header = <Stack.Screen options={{ headerShown: false }} />;

  if (!data)
    return (
      <>
        {header}
        {error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="form" />}
      </>
    );
  const { me, recs } = data;
  const waiting = recs.filter((r) => r.status === 'PENDING');

  async function answer(r: ReceivedRecommendation, yes: boolean) {
    setBusy(r.id);
    setErr(undefined);
    try {
      const next = await api<ReceivedRecommendation[]>(`/recommendations/${r.id}/${yes ? 'accept' : 'decline'}`, { method: 'POST', body: yes ? { shareNote: false } : undefined });
      if (yes) haptic.success();
      const fresh = await api<ParticipantView>('/participants/me');
      setData({ me: fresh, recs: next });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  if (me.vouched && !waiting.length) {
    return (
      <>
        {header}
        <PhotoPage
          photo="coupleSeated"
          kicker="You’re in"
          title={
            <>
              You’re <Em>vouched</Em> for.
            </>
          }
          line="Now you can be open and meet singles who fit."
        >
          <View style={{ paddingHorizontal: space.lg }}>
            <ContinueButton title="Go to Discover" onPress={() => router.navigate('/discover')} />
          </View>
        </PhotoPage>
      </>
    );
  }

  return (
    <>
      {header}
      <PhotoPage
        photo="coupleHug"
        kicker="Get vouched"
        title={
          <>
            Your people <Em>bring you in</Em>.
          </>
        }
        line="Everyone here is vouched for by someone they know."
      >
        {err ? <Banner message={err} inline /> : null}

        {waiting.map((r) => {
          const who = r.recommenderName ?? 'A friend';
          return (
            <View
              key={r.id}
              style={[
                { marginHorizontal: space.lg, marginBottom: space.xl, padding: space.xl, gap: space.lg, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.tint },
                cardShadow(c.shadow),
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <Avatar name={who} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="caption1" weight="800" color="tint" style={{ textTransform: 'uppercase', letterSpacing: 1.1 }}>
                    Vouched for you
                  </Text>
                  <Text variant="title3" weight="800" numberOfLines={1} style={{ fontFamily: rounded }}>
                    {who}
                  </Text>
                  <Text variant="footnote" color="secondaryLabel">
                    {NOMINEE_RELATIONSHIPS[r.relationship]}
                  </Text>
                </View>
              </View>
              {r.confirms.length ? <ConfirmedLines items={r.confirms} as="you" /> : null}
              {r.note ? (
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <RNText style={{ fontSize: 44, lineHeight: 44, fontWeight: '800', color: c.tint, fontFamily: rounded, marginTop: -4 }}>“</RNText>
                  <Text variant="callout" style={{ flex: 1, lineHeight: 23 }} numberOfLines={5}>
                    {r.note}
                  </Text>
                </View>
              ) : null}
              {r.confirms.length ? (
                <Text variant="footnote" color="secondaryLabel">
                  Accept, and the ticks show on your profile, never who said it.
                </Text>
              ) : null}
              <ContinueButton title="Accept" arrow={false} busy={busy === r.id} onPress={() => void answer(r, true)} />
              <Button title="Not now" kind="plain" disabled={busy === r.id} onPress={() => void answer(r, false)} />
            </View>
          );
        })}

        {!me.vouched ? (
          <View style={{ marginHorizontal: space.lg, gap: space.md }}>
            <Text variant="headline" weight="700" style={{ fontFamily: rounded, marginHorizontal: space.xs }}>
              Two ways in
            </Text>
            <Way n={1} title="Join a circle" sub="A recommender friend adds you" onPress={() => router.navigate('/circles')} />
            <Way n={2} title="Get recommended" sub="Add a friend who can vouch" onPress={() => router.push('/friends/add')} />
          </View>
        ) : null}
      </PhotoPage>
    </>
  );
}

/** A big numbered way in: tap to go. */
function Way({ n, title, sub, onPress }: { n: number; title: string; sub: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      style={({ pressed }) => [
        { padding: space.lg, borderRadius: 24, borderCurve: 'continuous', backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center', gap: space.lg, transform: [{ scale: pressed ? 0.98 : 1 }] },
        cardShadow(c.shadow),
      ]}
    >
      <RNText style={{ fontSize: 34, fontWeight: '800', color: c.tint, fontFamily: rounded, width: 28 }}>{n}</RNText>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" weight="700" style={{ fontFamily: rounded }}>
          {title}
        </Text>
        <Text variant="footnote" color="secondaryLabel">
          {sub}
        </Text>
      </View>
      <Icon name="arrowRight" size={17} color={c.tertiaryLabel} weight="bold" />
    </Pressable>
  );
}
