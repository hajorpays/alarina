import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HELP_TOPIC_KEYS, MAX_HELP_MESSAGE, type CompanionToday, type HelpThread, type HelpTopic } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { TOPIC_ICONS, TOPIC_SHORT, topicLabel, OFFERED_TOPICS } from '@/features/help-ui';
import { Icon } from '@/ui/icon';
import { Mascot, mascotName } from '@/ui/mascot';
import { Banner, Button, haptic, Text } from '@/ui/primitives';

/**
 * Write to the MyAlárinà team (ADR 0053): what it's about, then what happened. Through the companion
 * it reads as telling them; it reaches the same people either way.
 */
export default function NewHelpRequest() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const params = useLocalSearchParams<{ topic?: HelpTopic; via?: 'COMPANION' }>();
  const companion = params.via === 'COMPANION';
  const [topic, setTopic] = useState<HelpTopic | null>(params.topic && HELP_TOPIC_KEYS.includes(params.topic) ? params.topic : null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { data } = useLoad(() => api<CompanionToday>('/companion/today').catch(() => null));
  const name = mascotName(data?.companion.name);
  const ready = !!topic && text.trim().length >= 2;

  async function send() {
    if (!topic || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const t = await api<HelpThread>('/help/requests', { method: 'POST', body: { topic, message: text.trim(), via: companion ? 'COMPANION' : 'HELP_CENTER' } });
      haptic.success();
      router.replace({ pathname: '/help/[id]', params: { id: t.id, sent: '1' } });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44} style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title: companion ? `Tell ${name}` : 'Write to the team' }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xl }}>
        {companion ? (
          <Animated.View entering={reduce ? undefined : FadeInDown.duration(360)} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
            <Mascot name={name} size={56} calm />
            <View style={{ flex: 1, padding: space.md, borderRadius: radius.card - 6, borderBottomLeftRadius: 6, borderCurve: 'continuous', backgroundColor: c.surface }}>
              <Text variant="caption1" weight="800" style={{ color: c.tint, fontFamily: rounded }}>
                {name}
              </Text>
              <Text variant="subheadline" style={{ lineHeight: 20 }}>
                Tell me what’s going on. I’ll pass it straight to the MyAlárinà team, and they’ll reply here.
              </Text>
            </View>
          </Animated.View>
        ) : null}

        <View style={{ gap: space.sm }}>
          <Text variant="footnote" weight="800" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginLeft: space.xs }}>
            What’s it about?
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {OFFERED_TOPICS(HELP_TOPIC_KEYS).map((t) => {
              const on = topic === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => {
                    haptic.tap();
                    setTopic(t);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={topicLabel(t)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 7, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: on ? c.tint : pressed ? c.surfacePressed : c.surface })}
                >
                  <Icon name={TOPIC_ICONS[t]} size={14} color={on ? '#FFFFFF' : c.secondaryLabel} />
                  <Text variant="subheadline" weight="700" style={{ color: on ? '#FFFFFF' : c.label }}>
                    {TOPIC_SHORT[t]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {topic === 'SAFETY' ? (
            <Text variant="footnote" color="secondaryLabel" style={{ marginLeft: space.xs }}>
              To report one person, use Report on their profile or your chat. In danger, call 112.
            </Text>
          ) : null}
        </View>

        <View style={{ gap: space.sm }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={companion ? 'What’s bothering you?' : 'Tell us what happened'}
            placeholderTextColor={c.placeholder}
            multiline
            maxLength={MAX_HELP_MESSAGE}
            accessibilityLabel="Your message"
            style={{ minHeight: 160, padding: space.md, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface, color: c.label, fontSize: 17, lineHeight: 23, textAlignVertical: 'top' }}
          />
          <Text variant="caption1" color="tertiaryLabel" style={{ marginLeft: space.xs }}>
            Only the MyAlárinà support team reads this. Please don’t send ID documents or passwords.
          </Text>
        </View>
        {error ? <Banner message={error} /> : null}
      </ScrollView>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.md) }}>
        <Button title={companion ? `Send to ${name}` : 'Send'} icon="send" busy={busy} disabled={!ready} onPress={() => void send()} />
      </View>
    </KeyboardAvoidingView>
  );
}
