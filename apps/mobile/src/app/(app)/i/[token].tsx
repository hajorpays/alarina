import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import type { CircleInviteClaim, InviteOpenResult } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { DUR, EASE_IN, STAGGER } from '@/ui/motion';
import { Button, haptic, Loading, Text } from '@/ui/primitives';

type Done = { kind: 'FRIEND'; friendId: string; name: string } | { kind: 'JOINED' } | { kind: 'UNDONE'; name: string };

/**
 * A private invite link opened in the app (alarina://i/<token>). A circle invite becomes your
 * circle invite and the circle opens so you can say yes (ADR 0037). A friend's private link makes
 * you friends at once, with Undo. The link is the secret: never logged.
 */
export default function InviteLink() {
  const c = useColors();
  const { token } = useLocalSearchParams<{ token: string }>();
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token ?? '');
  const [error, setError] = useState<string | undefined>(valid ? undefined : 'This invite link isn’t valid. Ask your friend to send a new one.');
  const [done, setDone] = useState<Done>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!valid) return;
    (async () => {
      const opened = await api<InviteOpenResult>('/invitations/open', { method: 'POST', body: { token } });
      if (opened.kind === 'CIRCLE') {
        const { circleId } = await api<CircleInviteClaim>('/circles/email-invites/claim', { method: 'POST', body: { token } });
        router.replace({ pathname: '/circle/[id]', params: { id: circleId } });
        return;
      }
      haptic.success();
      setDone(opened);
    })().catch((e: unknown) => setError(errorMessage(e)));
  }, [token, valid]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/circles'));

  async function undo(friendId: string, name: string) {
    setBusy(true);
    try {
      await api(`/friends/${friendId}`, { method: 'DELETE' });
      haptic.tap();
      setDone({ kind: 'UNDONE', name });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const first = done.kind === 'JOINED' ? '' : done.name.split(' ')[0];
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl, backgroundColor: c.background }}>
        {done.kind === 'FRIEND' ? (
          <Animated.View entering={FadeIn.duration(DUR.base).easing(EASE_IN)} style={{ width: 112, height: 112, borderRadius: 56, padding: 4, backgroundColor: c.tint }}>
            <PersonPhoto userId={done.friendId} style={{ flex: 1, borderRadius: 52 }} />
          </Animated.View>
        ) : (
          <Icon name={done.kind === 'UNDONE' ? 'personAdd' : 'heart'} size={34} color={c.tint} />
        )}
        <Animated.View entering={FadeInDown.delay(STAGGER).duration(DUR.base).easing(EASE_IN)} style={{ alignItems: 'center', gap: space.xs }}>
          <Text variant="title2" weight="800" align="center">
            {done.kind === 'FRIEND' ? `You and ${first} are friends` : done.kind === 'UNDONE' ? 'Undone' : 'You’re in'}
          </Text>
          <Text variant="subheadline" color="secondaryLabel" align="center" style={{ maxWidth: 300 }}>
            {done.kind === 'FRIEND'
              ? 'From their private link. Find each other in Circles.'
              : done.kind === 'UNDONE'
                ? `You and ${first} aren’t friends. You can add each other anytime.`
                : 'Welcome. Your friends are a tap away in Circles.'}
          </Text>
        </Animated.View>
        <View style={{ alignSelf: 'stretch', gap: space.sm, maxWidth: 360, width: '100%', marginTop: space.md }}>
          <Button title="Done" onPress={close} />
          {done.kind === 'FRIEND' ? <Button title={busy ? 'Undoing…' : 'Undo'} kind="plain" disabled={busy} onPress={() => void undo(done.friendId, done.name)} /> : null}
        </View>
      </View>
    );
  }

  if (!error) return <Loading kind="hero" />;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl, backgroundColor: c.background }}>
      <Icon name="link" size={30} color={c.secondaryLabel} />
      <Text variant="title3" weight="700" align="center">
        {error}
      </Text>
      <Pressable
        onPress={close}
        accessibilityRole="button"
        style={({ pressed }) => ({ height: 50, paddingHorizontal: space.xl, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, opacity: pressed ? 0.85 : 1 })}
      >
        <Text variant="headline" weight="700" style={{ color: c.background }}>
          Close
        </Text>
      </Pressable>
    </View>
  );
}
