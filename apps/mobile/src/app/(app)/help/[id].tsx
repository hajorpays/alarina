import { Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HELP_STATUS_LABELS, MAX_HELP_MESSAGE, type HelpMessageView, type HelpThread } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { chatListTime, timeOfDay } from '@/lib/format';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { TOPIC_ICONS, TOPIC_SHORT } from '@/features/help-ui';
import { confirm } from '@/ui/action-sheet';
import { Icon } from '@/ui/icon';
import { Banner, ErrorState, haptic, Loading, Text } from '@/ui/primitives';
import { stagger } from '@/ui/motion';

/** One conversation with the MyAlárinà team (ADR 0053). The team is never named; replies arrive here. */
export default function HelpConversation() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { id, sent } = useLocalSearchParams<{ id: string; sent?: string }>();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, setData, error, setError, reload } = useLoad(() => api<HelpThread>(`/help/requests/${id}`));

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="thread" />;
  const t = data;
  const closed = t.status === 'CLOSED';

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      setData(await api<HelpThread>(`/help/requests/${id}/messages`, { method: 'POST', body: { message: body } }));
      setText('');
      haptic.success();
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const close = () =>
    confirm('Mark as solved?', 'You can write again any time and it reopens.', 'Mark Solved', async () => {
      try {
        setData(await api<HelpThread>(`/help/requests/${id}/close`, { method: 'POST' }));
        haptic.success();
      } catch (e) {
        setError(errorMessage(e));
      }
    }, false);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44} style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen
        options={{
          title: TOPIC_SHORT[t.topic],
          headerRight: closed
            ? undefined
            : () => (
                <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Mark as solved">
                  <Text variant="body" weight="600" style={{ color: c.tint }}>
                    Solved
                  </Text>
                </Pressable>
              ),
        }}
      />
      <ScrollView
        ref={scroll}
        contentInsetAdjustmentBehavior="automatic"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: space.xl }}
      >
        <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.md }}>
          <View style={{ alignItems: 'center' }}>
            <Icon name={TOPIC_ICONS[t.topic]} size={40} color={c.tint} weight="regular" />
          </View>
          <Text variant="headline" weight="800" style={{ fontFamily: rounded }}>
            MyAlárinà team
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 24, borderRadius: 12, backgroundColor: c.fill }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: closed ? c.tertiaryLabel : t.status === 'ANSWERED' ? c.green : c.orange }} />
            <Text variant="caption1" weight="700" color="secondaryLabel">
              {`${HELP_STATUS_LABELS[t.status]} · since ${chatListTime(t.createdAt)}`}
            </Text>
          </View>
        </View>

        {t.messages.map((m, i) => (
          <Bubble key={m.id} m={m} entering={reduce ? undefined : FadeInDown.delay(stagger(i)).duration(300)} />
        ))}

        {sent && t.status === 'OPEN' && t.messages.length === 1 ? (
          <Animated.View entering={reduce ? undefined : FadeInDown.delay(250).duration(360)} style={{ alignSelf: 'center', marginTop: space.md, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, backgroundColor: c.surface }}>
            <Icon name="checkCircle" size={15} color={c.green} />
            <Text variant="footnote" weight="600" color="secondaryLabel">
              Sent. We usually reply within a day.
            </Text>
          </Animated.View>
        ) : null}
        {error ? <Banner message={error} /> : null}
      </ScrollView>

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.sm) }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={closed ? 'Write again to reopen' : 'Add to this'}
          placeholderTextColor={c.placeholder}
          multiline
          maxLength={MAX_HELP_MESSAGE}
          accessibilityLabel="Message to the team"
          style={{ flex: 1, minHeight: 44, maxHeight: 140, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, borderRadius: 22, backgroundColor: c.surface, color: c.label, fontSize: 17 }}
        />
        <Pressable
          onPress={() => void send()}
          disabled={!text.trim() || busy}
          accessibilityRole="button"
          accessibilityLabel="Send"
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, opacity: !text.trim() || busy ? 0.4 : pressed ? 0.8 : 1 })}
        >
          <Icon name="send" size={17} color="#FFFFFF" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, entering }: { m: HelpMessageView; entering?: React.ComponentProps<typeof Animated.View>['entering'] }) {
  const c = useColors();
  const mine = !m.fromTeam;
  return (
    <Animated.View entering={entering} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%', gap: 3 }}>
      {!mine ? (
        <Text variant="caption1" weight="800" style={{ color: c.tint, marginLeft: space.sm }}>
          MyAlárinà team
        </Text>
      ) : null}
      <View style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.lg + 4, borderCurve: 'continuous', borderBottomRightRadius: mine ? 6 : radius.lg + 4, borderBottomLeftRadius: mine ? radius.lg + 4 : 6, backgroundColor: mine ? c.label : c.surface }}>
        <Text variant="body" selectable style={{ color: mine ? c.background : c.label, lineHeight: 22 }}>
          {m.text}
        </Text>
      </View>
      <Text variant="caption2" color="tertiaryLabel" style={{ alignSelf: mine ? 'flex-end' : 'flex-start', marginHorizontal: space.sm }}>
        {timeOfDay(m.sentAt)}
      </Text>
    </Animated.View>
  );
}
