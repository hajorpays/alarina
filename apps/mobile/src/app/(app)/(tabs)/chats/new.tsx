import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import type { FriendView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { messageFriend } from '@/lib/friend-chat';
import { useLoad } from '@/lib/use-load';
import { space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Banner, haptic, Loading, Text } from '@/ui/primitives';

/**
 * New chat (the + on Chats, as WhatsApp's): your friends to message, and Add a Friend at the top.
 * Matches and circle members are messaged from their own pages, so only friends are listed here.
 */
export default function NewChat() {
  const c = useColors();
  const { data, error, setError } = useLoad(() => api<FriendView[]>('/circles/friends'));
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string>();
  const term = q.trim().toLowerCase();
  const friends = (data ?? []).filter((f) => !term || f.name.toLowerCase().includes(term)).sort((a, b) => a.name.localeCompare(b.name));

  async function open(f: FriendView) {
    if (busy) return;
    haptic.tap();
    setBusy(f.userId);
    try {
      router.back();
      await messageFriend(f.userId);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ paddingBottom: 60 }} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
      <View style={{ margin: space.lg, flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 10, borderRadius: 12, borderCurve: 'continuous', backgroundColor: c.fill }}>
        <Icon name="search" size={16} color={c.secondaryLabel} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search friends" placeholderTextColor={c.placeholder} autoCorrect={false} style={[typeRamp.body, { flex: 1, color: c.label, paddingVertical: 0 }]} />
      </View>
      {error ? <Banner message={error} /> : null}

      <Pressable
        onPress={() => {
          haptic.tap();
          router.back();
          router.push('/friends/add');
        }}
        accessibilityRole="button"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, height: 60, paddingHorizontal: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
      >
        <View style={{ width: 44, alignItems: 'center' }}>
          <Icon name="personAdd" size={22} color={c.tint} />
        </View>
        <Text variant="body" weight="600" color="tint">
          Add a Friend
        </Text>
      </Pressable>

      {!data && !error ? (
        <Loading kind="chats" />
      ) : friends.length ? (
        <>
          <Text variant="footnote" weight="600" color="secondaryLabel" style={{ marginHorizontal: space.lg, marginTop: space.md, marginBottom: space.xs }}>
            Your friends
          </Text>
          {friends.map((f, i) => (
            <Pressable
              key={f.userId}
              onPress={() => void open(f)}
              disabled={!!busy}
              accessibilityRole="button"
              accessibilityLabel={`Message ${f.name}`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, backgroundColor: pressed ? c.surfacePressed : 'transparent', opacity: busy && busy !== f.userId ? 0.5 : 1 })}
            >
              <PersonPhoto userId={f.photo ? f.userId : undefined} style={{ width: 44, height: 44, borderRadius: 22 }} />
              <View style={{ flex: 1, height: 60, justifyContent: 'center', paddingRight: space.lg, borderBottomWidth: i === friends.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.separator }}>
                <Text variant="body" weight="600" numberOfLines={1}>
                  {f.name}
                </Text>
              </View>
            </Pressable>
          ))}
        </>
      ) : (
        <Text variant="subheadline" color="secondaryLabel" align="center" style={{ marginHorizontal: space.xl, marginTop: space.lg }}>
          {term ? 'Try another name.' : 'Add a friend and you can message them here.'}
        </Text>
      )}
    </ScrollView>
  );
}
