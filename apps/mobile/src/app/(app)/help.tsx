import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { HELP_STATUS_LABELS, HELP_TOPIC_KEYS, type CompanionToday, type HelpRequestSummary } from '@alarina/shared';
import { api } from '@/lib/api';
import { chatListTime } from '@/lib/format';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { FAQS, TOPIC_ICONS, TOPIC_SHORT, topicLabel, OFFERED_TOPICS } from '@/features/help-ui';
import { Icon } from '@/ui/icon';
import { Mascot, mascotName } from '@/ui/mascot';
import { Banner, haptic, Text } from '@/ui/primitives';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { NoResults, SearchField } from '@/ui/search-field';
import { stagger } from '@/ui/motion';

/**
 * Help (ADR 0053): quick answers, a way to reach the MyAlárinà team about anything (a complaint
 * included), your companion as a friendly way in, and every conversation you've had with the team.
 */
export default function Help() {
  const c = useColors();
  const reduce = useReducedMotion();
  const [q, setQ] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const { data, error, refreshing, refresh } = useLoad(async () => {
    const [requests, today] = await Promise.all([api<HelpRequestSummary[]>('/help/requests'), api<CompanionToday>('/companion/today').catch(() => null)]);
    return { requests, companion: mascotName(today?.companion.name ?? 'Phebe') };
  });
  const companion = data?.companion ?? 'Phebe';
  const term = q.trim().toLowerCase();
  const faqs = FAQS.map((f, i) => ({ ...f, i })).filter((f) => !term || `${f.q} ${f.a}`.toLowerCase().includes(term));
  const write = (params: Record<string, string>) => {
    haptic.tap();
    router.push({ pathname: '/help/new', params });
  };

  return (
    <RefreshScroll
      onRefresh={refresh}
      refreshing={refreshing}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.xl }}
    >
      <Stack.Screen options={{ title: 'Help' }} />
      {error ? <Banner message={error} /> : null}

      <View style={{ gap: space.md }}>
        <Text weight="800" style={{ fontSize: 30, lineHeight: 34, fontFamily: rounded, letterSpacing: -0.5 }}>
          How can we help?
        </Text>
        <SearchField value={q} onChange={setQ} placeholder="Search quick answers" />
      </View>

      {/* The companion, as a friendly way in: it goes to the same team. */}
      {!term ? (
        <Animated.View entering={reduce ? undefined : FadeInDown.duration(380)}>
          <Pressable
            onPress={() => write({ via: 'COMPANION' })}
            accessibilityRole="button"
            accessibilityLabel={`Tell ${companion} what's wrong`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.tintedFill, transform: [{ scale: pressed ? 0.985 : 1 }] })}
          >
            <Mascot name={companion} size={60} calm />
            <View style={{ flex: 1, gap: 3 }}>
              <Text variant="headline" weight="800">{`Tell ${companion}`}</Text>
              <Text variant="subheadline" color="secondaryLabel">
                Anything bothering you? I’ll pass it straight to the team.
              </Text>
            </View>
            <Icon name="chevron" size={13} color={c.tint} />
          </Pressable>
        </Animated.View>
      ) : null}

      {/* Your conversations with the team. */}
      {!term && data?.requests.length ? (
        <View style={{ gap: space.sm }}>
          <Section title="Your requests" />
          <View style={{ borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
            {data.requests.map((r, i) => (
              <Pressable
                key={r.id}
                onPress={() => {
                  haptic.tap();
                  router.push({ pathname: '/help/[id]', params: { id: r.id } });
                }}
                accessibilityRole="button"
                accessibilityLabel={`${topicLabel(r.topic)}. ${HELP_STATUS_LABELS[r.status]}${r.unread ? '. New reply' : ''}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.md, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
              >
                <View style={{ width: 28, alignItems: 'center' }}>
                  <Icon name={TOPIC_ICONS[r.topic]} size={20} color={c.label} weight="regular" />
                </View>
                <View style={{ flex: 1, gap: 2, paddingVertical: space.md, paddingRight: space.md, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <Text variant="headline" weight={r.unread ? '800' : '600'} numberOfLines={1} style={{ flex: 1 }}>
                      {TOPIC_SHORT[r.topic]}
                    </Text>
                    <Text variant="caption1" color="secondaryLabel">
                      {chatListTime(r.lastMessageAt)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <Text variant="subheadline" color="secondaryLabel" numberOfLines={1} style={{ flex: 1 }}>
                      {r.preview}
                    </Text>
                    {r.unread ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.tint }} /> : <StatusTag status={r.status} />}
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* What it's about: one tap to start. */}
      {!term ? (
        <View style={{ gap: space.sm }}>
          <Section title="Write to the team" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {OFFERED_TOPICS(HELP_TOPIC_KEYS).map((t, i) => (
              <Animated.View key={t} entering={reduce ? undefined : FadeIn.delay(stagger(i)).duration(260)} style={{ width: '31.5%', flexGrow: 1 }}>
                <Pressable
                  onPress={() => write({ topic: t })}
                  accessibilityRole="button"
                  accessibilityLabel={topicLabel(t)}
                  style={({ pressed }) => ({ height: 92, padding: space.md, justifyContent: 'space-between', borderRadius: 20, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface })}
                >
                  <Icon name={TOPIC_ICONS[t]} size={20} color={t === 'SAFETY' ? c.red : c.tint} />
                  <Text variant="subheadline" weight="700" numberOfLines={2}>
                    {TOPIC_SHORT[t]}
                  </Text>
                </Pressable>
              </Animated.View>
            ))}
          </View>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Section title="Quick answers" />
        {faqs.length ? (
          <View style={{ borderRadius: radius.card - 4, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>
            {faqs.map((f, k) => {
              const on = openFaq === f.i || !!term;
              return (
                <Animated.View key={f.q} layout={reduce ? undefined : LinearTransition.duration(220)} style={{ borderTopWidth: k ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
                  <Pressable
                    onPress={() => {
                      haptic.tap();
                      setOpenFaq(on && !term ? null : f.i);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: on }}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
                  >
                    <Text variant="body" weight="600" style={{ flex: 1 }}>
                      {f.q}
                    </Text>
                    <View style={on ? { transform: [{ rotate: '180deg' }] } : undefined}>
                      <Icon name="chevronDown" size={12} color={c.tertiaryLabel} />
                    </View>
                  </Pressable>
                  {on ? (
                    <Animated.View entering={reduce ? undefined : FadeIn.duration(200)} style={{ paddingHorizontal: space.md, paddingBottom: space.md, gap: space.sm }}>
                      <Text variant="subheadline" color="secondaryLabel" style={{ lineHeight: 21 }}>
                        {f.a}
                      </Text>
                      <Pressable onPress={() => write({ topic: f.topic })} hitSlop={8} accessibilityRole="button">
                        <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
                          Still need help?
                        </Text>
                      </Pressable>
                    </Animated.View>
                  ) : null}
                </Animated.View>
              );
            })}
          </View>
        ) : (
          <NoResults query={q} />
        )}
      </View>

      {/* Urgent: never wait on an inbox. */}
      <Pressable
        onPress={() => void Linking.openURL('tel:112')}
        accessibilityRole="button"
        accessibilityLabel="In danger? Call 112"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 18, backgroundColor: pressed ? `${c.red}26` : `${c.red}14` })}
      >
        <Icon name="warning" size={18} color={c.red} />
        <Text variant="subheadline" weight="700" style={{ flex: 1, color: c.red }}>
          In danger right now? Call 112
        </Text>
        <Icon name="chevron" size={12} color={c.red} />
      </Pressable>
    </RefreshScroll>
  );
}

function Section({ title }: { title: string }) {
  return (
    <Text variant="footnote" weight="800" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginLeft: space.xs }}>
      {title}
    </Text>
  );
}

function StatusTag({ status }: { status: HelpRequestSummary['status'] }) {
  const c = useColors();
  return (
    <View style={{ paddingHorizontal: 8, height: 20, borderRadius: 10, justifyContent: 'center', backgroundColor: status === 'CLOSED' ? c.fill : c.tintedFill }}>
      <Text variant="caption2" weight="700" style={{ color: status === 'CLOSED' ? c.secondaryLabel : c.tint }}>
        {HELP_STATUS_LABELS[status]}
      </Text>
    </View>
  );
}
