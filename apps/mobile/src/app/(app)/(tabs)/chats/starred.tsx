import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { StarredMessage } from '@alarina/shared';
import { api } from '@/lib/api';
import { chatListTime } from '@/lib/format';
import { useLoad } from '@/lib/use-load';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Banner, EmptyState, haptic, Loading, Text } from '@/ui/primitives';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { describe, kindIcon } from '@/features/chat-ui';

/** Messages you starred, newest star first. Only you see your stars. */
export default function Starred() {
  const c = useColors();
  const { conversation } = useLocalSearchParams<{ conversation?: string }>();
  const { data, error, refreshing, refresh } = useLoad(() => api<StarredMessage[]>('/conversations/starred'));
  const items = (data ?? []).filter((s) => !conversation || s.conversationId === conversation);

  return (
    <>
      <Stack.Screen options={{ title: 'Starred', headerLargeTitleEnabled: false }} />
      {!data && !error ? (
        <Loading kind="chats" />
      ) : (
        <RefreshScroll onRefresh={refresh} refreshing={refreshing} style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 120 }} contentInsetAdjustmentBehavior="automatic">
          {error ? <Banner message={error} /> : null}
          {items.length ? (
            items.map((s) => {
              const icon = kindIcon(s.message.kind);
              return (
                <Pressable
                  key={s.message.id}
                  onPress={() => {
                    haptic.tap();
                    router.push(`/chats/${s.conversationId}`);
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => ({ gap: 6, padding: space.lg, borderRadius: 20, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator })}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <Text variant="subheadline" weight="700" numberOfLines={1} style={{ flex: 1 }}>
                      {s.message.mine ? 'You' : (s.message.senderName ?? s.name ?? 'Them')}
                      <Text variant="subheadline" color="tertiaryLabel">{`  ·  ${s.name ?? 'Chat'}`}</Text>
                    </Text>
                    <Text variant="caption1" color="tertiaryLabel">
                      {chatListTime(s.message.sentAt)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {icon ? <Icon name={icon} size={13} color={c.secondaryLabel} /> : null}
                    <Text variant="body" numberOfLines={4} style={{ flexShrink: 1 }}>
                      {describe(s.message)}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          ) : (
            <EmptyState icon="star" title="No starred messages" message="Press and hold a message, then tap Star to keep it here." />
          )}
        </RefreshScroll>
      )}
    </>
  );
}
