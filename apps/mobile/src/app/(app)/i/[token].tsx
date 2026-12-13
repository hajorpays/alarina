import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { CircleInviteClaim } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Loading, Text } from '@/ui/primitives';

/**
 * A circle invite link opened in the app (alarina://i/<token>, ADR 0037). It becomes your circle
 * invite, then the circle opens so you can say yes. The link is the secret: never logged.
 */
export default function InviteLink() {
  const c = useColors();
  const { token } = useLocalSearchParams<{ token: string }>();
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token ?? '');
  const [error, setError] = useState<string | undefined>(valid ? undefined : 'This invite link isn’t valid. Ask your friend to send a new one.');

  useEffect(() => {
    if (!valid) return;
    api<CircleInviteClaim>('/circles/email-invites/claim', { method: 'POST', body: { token } })
      .then(({ circleId }) => router.replace({ pathname: '/circle/[id]', params: { id: circleId } }))
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [token, valid]);

  if (!error) return <Loading kind="hero" />;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl, backgroundColor: c.background }}>
      <Icon name="link" size={30} color={c.secondaryLabel} />
      <Text variant="title3" weight="700" align="center">
        {error}
      </Text>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/discover'))}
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
