import { Redirect, router } from 'expo-router';
import { ID_CHECK } from '@/lib/config';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import type { VerificationStarted, VerificationView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { ErrorState, haptic, Loading, Text } from '@/ui/primitives';

/**
 * ID check (ADR 0046): NIN and a selfie on the provider's own page, so MyAlárinà never sees either.
 * A verified ID is needed to send messages in a match chat.
 */
/** Hidden for now (ID_CHECK): a link to it goes back to the You tab. */
export default function VerifyRoute() {
  if (!ID_CHECK) return <Redirect href="/profile" />;
  return <VerifyScreen />;
}

function VerifyScreen() {
  const c = useColors();
  const { data, setData, error: loadError, reload } = useLoad(() => api<VerificationView>('/verification/status'));
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!data) return loadError ? <ErrorState message={loadError} onRetry={reload} /> : <Loading kind="form" />;
  const verified = data.status === 'VERIFIED';
  const pending = data.status === 'PENDING';

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      const res = await api<VerificationStarted>('/verification/start', { method: 'POST', body: { consent: true } });
      if (res.redirectUrl) await WebBrowser.openBrowserAsync(res.redirectUrl);
      setData(await api<VerificationView>('/verification/status'));
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  /** Development mock only: pretend the provider answered. Nothing is checked for real. */
  async function simulate() {
    setBusy(true);
    try {
      await api('/dev/verification/simulate', { method: 'POST', body: { outcome: 'MATCH' } });
      setData(await api<VerificationView>('/verification/status'));
      haptic.success();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.lg }}>
      <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.lg }}>
        <View style={{ alignItems: 'center' }}>
          <Icon name="shieldLine" size={40} color={verified ? c.green : c.tint} weight="regular" />
        </View>
        <Text variant="title2" weight="800" style={{ textAlign: 'center' }}>
          {verified ? 'You’re verified' : pending ? 'Checking your ID' : 'Verify your ID'}
        </Text>
        <Text variant="subheadline" color="secondaryLabel" style={{ textAlign: 'center' }}>
          {verified ? 'You can chat with your matches.' : data.message}
        </Text>
      </View>

      {!verified ? (
        <View style={{ padding: space.lg, gap: space.md, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}>
          {[
            ['person', 'Your NIN and a quick selfie'],
            ['lock', 'Done on our partner’s secure page. We never see your NIN or photo.'],
            ['heart', 'Everyone you chat with has done the same.'],
          ].map(([icon, line]) => (
            <View key={line} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
              <Icon name={icon as 'person'} size={17} color={c.secondaryLabel} />
              <Text variant="subheadline" style={{ flex: 1 }}>{line}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {data.canStart && !verified ? (
        <>
          <Pressable onPress={() => setConsent(!consent)} accessibilityRole="checkbox" accessibilityState={{ checked: consent }} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
            <View style={{ width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: consent ? 0 : 2, borderColor: c.tertiaryLabel, backgroundColor: consent ? c.label : 'transparent' }}>
              {consent ? <Icon name="check" size={12} color={c.background} /> : null}
            </View>
            <Text variant="subheadline" style={{ flex: 1 }}>
              I agree to identity verification. A verified ID isn’t a promise about anyone’s character.
            </Text>
          </Pressable>
          {error ? <Text variant="footnote" weight="600" style={{ color: c.red }}>{error}</Text> : null}
          <Pressable
            onPress={() => void start()}
            disabled={!consent || busy}
            accessibilityRole="button"
            style={({ pressed }) => ({ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, opacity: !consent ? 0.3 : pressed ? 0.85 : 1 })}
          >
            {busy ? <ActivityIndicator color={c.background} /> : <Text variant="headline" weight="700" style={{ color: c.background }}>{pending ? 'Start again' : 'Start'}</Text>}
          </Pressable>
        </>
      ) : null}

      {pending && !data.mock ? (
        <Pressable
          onPress={() => {
            haptic.tap();
            void api<VerificationView>('/verification/status').then(setData, (e: unknown) => setError(errorMessage(e)));
          }}
          accessibilityRole="button"
          style={({ pressed }) => ({ height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
        >
          <Text variant="headline" weight="700">Check result</Text>
        </Pressable>
      ) : null}

      {__DEV__ && data.mock && pending ? (
        <Pressable onPress={() => void simulate()} disabled={busy} accessibilityRole="button" style={{ alignItems: 'center', padding: space.md, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: c.separator }}>
          <Text variant="footnote" weight="700" color="secondaryLabel">Development mock: mark as verified</Text>
        </Pressable>
      ) : null}

      <Pressable onPress={() => router.back()} accessibilityRole="button" style={{ alignItems: 'center' }}>
        <Text variant="footnote" color="secondaryLabel">{verified ? 'Done' : 'Not now'}</Text>
      </Pressable>
    </ScrollView>
  );
}
