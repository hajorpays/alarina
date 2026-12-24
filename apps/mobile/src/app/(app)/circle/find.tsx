import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useScreen } from '@/lib/screen';
import { NIGERIAN_STATES, type DirectoryEntry, type NigerianState, type ParticipantView } from '@alarina/shared';
import { api } from '@/lib/api';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { useLoad } from '@/lib/use-load';
import { radius, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Banner, haptic, Loading, Text } from '@/ui/primitives';
import { SectionTitle } from '@/features/circle-ui';
import { CircleCard, JoinOrVisit } from '@/features/circle-cards';
import { useMatchmakerMode } from '@/lib/participation';

const statusOf = (e: DirectoryEntry) => (e.yours === 'MEMBER' ? 'Joined' : e.yours === 'REQUESTED' ? 'Waiting' : null);
const open = (id: string) => router.push({ pathname: '/circle/[id]', params: { id } });

/**
 * Find a Circle (ADR 0031): recommenders who chose to be listed. Separate from the Circles tab,
 * which only shows circles your people are part of. You join through a member or the coordinator (ADR 0032); looking is all a stranger can do.
 */
export default function FindCircle() {
  const c = useColors();
  const { width } = useScreen();
  // Your own state first ("Near you"), until you pick another place or Everywhere.
  const [picked, setPicked] = useState<NigerianState | 'ALL'>();
  const [q, setQ] = useState('');
  const { data, error, refreshing, refresh } = useLoad(() => api<DirectoryEntry[]>('/circles/directory'));
  const { data: home } = useLoad(() => api<ParticipantView>('/participants/me').then((v) => v.state, () => null));
  // Only singles join or visit; a recommender just looks (ADR 0048).
  const helper = useMatchmakerMode();
  const actions = (e: DirectoryEntry) => (!helper && !e.yours ? <JoinOrVisit circleId={e.circleId} circleName={e.name} owner={e.ownerName.split(' ')[0]!} onChanged={() => void refresh()} /> : undefined);

  const others = (data ?? []).filter((e) => e.yours !== 'OWNER');
  const owns = (data ?? []).some((e) => e.yours === 'OWNER');
  const states = [...new Set(others.flatMap((e) => (e.state ? [e.state] : [])))].sort((a, b) => (a === home ? -1 : b === home ? 1 : NIGERIAN_STATES[a].localeCompare(NIGERIAN_STATES[b])));
  const nearby = !!home && states.includes(home);
  const state = picked === 'ALL' ? undefined : (picked ?? (nearby ? home! : undefined));
  const setState = (s: NigerianState | undefined) => setPicked(s ?? 'ALL');
  const near = !!state && state === home;
  const term = q.trim().toLowerCase();
  const filtering = !!term || (!!state && !near);
  const list = others.filter(
    (e) => (!state || e.state === state) && (!term || e.name.toLowerCase().includes(term) || e.ownerName.toLowerCase().includes(term) || (e.bio ?? '').toLowerCase().includes(term)),
  );
  const popular = others.slice(0, 4);
  const card = width * 0.8;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: '' }} />
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 60 }}>
        <View style={{ paddingHorizontal: space.xl, paddingTop: space.sm, gap: 4 }}>
          <Text variant="largeTitle" weight="800">
            Find a circle
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            Circles run by people who welcome new friends. Each coordinator decides who joins.
          </Text>
          <Pressable
            onPress={() => {
              haptic.tap();
              router.push(owns ? { pathname: '/circle/mine', params: { new: '1' } } : '/circle/mine');
            }}
            accessibilityRole="button"
            style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, marginTop: space.sm, borderRadius: 18, backgroundColor: c.tintedFill, opacity: pressed ? 0.7 : 1 })}
          >
            <Icon name="plus" size={14} color={c.tint} />
            <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
              Start a Circle
            </Text>
          </Pressable>
        </View>

        <View style={{ marginHorizontal: space.lg, marginTop: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 46, paddingHorizontal: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
          <Icon name="search" size={16} color={c.secondaryLabel} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Circle, coordinator or interest"
            placeholderTextColor={c.placeholder}
            returnKeyType="search"
            autoCorrect={false}
            style={[typeRamp.body, { flex: 1, color: c.label, paddingVertical: 0 }]}
          />
          {q ? (
            <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
              <Icon name="close" size={14} color={c.tertiaryLabel} />
            </Pressable>
          ) : null}
        </View>

        {states.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md }}>
            <StateChip label="Everywhere" on={!state} onPress={() => setState(undefined)} />
            {states.map((s) => (
              <StateChip key={s} label={s === home ? `Near you · ${NIGERIAN_STATES[s]}` : NIGERIAN_STATES[s]} on={state === s} onPress={() => setState(state === s ? undefined : s)} />
            ))}
          </ScrollView>
        ) : null}

        {error ? <View style={{ marginTop: space.lg }}><Banner message={error} /></View> : null}

        {!data ? (
          <Loading kind="cards" />
        ) : !filtering && popular.length ? (
          <>
            <SectionTitle title="Popular circles" icon="crown" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={card + space.md} decelerationRate="fast" contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.lg }}>
              {popular.map((e) => (
                <CircleCard key={e.circleId} width={card} id={e.circleId} cover={e.cover} name={e.name} owner={e.ownerName} bio={e.bio} state={e.state ? NIGERIAN_STATES[e.state] : null} size={e.membersBand} status={statusOf(e)} action="View" footer={actions(e)} onPress={() => open(e.circleId)} />
              ))}
            </ScrollView>
          </>
        ) : null}

        {data ? (
          <>
            <SectionTitle title={filtering ? `${list.length} ${list.length === 1 ? 'result' : 'results'}` : near ? `Near you · ${NIGERIAN_STATES[home!]}` : 'All circles'} icon={filtering ? 'search' : near ? 'pin' : 'people'} />
            {list.length ? (
              <View style={{ gap: space.sm, paddingHorizontal: space.lg }}>
                {list.map((e) => (
                  <CircleCard key={e.circleId} compact id={e.circleId} cover={e.cover} name={e.name} owner={e.ownerName} state={e.state ? NIGERIAN_STATES[e.state] : null} size={e.membersBand} status={statusOf(e)} footer={actions(e)} onPress={() => open(e.circleId)} />
                ))}
              </View>
            ) : (
              <Text variant="subheadline" color="secondaryLabel" align="center" style={{ padding: space.xxl }}>
                No circles match. Try another word or place.
              </Text>
            )}
          </>
        ) : null}
      </RefreshScroll>
    </View>
  );
}

function StateChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={{ height: 34, paddingHorizontal: 15, borderRadius: 17, justifyContent: 'center', backgroundColor: on ? c.ink : c.surface }}
    >
      <Text variant="subheadline" weight="600" style={{ color: on ? c.onInk : c.label }}>
        {label}
      </Text>
    </Pressable>
  );
}
