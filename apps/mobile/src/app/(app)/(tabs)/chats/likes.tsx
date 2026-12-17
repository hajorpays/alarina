import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { IncomingInterest, LikesSummary } from '@alarina/shared';
import { api } from '@/lib/api';
import { rememberLikes, rememberPeople } from '@/lib/people';
import { usePlus } from '@/lib/plus';
import { useLoad } from '@/lib/use-load';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { EmptyState, ErrorState, Loading, Text } from '@/ui/primitives';
import { Display, Em } from '@/ui/vibe';
import { LikeCard, LikesMoment } from '@/features/likes-ui';
import { PlusSheet } from '@/features/plus-sheet';

/**
 * Likes You (Plus, ADR 0065 §2.1): everyone waiting on your answer, newest first, to answer in
 * any order. Free members see the count and meet the same people one by one in Discover.
 */
export default function Likes() {
  const c = useColors();
  const plus = usePlus();
  const [sheet, setSheet] = useState(false);
  const { data, error, reload, refresh, refreshing } = useLoad(async () => {
    const summary = await api<LikesSummary>('/interests/summary');
    if (!summary.unlocked) return { summary, likes: [] as IncomingInterest[] };
    const likes = await api<IncomingInterest[]>('/interests');
    rememberPeople(likes.map((l) => l.person));
    rememberLikes(likes);
    return { summary, likes };
  });

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="grid" />;
  const { summary, likes } = data;
  const toDiscover = () => router.navigate('/discover');

  return (
    <RefreshScroll onRefresh={refresh} refreshing={refreshing} style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ paddingBottom: 120, gap: space.lg }}>
      <View style={{ paddingHorizontal: space.xl, paddingTop: space.md, gap: 4 }}>
        <Display variant="title">
          {summary.count ? (
            <>
              <Em>{summary.count}</Em>
              {summary.count === 1 ? ' person likes you' : ' people like you'}
            </>
          ) : (
            'Likes you'
          )}
        </Display>
        <Text variant="subheadline" color="secondaryLabel">
          {summary.unlocked ? 'Answer in any order. Only you see this.' : 'You’ll meet them one by one in Discover.'}
        </Text>
      </View>

      {!summary.unlocked && summary.count ? (
        <LikesMoment count={summary.count} offer={!!plus?.paywall && !plus.plus} onSeeAll={() => setSheet(true)} onDiscover={toDiscover} />
      ) : likes.length ? (
        <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
          {likes.map((l, i) => (
            <LikeCard
              key={l.id}
              like={l}
              index={i}
              onPress={() => router.push({ pathname: '/person/[id]', params: { id: l.person.userId, from: 'likes', interestId: l.id } })}
            />
          ))}
        </View>
      ) : (
        <EmptyState icon="heart" title="Your likes will land here" message="Keep saying Interested in Discover. When someone likes you back, they show up here first." />
      )}

      <PlusSheet feature="LIKES" visible={sheet} onClose={() => setSheet(false)} />
    </RefreshScroll>
  );
}
