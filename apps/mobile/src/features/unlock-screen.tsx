import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/lib/session';
import { biometry, type Biometry } from '@/lib/unlock';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Logo } from '@/ui/brand';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

/**
 * Covers the app until Face ID / fingerprint matches (or, when the saved session can't reach the
 * server, offers to try again). Never shows a name or anything from inside the app.
 */
export function UnlockScreen({ ready }: { ready: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { status, unlock, retry, signOut } = useSession();
  const offline = status === 'offline';
  const [bio, setBio] = useState<Biometry>();
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);

  useEffect(() => {
    void biometry().then(setBio);
  }, []);

  const go = useCallback(async () => {
    setBusy(true);
    try {
      if (offline) await retry();
      else if (await unlock()) haptic.success();
    } finally {
      setBusy(false);
    }
  }, [offline, retry, unlock]);

  // Ask for the face straight away, once the launch animation has finished.
  useEffect(() => {
    if (!ready || offline || asked.current) return;
    asked.current = true;
    void go();
  }, [ready, offline, go]);

  const label = offline ? 'Try again' : `Unlock with ${bio?.label ?? 'Face ID'}`;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.background, paddingTop: insets.top, paddingBottom: insets.bottom + space.lg, zIndex: 50 }]}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, paddingHorizontal: space.xl }}>
        <Logo size={44} />
        <Text variant="title2" weight="800" align="center">
          {offline ? 'Can’t connect' : 'MyAlárinà is locked'}
        </Text>
        {offline ? (
          <Text variant="subheadline" color="secondaryLabel" align="center">
            Check your internet. You’re still signed in.
          </Text>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
        <Pressable
          onPress={() => void go()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={({ pressed }) => ({ height: 56, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: c.label, opacity: pressed || busy ? 0.85 : 1 })}
        >
          {busy ? (
            <ActivityIndicator color={c.background} />
          ) : (
            <>
              {offline ? null : <Icon name={bio?.face === false ? 'fingerprint' : 'faceId'} size={22} color={c.background} />}
              <Text variant="headline" weight="700" style={{ color: c.background }}>
                {label}
              </Text>
            </>
          )}
        </Pressable>
        <Pressable onPress={() => void signOut()} accessibilityRole="button" style={({ pressed }) => ({ height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text variant="subheadline" weight="600" color="secondaryLabel">
            Sign in another way
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
