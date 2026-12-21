import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { NIGERIAN_STATES, type DirectoryEntry, type NigerianState } from '@alarina/shared';
import { api } from '@/lib/api';
import { useScreen } from '@/lib/screen';
import { useLoad } from '@/lib/use-load';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { CircleCard, JoinOrVisit } from '@/features/circle-cards';

const SHOWN = 6;

/**
 * Listed circles worth a first look, for someone who isn't in a circle yet: their own state first,
 * then anywhere. Each card has Visit (a browse pass) and Ask to join, so day one is never a dead end.
 */
export async function circlesToExplore(state: NigerianState | null): Promise<{ near: boolean; list: DirectoryEntry[] }> {
  const all = (await api<DirectoryEntry[]>('/circles/directory')).filter((e) => !e.yours);
  const near = state ? all.filter((e) => e.state === state) : [];
  if (near.length) return { near: true, list: [...near, ...all.filter((e) => e.state !== state)].slice(0, SHOWN) };
  return { near: false, list: all.slice(0, SHOWN) };
}

/** "Circles near you" on Discover for newcomers. Says nothing at all when there's nothing to show. */
export function NearYouCircles({ state }: { state: NigerianState | null }) {
  const c = useColors();
  const { width } = useScreen();
  const { data, refresh } = useLoad(() => circlesToExplore(state));
  if (!data?.list.length) return null;
  const card = Math.min(width * 0.78, 330);
  const place = state ? NIGERIAN_STATES[state] : null;
  return (
    <View style={{ gap: space.sm, marginHorizontal: -space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xl }}>
        <Icon name="pin" size={16} color={c.tint} />
        <View style={{ flex: 1 }}>
          <Text variant="title3" weight="800">
            {data.near ? 'Circles near you' : 'Circles to explore'}
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {data.near && place ? `In ${place}. Visit to look around, or ask to join.` : 'Visit to look around, or ask to join.'}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            haptic.tap();
            router.push('/circle/find');
          }}
          accessibilityRole="button"
          accessibilityLabel="See all circles"
          hitSlop={8}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
            See all
          </Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={card + space.md} decelerationRate="fast" contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        {data.list.map((e) => (
          <CircleCard
            key={e.circleId}
            width={card}
            id={e.circleId}
            cover={e.cover}
            name={e.name}
            owner={e.ownerName}
            bio={e.bio}
            state={e.state ? NIGERIAN_STATES[e.state] : null}
            size={e.membersBand}
            footer={<JoinOrVisit circleId={e.circleId} circleName={e.name} owner={e.ownerName.split(' ')[0]!} prefetch onChanged={() => void refresh()} />}
            onPress={() => router.push({ pathname: '/circle/[id]', params: { id: e.circleId } })}
          />
        ))}
      </ScrollView>
    </View>
  );
}
