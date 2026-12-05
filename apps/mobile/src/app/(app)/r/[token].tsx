import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion, FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ReferralReceived } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { forgetReferral } from '@/lib/pending-link';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { haptic, Loading, Text } from '@/ui/primitives';

const TEAL: [string, string, string] = ['#5BE0C2', '#2BB59B', '#14907F'];

/**
 * A referral link opened in the app (alarina://r/<token>, or the web link once universal links
 * are set up). Shows who it's from and their note; taking a look is not a commitment, and the
 * person themselves is only ever shown as an anonymous preview (ADR 0005, 0006).
 */
export default function ReferralLink() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { token } = useLocalSearchParams<{ token: string }>();
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token ?? '');
  const [ref, setRef] = useState<ReferralReceived>();
  const [loadError, setLoadError] = useState<string | undefined>(valid ? undefined : "This link isn't valid. Ask your friend to send a new one.");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    forgetReferral();
    if (!valid) return;
    api<ReferralReceived>('/network-referrals/view', { method: 'POST', body: { token } })
      .then(setRef)
      .catch((e: unknown) => setLoadError(errorMessage(e)));
  }, [token, valid]);

  async function accept() {
    setBusy(true);
    setError(undefined);
    try {
      await api('/network-referrals/accept', { method: 'POST', body: { token } });
      haptic.success();
      router.replace('/refer');
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
      setBusy(false);
    }
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace('/discover'));

  if (!ref && !loadError) return <Loading />;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.md, paddingBottom: insets.bottom + 140, paddingHorizontal: space.lg, gap: space.lg }}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={{ alignSelf: 'flex-end', width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
          <Icon name="close" size={14} color={c.secondaryLabel} />
        </Pressable>

        {loadError ? (
          <View style={{ alignItems: 'center', gap: space.md, paddingTop: 60 }}>
            <Icon name="link" size={26} color={c.secondaryLabel} />
            <Text weight="800" align="center" style={{ fontSize: 24, fontFamily: rounded }}>
              This link isn&apos;t working
            </Text>
            <Text variant="subheadline" color="secondaryLabel" align="center">
              {loadError}
            </Text>
          </View>
        ) : ref ? (
          <>
            <Animated.View entering={reduce ? undefined : FadeIn.duration(180)} style={{ alignSelf: 'center', width: 84, height: 84, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
              <LinearGradient colors={TEAL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <Icon name="arrows" size={32} color="#FFFFFF" />
            </Animated.View>
            <Animated.View entering={reduce ? undefined : FadeInDown.delay(80)} style={{ gap: space.sm, alignItems: 'center' }}>
              <Text variant="footnote" weight="700" style={{ color: TEAL[2], letterSpacing: 1 }}>
                PRIVATE REFERRAL
              </Text>
              <Text weight="800" align="center" style={{ fontSize: 28, lineHeight: 33, letterSpacing: -0.4, fontFamily: rounded }}>
                {ref.fromName} would like your help
              </Text>
              <Text variant="callout" color="secondaryLabel" align="center">
                They have a single friend and wonder if you know someone suitable.
              </Text>
            </Animated.View>

            {ref.note ? (
              <Animated.View entering={reduce ? undefined : FadeInDown.delay(140)} style={{ flexDirection: 'row', gap: space.sm, padding: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: c.surface }}>
                <Icon name="quote" size={14} color={TEAL[2]} />
                <Text style={{ flex: 1, fontSize: 17, lineHeight: 25, fontFamily: rounded }}>{ref.note}</Text>
              </Animated.View>
            ) : null}

            <Animated.View entering={reduce ? undefined : FadeInDown.delay(200)} style={{ gap: space.sm, padding: space.lg, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: `${TEAL[1]}14` }}>
              {[
                { icon: 'eye' as const, text: 'You’ll see an anonymous preview, never their name or contact.' },
                { icon: 'hand' as const, text: 'Taking a look commits you to nothing.' },
                { icon: 'lock' as const, text: 'Anyone you suggest decides for themselves.' },
              ].map((l) => (
                <View key={l.text} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Icon name={l.icon} size={13} color={TEAL[2]} />
                  <Text variant="subheadline" style={{ flex: 1 }}>
                    {l.text}
                  </Text>
                </View>
              ))}
            </Animated.View>
            {error ? (
              <Text variant="footnote" weight="600" align="center" style={{ color: c.red }}>
                {error}
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {ref ? (
        <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: insets.bottom + space.md, gap: space.sm }}>
          <Pressable
            onPress={() => {
              haptic.impact();
              void accept();
            }}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => ({ borderRadius: 27, opacity: busy ? 0.6 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] })}
          >
            <LinearGradient colors={TEAL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
                {busy ? 'Opening…' : 'Take a look'}
              </Text>
            </LinearGradient>
          </Pressable>
          <Pressable onPress={close} accessibilityRole="button" style={({ pressed }) => ({ height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Text variant="headline" weight="600" color="secondaryLabel">
              Not now
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
