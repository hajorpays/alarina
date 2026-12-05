import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp, useReducedMotion, FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DisclosureItem, IntroductionDetail } from '@alarina/shared';
import { Aurora, BackButton, CORAL, CORAL_DEEP, CountdownRing, daysLeft, FactChip, factLook, Pair, shortFact, windowLeft } from '@/features/intro-ui';
import { api, errorMessage } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import { haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { toast } from '@/ui/toast-store';

/**
 * One introduction (ADR 0005). Before a mutual yes it shows you, them as a coral orb, the few
 * facts they allowed, why we suggested it, and exactly what they see of you.
 */
export default function IntroductionScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, setData, error, reload, refreshing, refresh } = useLoad(() => api<IntroductionDetail>(`/introductions/${id}`));
  const [busy, setBusy] = useState<string>();

  async function act(action: 'approve' | 'decline' | 'withdraw') {
    setBusy(action);
    try {
      const next = await api<IntroductionDetail>(`/introductions/${id}/${action}`, { method: 'POST' });
      if (action === 'approve') haptic.success();
      setData(next);
      if (action === 'decline') toast.info('Closed quietly. They won’t know it was you.');
    } catch (e) {
      toast.error(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(undefined);
    }
  }

  async function block() {
    setBusy('block');
    try {
      await api(`/introductions/${id}/block`, { method: 'POST' });
      haptic.success();
      toast.success('Blocked. They won’t be suggested to you again.');
      router.back();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  const header = <Stack.Screen options={{ headerShown: false }} />;
  if (!data)
    return error ? (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        {header}
        <ErrorState message={error} onRetry={reload} />
        <BackButton top={insets.top} />
      </View>
    ) : (
      <Loading />
    );

  const stage = data.stage;
  const yourTurn = stage === 'AWAITING_YOU';
  const introduced = stage === 'INTRODUCED';
  const name = data.them.find((i) => i.label === 'First name')?.value;
  const facts = data.them.filter((i) => i.label !== 'First name');
  const enter = (n: number) => (reduce ? undefined : FadeInDown.delay(120 + 70 * n).duration(400));
  const days = data.respondBy ? daysLeft(data.respondBy) : null;

  const title = yourTurn ? 'Someone may be right for you' : stage === 'AWAITING_THEM' ? 'You said yes' : introduced ? (name ? `Meet ${name}` : 'It’s a mutual yes') : 'This one has closed';
  const sub = yourTurn
    ? 'You see their name and photo the moment you both say yes.'
    : stage === 'AWAITING_THEM'
      ? 'We’ll tell you if they say yes too.'
      : introduced
        ? 'Say hello whenever you’re ready.'
        : (data.closedMessage ?? 'This introduction didn’t move forward.');

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {header}
      <Aurora width={width} height={insets.top + 520} />
      <BackButton top={insets.top} />
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingTop: insets.top + 64, paddingBottom: yourTurn ? 200 : 80, gap: space.xl }}>
        {/* Hero */}
        {introduced && data.theirPhoto ? (
          <PhotoHero id={id} name={name} />
        ) : (
          <View style={{ alignItems: 'center', paddingHorizontal: space.xl, gap: space.lg }}>
            <Animated.View entering={reduce ? undefined : FadeIn.duration(180)} style={{ marginTop: space.md }}>
              <Pair size={118} initial={introduced ? (name ?? '♥').charAt(0).toUpperCase() : undefined} />
            </Animated.View>
            <View style={{ alignItems: 'center', gap: 8, marginTop: space.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 12, borderRadius: 14, backgroundColor: c.tintedFill }}>
                <Icon name="sparkles" size={11} color={c.tint} />
                <Text variant="footnote" weight="800" style={{ color: c.tint }}>
                  {data.source}
                </Text>
              </View>
              <Text weight="800" align="center" style={{ fontSize: 32, lineHeight: 37, fontFamily: rounded, letterSpacing: -0.8 }}>
                {title}
              </Text>
              <Text variant="body" color="secondaryLabel" align="center" style={{ maxWidth: 320 }}>
                {sub}
              </Text>
            </View>
            {stage === 'AWAITING_YOU' || stage === 'AWAITING_THEM' ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
                {facts.map((f, i) => {
                  const look = factLook(f.label);
                  return (
                    <Animated.View key={f.label} entering={reduce ? undefined : FadeInDown.delay(250 + i * 80).duration(400)}>
                      <FactChip icon={look.icon} colors={look.colors} label={shortFact(f.label, f.value)} />
                    </Animated.View>
                  );
                })}
              </View>
            ) : null}
          </View>
        )}

        {/* Reply window */}
        {yourTurn && data.respondBy ? (
          <Animated.View entering={enter(0)} style={{ marginHorizontal: space.lg }}>
            <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 26 }}>
              <CountdownRing left={windowLeft(data.createdAt, data.respondBy)} days={days} size={54} />
              <View style={{ flex: 1 }}>
                <Text variant="headline" weight="800">
                  {days === 1 ? '1 day to reply' : `${days} days to reply`}
                </Text>
                <Text variant="footnote" color="secondaryLabel">
                  After that it closes quietly.
                </Text>
              </View>
            </Glass>
          </Animated.View>
        ) : null}

        {data.friendNote ? (
          <Animated.View entering={enter(1)} style={{ marginHorizontal: space.lg, padding: space.lg, gap: space.sm, borderRadius: 26, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
            <Text weight="800" style={{ position: 'absolute', right: 16, top: -14, fontSize: 110, lineHeight: 130, color: `${CORAL_DEEP}1F` }}>
              ”
            </Text>
            <Text variant="footnote" weight="800" style={{ color: c.tint }}>
              From the friend who suggested it
            </Text>
            <Text weight="600" style={{ fontSize: 19, lineHeight: 27 }}>
              {data.friendNote}
            </Text>
          </Animated.View>
        ) : null}

        {introduced && facts.length ? (
          <Animated.View entering={enter(1)} style={{ gap: space.md }}>
            <Heading title={`About ${name ?? 'them'}`} />
            <Grid items={facts} />
          </Animated.View>
        ) : null}

        {data.reasons.length ? (
          <Animated.View entering={enter(2)} style={{ gap: space.md }}>
            <Heading title="Why you two" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginHorizontal: space.lg }}>
              {data.reasons.map((r, i) => (
                <View key={r} style={{ width: data.reasons.length === 1 ? '100%' : '48.6%', flexGrow: 1, padding: space.md, gap: space.sm, borderRadius: 24, borderCurve: 'continuous', backgroundColor: c.surface }}>
                  <Icon name={i === 0 ? 'heart' : i === 1 ? 'checkCircle' : 'location'} size={18} color={c.tint} />
                  <Text variant="subheadline" weight="700">
                    {r}
                  </Text>
                </View>
              ))}
            </View>
          </Animated.View>
        ) : null}

        {yourTurn || stage === 'AWAITING_THEM' ? (
          <Animated.View entering={enter(3)} style={{ gap: space.md }}>
            <Heading title="What they see of you" />
            <YouShare now={data.youShare.anonymousPreview} later={data.youShare.afterMutualApproval} />
          </Animated.View>
        ) : null}

        {introduced && data.conversationId ? (
          <View style={{ marginHorizontal: space.lg }}>
            <CoralButton icon="bubble" label={`Message ${name ?? 'them'}`} onPress={() => router.push(`/chats/${data.conversationId}`)} />
          </View>
        ) : null}

        {stage !== 'CLOSED' ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.xxl }}>
            {stage === 'AWAITING_THEM' || introduced ? (
              <Quiet
                icon="undo"
                label="Step back"
                busy={busy === 'withdraw'}
                onPress={() => confirm('Step back?', introduced ? 'The conversation ends for both of you.' : 'It closes without telling them why.', 'Step back', () => void act('withdraw'))}
              />
            ) : null}
            <Quiet icon="block" label="Block" busy={busy === 'block'} onPress={() => confirm('Block this person?', 'They’ll never be suggested to you again, and any conversation ends.', 'Block', () => void block())} />
          </View>
        ) : null}
      </RefreshScroll>

      {yourTurn ? (
        <Animated.View entering={reduce ? undefined : FadeInUp.delay(250).duration(400)} style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: insets.bottom + space.md }}>
          <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: 8, borderRadius: 36 }}>
            <Pressable
              onPress={() => {
                haptic.tap();
                confirm('Not for you?', 'We’ll close this quietly. They won’t be told it was you, or why.', 'Not for me', () => void act('decline'), false);
              }}
              disabled={!!busy}
              accessibilityRole="button"
              accessibilityLabel="Not for me"
              style={({ pressed }) => ({ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, transform: [{ scale: pressed ? 0.92 : 1 }] })}
            >
              {busy === 'decline' ? <ActivityIndicator color={c.label} /> : <Icon name="xmark" size={20} color={c.label} />}
            </Pressable>
            <Pressable
              onPress={() => {
                haptic.tap();
                void act('approve');
              }}
              disabled={!!busy}
              accessibilityRole="button"
              accessibilityLabel="Yes, introduce us"
              style={({ pressed }) => ({ flex: 1, height: 56, borderRadius: 28, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}
            >
              <LinearGradient colors={CORAL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                {busy === 'approve' ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Icon name="heart" size={17} color="#FFFFFF" />
                    <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
                      Yes, introduce us
                    </Text>
                  </>
                )}
              </LinearGradient>
            </Pressable>
          </Glass>
        </Animated.View>
      ) : null}
    </View>
  );
}

/* ───────────────────────── Pieces ───────────────────────── */

function PhotoHero({ id, name }: { id: string; name?: string }) {
  const { width } = useWindowDimensions();
  return (
    <View style={{ marginHorizontal: space.lg, height: Math.min(520, (width - space.lg * 2) * 1.25), borderRadius: 32, borderCurve: 'continuous', overflow: 'hidden' }}>
      <PersonPhoto path={`/introductions/${id}/photo`} version={id} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.78)']} locations={[0.5, 1]} style={StyleSheet.absoluteFill} />
      <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: 6 }}>
        <LinearGradient colors={CORAL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 12, borderRadius: 14 }}>
          <Icon name="heart" size={11} color="#FFFFFF" />
          <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
            It’s a mutual yes
          </Text>
        </LinearGradient>
        <Text weight="800" style={{ color: '#FFFFFF', fontSize: 38, lineHeight: 42, fontFamily: rounded, letterSpacing: -0.8 }}>
          {name ? `Meet ${name}` : 'Your introduction'}
        </Text>
      </View>
    </View>
  );
}

function YouShare({ now, later }: { now: DisclosureItem[]; later: DisclosureItem[] }) {
  const c = useColors();
  const [tab, setTab] = useState<'now' | 'later'>('now');
  const items = tab === 'now' ? now : later;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ marginHorizontal: space.lg, flexDirection: 'row', padding: 4, borderRadius: 20, backgroundColor: c.fill }}>
        {(['now', 'later'] as const).map((k) => {
          const on = k === tab;
          return (
            <Pressable
              key={k}
              onPress={() => {
                haptic.tap();
                setTab(k);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={{ flex: 1, height: 38, borderRadius: 16, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.surface : 'transparent', shadowColor: '#000', shadowOpacity: on ? 0.08 : 0, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}
            >
              <Text variant="subheadline" weight={on ? '800' : '600'} color={on ? 'label' : 'secondaryLabel'}>
                {k === 'now' ? 'Right now' : 'After a mutual yes'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {items.length ? (
        <Grid items={items} />
      ) : (
        <Text variant="subheadline" color="secondaryLabel" align="center">
          Nothing more.
        </Text>
      )}
      <Pressable onPress={() => router.push('/privacy')} accessibilityRole="link" hitSlop={6} style={({ pressed }) => ({ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 5, padding: space.sm, opacity: pressed ? 0.6 : 1 })}>
        <Icon name="sliders" size={12} color={c.tint} />
        <Text variant="footnote" weight="800" style={{ color: c.tint }}>
          Change what you share
        </Text>
      </Pressable>
    </View>
  );
}

/** Facts as a two-up grid of tiles; long values take the full row. */
function Grid({ items }: { items: DisclosureItem[] }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginHorizontal: space.lg }}>
      {items.map((item) => {
        const look = factLook(item.label);
        return (
          <View key={item.label} style={{ width: item.value.length > 16 ? '100%' : '48.6%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 14, paddingHorizontal: space.md, borderRadius: 22, borderCurve: 'continuous', backgroundColor: c.surface }}>
            <Icon name={look.icon} size={20} color={c.label} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="caption1" weight="700" color="secondaryLabel">
                {item.label}
              </Text>
              <Text variant="subheadline" weight="800">
                {item.value}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Heading({ title }: { title: string }) {
  return (
    <Text weight="800" style={{ fontSize: 22, fontFamily: rounded, letterSpacing: -0.4, marginHorizontal: space.xl }}>
      {title}
    </Text>
  );
}

function CoralButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ height: 56, borderRadius: 28, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      <LinearGradient colors={CORAL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Icon name={icon} size={16} color="#FFFFFF" />
        <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
          {label}
        </Text>
      </LinearGradient>
    </Pressable>
  );
}

function Quiet({ icon, label, onPress, busy }: { icon: IconName; label: string; onPress: () => void; busy?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, padding: space.sm, opacity: pressed ? 0.6 : 1 })}>
      {busy ? <ActivityIndicator size="small" color={c.tertiaryLabel} /> : <Icon name={icon} size={13} color={c.tertiaryLabel} />}
      <Text variant="subheadline" weight="600" color="tertiaryLabel">
        {label}
      </Text>
    </Pressable>
  );
}
