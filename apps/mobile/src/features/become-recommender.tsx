import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RECOMMENDER_ABOUT_MAX, RECOMMENDER_ABOUT_MIN, RECOMMENDER_HEARD_FROM_MAX, type MyRecommenderStatus } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useScreen } from '@/lib/screen';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { ContinueButton, OnboardFrame, PhotoCollage, RoundIconButton } from '@/ui/onboard';
import { Button, cardShadow, ErrorState, haptic, Loading, Text } from '@/ui/primitives';
import { Display, Em, type PhotoName } from '@/ui/vibe';
import { BigInput, PhotoPage, Pick } from './vouch-ui';

export const recommenderPath = '/recommenders/me';

/** Whether this person may start a circle or recommend friends right now (ADR 0064). */
export const canVouch = (s: MyRecommenderStatus | undefined | null) => !s || s.canVouch;

const longDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

/**
 * Becoming a recommender (ADR 0064), full screen. Never applied: an intro, then three short
 * questions, one per screen. Applied: where it stands, as a three-step timeline under a photo.
 * The host screen hides its own header; this draws its own back button.
 */
export function BecomeRecommender({
  onApproved,
  approvedLabel = 'Start my circle',
  onSetUp,
  forCircle,
}: {
  onApproved: () => void;
  approvedLabel?: string;
  /** Offered while the application is pending: set up your circle now, invites wait for approval. */
  onSetUp?: () => void;
  /** Came here to start a circle: say how that goes, with the quick application as its first step. */
  forCircle?: boolean;
}) {
  const { data, error, reload, setData } = useLoad(() => api<MyRecommenderStatus>(recommenderPath));
  if (data === undefined) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="form" />;

  if (data.canVouch) {
    return (
      <Standing photo="coupleHug" kicker="You’re in" title="You’re a recommender" line="Bring your single friends in. They’ll carry your name." step={3}>
        <ContinueButton title={approvedLabel} onPress={onApproved} />
      </Standing>
    );
  }
  if (data.status === 'PENDING') {
    return (
      <Standing photo="friendsGreen" kicker="Application in" title="Our team is on it" line={onSetUp ? 'Set up your circle while you wait. Invites go out once you’re approved.' : 'You’ll see the answer right here.'} step={2} appliedAt={data.appliedAt}>
        {onSetUp ? <ContinueButton title="Set up my circle" onPress={onSetUp} /> : null}
        <Button title="Add friends while you wait" kind={onSetUp ? 'plain' : 'tinted'} icon="personAdd" onPress={() => router.push('/friends/add')} />
      </Standing>
    );
  }
  if (data.status === 'PAUSED') {
    return (
      <Standing photo="womanLocs" kicker="Paused" title="Taking a breather" line="Friends you vouched for keep their place." step={2} paused appliedAt={data.appliedAt}>
        <Button title="Talk to the team" kind="tinted" icon="bubble" onPress={() => router.push('/help')} />
      </Standing>
    );
  }
  if (data.canApplyAgainAt) {
    return (
      <Standing photo="womanSmile" kicker="Not this time" title="Let’s try again soon" line={`You can apply again from ${longDate(data.canApplyAgainAt)}.`} step={1}>
        <Button title="Add friends" kind="tinted" icon="personAdd" onPress={() => router.push('/friends/add')} />
      </Standing>
    );
  }
  return <ApplyFlow again={data.status === 'DECLINED'} forCircle={forCircle} onSent={setData} />;
}

/* ───────────────────────── Applying: intro + three questions ───────────────────────── */

const HEARD_PICKS = ['A friend', 'Instagram', 'WhatsApp', 'An event'] as const;
const PROMISES = ['I only vouch for people I know personally', 'If someone I vouch for breaks the rules, I’ll talk it through with the team'] as const;
const isPick = (v: string) => (HEARD_PICKS as readonly string[]).includes(v);

function ApplyFlow({ again, forCircle, onSent }: { again: boolean; forCircle?: boolean; onSent: (s: MyRecommenderStatus) => void }) {
  const c = useColors();
  const [step, setStep] = useState(0);
  const [about, setAbout] = useState('');
  const [heard, setHeard] = useState('');
  const [promised, setPromised] = useState<boolean[]>([false, false]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function send() {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const s = await api<MyRecommenderStatus>('/recommenders/apply', {
        method: 'POST',
        body: { about: about.trim(), heardFrom: heard.trim() || undefined, agree: true },
      });
      haptic.success();
      onSent(s);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (step === 0) return <Intro again={again} forCircle={forCircle} onStart={() => setStep(1)} />;

  if (step === 1) {
    const n = about.trim().length;
    return (
      <OnboardFrame
        index={0}
        total={3}
        onBack={() => setStep(0)}
        title={
          <>
            Who would you <Em>bring in</Em>?
          </>
        }
        intro="A line about you and the singles you know."
        footer={<ContinueButton disabled={n < RECOMMENDER_ABOUT_MIN} onPress={() => setStep(2)} />}
      >
        <BigInput value={about} onChange={setAbout} max={RECOMMENDER_ABOUT_MAX} placeholder="I host a book club in Lekki, and half of it is single…" multiline label="About you" />
        <View style={{ marginHorizontal: space.xl, marginTop: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Meter value={n / RECOMMENDER_ABOUT_MIN} />
          <Text variant="footnote" weight="700" color={n >= RECOMMENDER_ABOUT_MIN ? 'green' : 'tertiaryLabel'} style={{ fontFamily: rounded }}>
            {n >= RECOMMENDER_ABOUT_MIN ? 'Perfect' : `${RECOMMENDER_ABOUT_MIN - n} to go`}
          </Text>
        </View>
      </OnboardFrame>
    );
  }

  if (step === 2) {
    return (
      <OnboardFrame
        index={1}
        total={3}
        onBack={() => setStep(1)}
        onSkip={() => {
          setHeard('');
          setStep(3);
        }}
        title={
          <>
            Who told you <Em>about us</Em>?
          </>
        }
        footer={<ContinueButton disabled={!heard.trim()} onPress={() => setStep(3)} />}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginHorizontal: space.xl, marginBottom: space.lg }}>
          {HEARD_PICKS.map((p) => (
            <Pick key={p} label={p} on={heard === p} onPress={() => setHeard(heard === p ? '' : p)} />
          ))}
        </View>
        <BigInput value={isPick(heard) ? '' : heard} onChange={setHeard} max={RECOMMENDER_HEARD_FROM_MAX} placeholder="Or type a name…" label="Who told you about MyAlárinà" />
      </OnboardFrame>
    );
  }

  return (
    <OnboardFrame
      index={2}
      total={3}
      onBack={() => setStep(2)}
      title={
        <>
          Your <Em>promise</Em>
        </>
      }
      intro="Recommenders are how MyAlárinà stays safe."
      error={error}
      footer={<ContinueButton title="Send application" arrow={false} disabled={!promised.every(Boolean)} busy={busy} onPress={() => void send()} />}
    >
      <View style={{ marginHorizontal: space.xl, gap: space.md }}>
        {PROMISES.map((p, i) => (
          <PromiseCard key={p} n={i + 1} label={p} on={!!promised[i]} onPress={() => setPromised(promised.map((v, j) => (j === i ? !v : v)))} />
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm }}>
          <Icon name="lockLine" size={13} color={c.secondaryLabel} />
          <Text variant="footnote" color="secondaryLabel">
            Only our team reads your answers
          </Text>
        </View>
      </View>
    </OnboardFrame>
  );
}

/** The first screen: floating photos, a big promise, one button. */
function Intro({ again, forCircle, onStart }: { again: boolean; forCircle?: boolean; onStart: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { height } = useScreen();
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingBottom: space.huge * 2 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: space.lg, minHeight: 44, justifyContent: 'center' }}>
          {router.canGoBack() ? <RoundIconButton icon="back" label="Back" onPress={() => router.back()} /> : null}
        </View>
        <Animated.View entering={reduce ? undefined : FadeIn.duration(500)}>
          <PhotoCollage
            height={Math.min(400, height * (forCircle ? 0.36 : 0.44))}
            main="friendsGreen"
            side="womanLocs"
            tags={[
              { label: 'Approved by our team', icon: 'shield', color: c.tint },
              { label: 'You vouch for friends', icon: 'heart', color: c.tint },
              { label: 'They say yes first', icon: 'checkCircle', color: c.green },
            ]}
          />
        </Animated.View>
        <Animated.View entering={reduce ? undefined : FadeInDown.delay(120).duration(400)} style={{ paddingHorizontal: space.xl, marginTop: space.xl, gap: space.md }}>
          <Text variant="caption1" weight="800" color="tint" style={{ textTransform: 'uppercase', letterSpacing: 1.4 }}>
            {again ? 'Apply again' : forCircle ? 'Start a circle' : 'Become a recommender'}
          </Text>
          <Display variant="hero">
            Bring your <Em>friends</Em> in.
          </Display>
          {forCircle ? (
            <Road />
          ) : (
            <Text variant="body" color="secondaryLabel" style={{ maxWidth: 320 }}>
              Every single here is vouched for by someone our team trusts. That could be you.
            </Text>
          )}
        </Animated.View>
      </ScrollView>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: insets.bottom + space.md, marginTop: -space.xxl }}>
        <LinearGradient colors={[`${c.background}00`, c.background, c.background]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <ContinueButton title={forCircle ? 'Tell us about you' : 'Apply · takes a minute'} onPress={onStart} />
      </View>
    </View>
  );
}

/** How starting a circle goes, start to finish. */
function Road() {
  const c = useColors();
  return (
    <View style={{ gap: space.md, marginTop: space.xs }}>
      {[
        ['Tell us about you', 'A minute. Our team approves it.'],
        ['Pick friends, name your circle', 'You can do this while you wait.'],
        ['They say yes', 'Your circle opens with two friends in.'],
      ].map(([title, sub], i) => (
        <View key={title} style={{ flexDirection: 'row', gap: space.lg }}>
          <Text weight="800" style={{ width: 20, fontSize: 24, lineHeight: 28, color: i ? c.tertiaryLabel : c.tint, fontFamily: rounded }}>
            {i + 1}
          </Text>
          <View style={{ flex: 1, gap: 1 }}>
            <Text variant="headline" weight="700">
              {title}
            </Text>
            <Text variant="footnote" color="secondaryLabel">
              {sub}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** A slim bar that fills to the minimum length, then turns green. */
function Meter({ value }: { value: number }) {
  const c = useColors();
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.fillStrong, overflow: 'hidden' }} accessible={false}>
      <View style={{ width: `${v * 100}%`, height: 6, borderRadius: 3, backgroundColor: v >= 1 ? c.green : c.tint }} />
    </View>
  );
}

/** A big promise card: a number, the words, and a ring that fills coral when you agree. */
function PromiseCard({ n, label, on, onPress }: { n: number; label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        {
          padding: space.lg,
          borderRadius: 24,
          borderCurve: 'continuous',
          backgroundColor: c.surface,
          borderWidth: 1.5,
          borderColor: on ? c.tint : 'transparent',
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.lg,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        cardShadow(c.shadow),
      ]}
    >
      <RNText style={{ fontSize: 34, fontWeight: '800', color: on ? c.tint : c.tertiaryLabel, fontFamily: rounded, width: 28 }}>{n}</RNText>
      <Text variant="body" weight="600" style={{ flex: 1, fontFamily: rounded }}>
        {label}
      </Text>
      <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: on ? 0 : 2, borderColor: c.tertiaryLabel, backgroundColor: on ? c.tint : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on ? <Icon name="check" size={16} color="#FFFFFF" weight="bold" /> : null}
      </View>
    </Pressable>
  );
}

/* ───────────────────────── Where it stands ───────────────────────── */

/**
 * A full-bleed photo page with a timeline card:
 * Applied, Team review, You vouch. `step` is the one happening now (1–3).
 */
function Standing({
  photo,
  kicker,
  title,
  line,
  step,
  paused,
  appliedAt,
  children,
}: {
  photo: PhotoName;
  kicker: string;
  title: string;
  line: string;
  step: 1 | 2 | 3;
  paused?: boolean;
  appliedAt?: string | null;
  children?: ReactNode;
}) {
  const c = useColors();
  return (
    <PhotoPage photo={photo} kicker={kicker} title={title} line={line}>
      <View style={[{ marginHorizontal: space.lg, marginBottom: space.xl, padding: space.xl, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }, cardShadow(c.shadow)]}>
        <Stage icon="pencil" title="Applied" sub={appliedAt ? longDate(appliedAt) : undefined} state={step > 1 ? 'done' : 'now'} />
        <Stage icon={paused ? 'pause' : 'shield'} title={paused ? 'Paused by the team' : 'Team review'} sub={step === 2 && !paused ? 'In progress' : undefined} state={step > 2 ? 'done' : step === 2 ? (paused ? 'held' : 'now') : 'next'} />
        <Stage icon="heart" title="You vouch for friends" state={step === 3 ? 'now' : 'next'} last />
      </View>
      <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>{children}</View>
    </PhotoPage>
  );
}

type StageState = 'done' | 'now' | 'held' | 'next';

function Stage({ icon, title, sub, state, last }: { icon: IconName; title: string; sub?: string; state: StageState; last?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: space.lg }} accessible accessibilityLabel={`${title}${sub ? `, ${sub}` : ''}${state === 'done' ? ', done' : state === 'now' ? ', now' : ''}`}>
      <View style={{ alignItems: 'center', width: 32 }}>
        <Node state={state} icon={icon} />
        {last ? null : <View style={{ width: 2, flex: 1, minHeight: 26, marginVertical: 4, borderRadius: 1, backgroundColor: state === 'done' ? c.tint : c.fillStrong }} />}
      </View>
      <View style={{ flex: 1, paddingTop: 4, paddingBottom: last ? 0 : space.lg }}>
        <Text variant="headline" weight="700" color={state === 'next' ? 'tertiaryLabel' : 'label'} style={{ fontFamily: rounded }}>
          {title}
        </Text>
        {sub ? (
          <Text variant="footnote" color={state === 'now' ? 'tint' : 'secondaryLabel'} weight={state === 'now' ? '700' : undefined}>
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The dot on the timeline: a filled check when done, a pulsing coral ring while it happens. */
function Node({ state, icon }: { state: StageState; icon: IconName }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (state === 'now' && !reduce) pulse.value = withRepeat(withTiming(1, { duration: 1400 }), -1, false);
  }, [state, reduce, pulse]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.45 * (1 - pulse.value), transform: [{ scale: 1 + pulse.value * 0.9 }] }));
  if (state === 'done') {
    return (
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="check" size={15} color="#FFFFFF" weight="bold" />
      </View>
    );
  }
  const on = state !== 'next';
  return (
    <View style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
      {state === 'now' ? <Animated.View style={[{ position: 'absolute', width: 32, height: 32, borderRadius: 16, backgroundColor: c.tint }, ring]} /> : null}
      <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: on ? c.tint : c.fillStrong, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={14} color={on ? c.tint : c.tertiaryLabel} />
      </View>
    </View>
  );
}
