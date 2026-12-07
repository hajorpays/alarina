import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import {
  MAX_PROMPTS,
  PROFILE_PROMPT_KEYS,
  PROFILE_PROMPTS,
  PROMPT_ANSWER_MAX,
  type ProfilePromptAnswer,
  type ProfilePromptKey,
} from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { radius, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { ask } from '@/ui/action-sheet';
import { Icon } from '@/ui/icon';
import { ErrorState, haptic, Loading, Text } from '@/ui/primitives';

/** Your prompts (ADR 0046): up to three short answers shown on your card. */
export default function PromptsScreen() {
  const c = useColors();
  const { data, error: loadError, reload } = useLoad(() => api<ProfilePromptAnswer[]>('/participants/me/prompts'));
  const [draft, setDraft] = useState<ProfilePromptAnswer[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!data) return loadError ? <ErrorState message={loadError} onRetry={reload} /> : <Loading kind="form" />;
  const list = draft ?? data;
  const changed = JSON.stringify(list) !== JSON.stringify(data);
  const ready = list.every((p) => p.answer.trim().length >= 2);
  const unused = PROFILE_PROMPT_KEYS.filter((k) => !list.some((p) => p.prompt === k));

  const set = (next: ProfilePromptAnswer[]) => setDraft(next);

  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      const saved = await api<ProfilePromptAnswer[]>('/participants/me/prompts', { method: 'PUT', body: { prompts: list } });
      setDraft(saved);
      haptic.success();
      router.back();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}
    >
      <Text variant="subheadline" color="secondaryLabel">
        Give people something to reply to. They can like an answer and say why.
      </Text>

      {list.map((p, i) => (
        <Animated.View key={p.prompt} entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={{ padding: space.lg, gap: space.sm, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="footnote" weight="800" color="secondaryLabel" style={{ flex: 1 }}>
              {PROFILE_PROMPTS[p.prompt]}
            </Text>
            <Pressable
              onPress={() =>
                ask('Remove this prompt?', 'Your answer will be deleted when you save.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => set(list.filter((_, j) => j !== i)) },
                ])
              }
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`Remove “${PROFILE_PROMPTS[p.prompt]}”`}
            >
              <Icon name="xmark" size={13} color={c.tertiaryLabel} />
            </Pressable>
          </View>
          <TextInput
            value={p.answer}
            onChangeText={(answer) => set(list.map((x, j) => (j === i ? { ...x, answer } : x)))}
            placeholder="Your answer"
            placeholderTextColor={c.placeholder}
            selectionColor={c.tint}
            multiline
            maxLength={PROMPT_ANSWER_MAX}
            style={[typeRamp.title3, { fontWeight: '700', color: c.label, minHeight: 44, paddingVertical: 4 }]}
          />
          <Text variant="caption2" color="tertiaryLabel" align="right">
            {p.answer.length}/{PROMPT_ANSWER_MAX}
          </Text>
        </Animated.View>
      ))}

      {list.length < MAX_PROMPTS ? (
        picking ? (
          <Animated.View entering={FadeIn.duration(180)} style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
            {unused.map((k, i) => (
              <Pressable
                key={k}
                onPress={() => {
                  haptic.tap();
                  set([...list, { prompt: k as ProfilePromptKey, answer: '' }]);
                  setPicking(false);
                }}
                accessibilityRole="button"
                style={({ pressed }) => ({ paddingHorizontal: space.lg, paddingVertical: 14, borderTopWidth: i ? 0.5 : 0, borderColor: c.separator, backgroundColor: pressed ? c.fill : 'transparent' })}
              >
                <Text variant="body" weight="600">{PROFILE_PROMPTS[k]}</Text>
              </Pressable>
            ))}
          </Animated.View>
        ) : (
          <Pressable
            onPress={() => {
              haptic.tap();
              setPicking(true);
            }}
            accessibilityRole="button"
            style={({ pressed }) => ({ height: 60, flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', borderRadius: radius.card, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.separator, opacity: pressed ? 0.7 : 1 })}
          >
            <Icon name="plus" size={14} color={c.tint} />
            <Text variant="headline" weight="700" style={{ color: c.tint }}>
              Add a prompt ({list.length}/{MAX_PROMPTS})
            </Text>
          </Pressable>
        )
      ) : null}

      {error ? <Text variant="footnote" weight="600" style={{ color: c.red }}>{error}</Text> : null}
      <Pressable
        onPress={() => void save()}
        disabled={!changed || !ready || busy}
        accessibilityRole="button"
        style={({ pressed }) => ({ marginTop: space.md, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, opacity: !changed || !ready ? 0.3 : pressed ? 0.85 : 1 })}
      >
        {busy ? <ActivityIndicator color={c.background} /> : <Text variant="headline" weight="700" style={{ color: c.background }}>Save</Text>}
      </Pressable>
    </ScrollView>
  );
}
