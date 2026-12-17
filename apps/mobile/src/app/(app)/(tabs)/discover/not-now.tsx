import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { UNDO_NOT_NOW_HOURS, type PersonCard } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { bringToFront } from '@/lib/deck';
import { nameAge, rememberPeople } from '@/lib/people';
import { useLoad } from '@/lib/use-load';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { PersonPhoto } from '@/ui/kit';
import { Banner, Button, EmptyState, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { usePlus } from '@/lib/plus';
import { PlusSheet } from '@/features/plus-sheet';

/**
 * Second thoughts: everyone you said "Not now" to in the last day. Taking one back puts them at
 * the front of Discover again. Only you see this; nobody is ever told.
 */
export default function SecondThoughts() {
  const c = useColors();
  const { data, setData, error, setError, refreshing, refresh, reload } = useLoad(async () => {
    const list = await api<PersonCard[]>('/discover/not-now');
    rememberPeople(list);
    return list;
  });
  const [busy, setBusy] = useState<string>();
  const [back, setBack] = useState(0);
  const plus = usePlus();
  const [sheet, setSheet] = useState(false);

  async function takeBack(p: PersonCard) {
    setBusy(p.userId);
    setError(undefined);
    try {
      await api(`/discover/${p.userId}/undo`, { method: 'POST' });
      haptic.success();
      bringToFront(p.userId);
      setData((d) => d?.filter((x) => x.userId !== p.userId));
      setBack((n) => n + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  // Taking back a Not now is part of Plus (ADR 0065 §2.6), e.g. after a trial ends.
  if (plus && !plus.plus) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: c.background, padding: space.lg, gap: space.md }}>
        <EmptyState icon="undo" title="Second thoughts, with Plus" message="Take back a Not now within a day, and keep going in Discover." />
        {plus.paywall ? <Button title="See Plus" onPress={() => setSheet(true)} /> : null}
        <Button kind="tinted" title="Back to Discover" onPress={() => router.back()} />
        <PlusSheet feature="UNDO" visible={sheet} onClose={() => setSheet(false)} />
      </View>
    );
  }
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="grid" />;

  return (
    <RefreshScroll onRefresh={refresh} refreshing={refreshing} style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingBottom: 60, gap: space.lg }}>
      <View style={{ gap: 4, paddingTop: space.sm }}>
        <Text variant="title1" weight="800">
          People you skipped
        </Text>
        <Text variant="subheadline" color="secondaryLabel">
          You said Not now to them in the last {UNDO_NOT_NOW_HOURS} hours. Changed your mind? Only you see this.
        </Text>
      </View>
      {error ? <Banner message={error} /> : null}

      {data.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          {data.map((p) => (
            <View key={p.userId} style={{ width: '47.5%', borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
              <Pressable onPress={() => router.push({ pathname: '/person/[id]', params: { id: p.userId } })} accessibilityRole="button" accessibilityLabel={`See ${p.firstName}'s profile`}>
                <PersonPhoto userId={p.userId} style={{ width: '100%', aspectRatio: 0.8 }} />
                <LinearGradient colors={['transparent', 'rgba(0,0,0,0.6)']} locations={[0.55, 1]} style={{ position: 'absolute', inset: 0 }} />
                <Text variant="headline" weight="800" numberOfLines={1} style={{ position: 'absolute', left: space.md, right: space.md, bottom: space.sm, color: '#FFFFFF' }}>
                  {nameAge(p)}
                </Text>
              </Pressable>
              <View style={{ padding: space.sm }}>
                <Button size="small" kind="tinted" icon="undo" title={busy === p.userId ? 'Undoing…' : 'Undo'} disabled={!!busy} onPress={() => void takeBack(p)} />
              </View>
            </View>
          ))}
        </View>
      ) : (
        <EmptyState
          icon={back ? 'check' : 'undo'}
          title={back ? 'Back in Discover' : 'All clear'}
          message={back ? "They're first in line when you go back." : 'Anyone you say Not now to waits here for a day, in case you change your mind.'}
        />
      )}

      {back ? <Button title="Back to Discover" onPress={() => router.back()} /> : null}
    </RefreshScroll>
  );
}
