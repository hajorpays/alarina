import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { GENOTYPES, type Genotype, type ParticipantView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { ask } from '@/ui/action-sheet';
import { Icon } from '@/ui/icon';
import { haptic, Loading, Text, ErrorState } from '@/ui/primitives';

/** Your genotype (ADR 0038): only you see this answer. Change it or withdraw it here. */
export default function GenotypeScreen() {
  const c = useColors();
  const { data, setData, error: loadError, reload } = useLoad(() => api<ParticipantView>('/participants/me'));
  const [pick, setPick] = useState<Genotype | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!data) return loadError ? <ErrorState message={loadError} onRetry={reload} /> : <Loading kind="form" />;
  const chosen = pick ?? data.genotype;
  const changed = chosen !== data.genotype;

  async function run(fn: () => Promise<ParticipantView>) {
    setBusy(true);
    setError(undefined);
    try {
      setData(await fn());
      setPick(null);
      setConsent(false);
      haptic.success();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.lg }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.md, borderRadius: 20, backgroundColor: c.surface }}>
        <Icon name="eyeSlash" size={20} color={c.label} />
        <Text variant="subheadline" weight="500" style={{ flex: 1 }}>
          Only you can see this. It’s never shown to anyone, not even your friends or our team.
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {(Object.keys(GENOTYPES) as Genotype[]).map((g) => {
          const on = chosen === g;
          return (
            <Pressable
              key={g}
              onPress={() => {
                haptic.tap();
                setPick(g);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={({ pressed }) => ({ width: g === 'UNKNOWN' ? '100%' : '31.5%', height: g === 'UNKNOWN' ? 56 : 72, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.label : c.surface, transform: [{ scale: pressed ? 0.97 : 1 }] })}
            >
              <Text weight="800" style={{ fontFamily: rounded, fontSize: g === 'UNKNOWN' ? 17 : 24, color: on ? c.background : c.label }}>
                {GENOTYPES[g]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {changed ? (
        <Pressable onPress={() => setConsent(!consent)} accessibilityRole="checkbox" accessibilityState={{ checked: consent }} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <View style={{ width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: consent ? 0 : 2, borderColor: c.tertiaryLabel, backgroundColor: consent ? c.label : 'transparent' }}>
            {consent ? <Icon name="check" size={12} color={c.background} /> : null}
          </View>
          <Text variant="subheadline" style={{ flex: 1 }}>
            I agree to MyAlárinà using my genotype only to decide who I can see.
          </Text>
        </Pressable>
      ) : null}
      <Text variant="footnote" color="secondaryLabel">
        We never introduce two people who could both pass on sickle cell: AS won’t see AS or SS. AA can meet anyone. Not sure yet? You’ll see AA for now. This isn’t medical advice.
      </Text>
      {error ? <Text variant="footnote" weight="600" style={{ color: c.red }}>{error}</Text> : null}
      <Pressable
        onPress={() => void run(() => api<ParticipantView>('/participants/me/genotype', { method: 'PUT', body: { genotype: chosen, consent: true } }))}
        disabled={!changed || !consent || busy}
        accessibilityRole="button"
        style={({ pressed }) => ({ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, opacity: !changed || !consent ? 0.3 : pressed ? 0.85 : 1 })}
      >
        {busy ? <ActivityIndicator color={c.background} /> : <Text variant="headline" weight="700" style={{ color: c.background }}>Save</Text>}
      </Pressable>
      {data.genotype ? (
        <Pressable
          onPress={() =>
            ask('Delete your genotype?', 'Until you add it again, you’ll only see people who are AA.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => void run(() => api<ParticipantView>('/participants/me/genotype', { method: 'DELETE' })) },
            ])
          }
          accessibilityRole="button"
          style={{ alignItems: 'center', paddingVertical: space.sm }}
        >
          <Text variant="subheadline" weight="600" style={{ color: c.red }}>Delete my answer</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={() => router.back()} accessibilityRole="button" style={{ alignItems: 'center' }}>
        <Text variant="footnote" color="secondaryLabel">Done</Text>
      </Pressable>
    </ScrollView>
  );
}
