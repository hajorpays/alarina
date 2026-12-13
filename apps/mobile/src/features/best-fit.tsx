import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { PROFILE_PROMPTS, type BestFit, type PersonCard } from '@alarina/shared';
import { ImmersiveProfile } from '@/features/immersive-profile';
import { api, errorMessage } from '@/lib/api';
import { reasonIcon } from '@/lib/best-pick';
import { prefs } from '@/lib/storage';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Mascot, type MascotName } from '@/ui/mascot';
import { haptic, Text } from '@/ui/primitives';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * "Who fits me best here?" (one choice instead of a whole deck). When you get a pass, Discover
 * first asks whether you'd like a suggestion; say yes and the single best fit in that circle is
 * revealed with plain reasons, or carry on browsing. Asked once per pass, on this device.
 * Only people you could already see are ever suggested, and no score is shown.
 */
const ASKED_KEY = 'alarina.bestfit.asked.v1';

export async function bestFitAsked(passId: string): Promise<boolean> {
  try {
    const raw = await prefs.get(ASKED_KEY);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) && ids.includes(passId);
  } catch {
    return false;
  }
}

export async function markBestFitAsked(passId: string): Promise<void> {
  try {
    const raw = await prefs.get(ASKED_KEY);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
    await prefs.set(ASKED_KEY, JSON.stringify([passId, ...list.filter((x) => x !== passId)].slice(0, 30)));
  } catch {
    // Asking twice is harmless.
  }
}

type Stage = 'ask' | 'finding' | 'found' | 'none' | 'error';

/** Give it a `key` per opening so each one starts fresh. */
export function BestFitSheet({
  circle,
  ask,
  onClose,
  onView,
  onDecide,
  canLike,
  guide,
  faces = [],
}: {
  /** The circle to suggest from; null closes the sheet. */
  circle: { id: string; name: string } | null;
  /** Ask first (when a pass has just arrived); false goes straight to the suggestion. */
  ask: boolean;
  onClose: () => void;
  /** Closed the reveal without answering: keep them on top of the deck. */
  onView: (fit: BestFit) => void;
  /** Answered from the reveal: Interested (true) or Not now (false). */
  onDecide: (fit: BestFit, liked: boolean) => void;
  /** Whether an Interested is left today. */
  canLike: boolean;
  /** The companion making the pick (Obi or Phebe), when it's their suggestion. */
  guide?: MascotName;
  /** A few cards from your deck, shown heavily blurred while shuffling. */
  faces?: PersonCard[];
}) {
  const [stage, setStage] = useState<Stage>(ask ? 'ask' : 'finding');
  const [fit, setFit] = useState<BestFit | null>(null);
  const [err, setErr] = useState<string>();
  const circleId = circle?.id;

  useEffect(() => {
    if (stage !== 'finding' || !circleId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The pick first (a moment), so the wheel can land on them; then the whole spin plays out.
    api<BestFit | null>(`/discover/best?circle=${encodeURIComponent(circleId)}`)
      .then((res) => {
        if (!live) return;
        if (!res) return setStage('none');
        setFit(res);
        timer = setTimeout(() => {
          if (!live) return;
          haptic.success();
          setStage('found');
        }, SHUFFLE_MS + 150);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setErr(errorMessage(e));
        setStage('error');
      });
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [stage, circleId]);

  // Found: the shuffle sheet steps aside, then the pick opens full screen (iOS can't show two
  // modals at once, so a beat in between).
  const [reveal, setReveal] = useState<BestFit | null>(null);
  useEffect(() => {
    if (stage !== 'found' || !fit) return;
    const t = setTimeout(() => setReveal(fit), 450);
    return () => clearTimeout(t);
  }, [stage, fit]);

  return (
    <>
    <PickReveal
      fit={reveal}
      guide={guide}
      circleName={circle?.name ?? ''}
      canLike={canLike}
      onClose={() => {
        const f = reveal;
        setReveal(null);
        if (f) onView(f);
      }}
      onDecide={(liked) => {
        const f = reveal;
        setReveal(null);
        if (f) onDecide(f, liked);
      }}
    />
    <BottomSheet visible={!!circle && stage !== 'found'} onClose={onClose}>
      {stage === 'ask' ? (
        <Ask circleName={circle?.name ?? ''} onYes={() => setStage('finding')} onNo={onClose} />
      ) : stage === 'finding' || stage === 'found' ? (
        // The shuffle stays on screen while the pick opens as their profile.
        <Finding circleName={circle?.name ?? ''} guide={guide} faces={faces} pick={fit?.card ?? null} />
      ) : (
        <Nothing error={stage === 'error' ? (err ?? 'That didn’t work. Please try again.') : null} onClose={onClose} />
      )}
    </BottomSheet>
    </>
  );
}

/** A sparkle on its own (no disc behind it), breathing gently: the one bit of decoration. */
function Sparkle({ size = 46 }: { size?: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const breathe = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    breathe.set(withRepeat(withSequence(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1400, easing: Easing.inOut(Easing.sin) })), -1));
  }, [breathe, reduce]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1 + breathe.get() * 0.08 }, { rotate: `${breathe.get() * 8}deg` }] }));
  return (
    <Animated.View style={[{ alignSelf: 'center' }, style]}>
      <Icon name="sparkles" size={size} color={c.tint} />
    </Animated.View>
  );
}

function PrimaryButton({ label, icon, onPress }: { label: string; icon?: IconName; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      style={({ pressed }) => ({ height: 56, borderRadius: 28, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, transform: [{ scale: pressed ? 0.98 : 1 }] })}
    >
      {icon ? <Icon name={icon} size={16} color="#FFFFFF" /> : null}
      <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.fillStrong : c.fill })}
    >
      <Text variant="headline" weight="700">
        {label}
      </Text>
    </Pressable>
  );
}

/** Small spaced capitals, as on the full-screen member view. */
function Eyebrow({ children, color }: { children: string; color?: string }) {
  const c = useColors();
  return (
    <Text variant="caption1" weight="800" numberOfLines={1} style={{ color: color ?? c.secondaryLabel, letterSpacing: 2.2 }}>
      {children.toUpperCase()}
    </Text>
  );
}

const PROMISES: { icon: IconName; text: string }[] = [
  { icon: 'heartLine', text: 'Picked from what you both want' },
  { icon: 'shieldLine', text: 'Only people you could already see' },
  { icon: 'eyeSlash', text: 'No scores, and nobody is told' },
];

function Ask({ circleName, onYes, onNo }: { circleName: string; onYes: () => void; onNo: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.lg, paddingTop: space.sm }}>
      <Sparkle />
      <View style={{ gap: space.sm, alignItems: 'center' }}>
        {circleName ? <Eyebrow>{circleName}</Eyebrow> : null}
        <Text weight="800" align="center" style={{ fontSize: 30, lineHeight: 35, letterSpacing: -0.6, fontFamily: rounded }}>
          Start with your{'\n'}best fit?
        </Text>
        <Text variant="body" color="secondaryLabel" align="center" style={{ paddingHorizontal: space.lg }}>
          One person, chosen for you, before you browse everyone.
        </Text>
      </View>
      <View style={{ gap: 12, paddingHorizontal: space.md, paddingVertical: space.md, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface }}>
        {PROMISES.map((p) => (
          <View key={p.text} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={{ width: 24, alignItems: 'center' }}>
              <Icon name={p.icon} size={18} color={c.tint} />
            </View>
            <Text variant="subheadline" weight="600" style={{ flex: 1 }}>
              {p.text}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ gap: space.sm }}>
        <PrimaryButton label="Show My Best Fit" icon="sparkles" onPress={onYes} />
        <SecondaryButton label="Browse Everyone" onPress={onNo} />
      </View>
    </View>
  );
}

/** How long each beat lasts: the spin (fast, slowing, rocking, settling), checking, found. */
const BEATS = [2400, 700, 900];
const SHUFFLE_MS = BEATS.reduce((a, b) => a + b, 0);
/** Strong enough that nobody can be recognised: you sense people, not faces. */
const BLUR = 36;
/** Photos round the dial, how far it turns (in photos) before it settles, and its size. */
const SPOKES = 10;
const TURNS = 13;
const DIAL = 330;
const RING = 116;
const DOT = 54;
/** The photo that ends up under the pointer: the pick. */
const FRONT = TURNS % SPOKES;

/**
 * The search, as a dial: your companion in the middle, and photos from your deck (people you could
 * already see, blurred past recognition) evenly spaced on a ring around them. The ring spins fast,
 * slows, rocks back and forth under the coral pointer and settles, with a tick each time a photo
 * passes it. A coral arc sweeps the ring while it checks; then the chosen photo glides into the
 * middle and grows, and the rest fade away. The photo that lands is always the pick.
 */
function Finding({ circleName, guide, faces, pick }: { circleName: string; guide?: MascotName; faces: PersonCard[]; pick: PersonCard | null }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [beat, setBeat] = useState(0);
  const turn = useSharedValue(0);
  const land = useSharedValue(0);
  const sweep = useSharedValue(0);
  const pulse = useSharedValue(0);
  const started = !!pick;

  // The dial starts once the pick is known (usually a moment), so it can land on them.
  useEffect(() => {
    if (!started) return;
    if (!reduce) {
      const rock = Easing.inOut(Easing.sin);
      turn.set(
        withSequence(
          withTiming(TURNS + 0.25, { duration: 1800, easing: Easing.bezier(0.25, 0.6, 0.3, 1) }),
          withTiming(TURNS - 0.1, { duration: 320, easing: rock }),
          withTiming(TURNS, { duration: 260, easing: rock }),
        ),
      );
    } else turn.set(TURNS);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 0;
    BEATS.slice(0, -1).forEach((ms, i) => {
      at += ms;
      timers.push(
        setTimeout(() => {
          setBeat(i + 1);
          if (i + 1 === BEATS.length - 1) {
            // Found: a double heartbeat.
            haptic.impact();
            timers.push(setTimeout(haptic.impact, 140));
          } else haptic.tap();
        }, at),
      );
    });
    return () => timers.forEach(clearTimeout);
  }, [started, turn, reduce]);

  useEffect(() => {
    if (beat === 1 && !reduce) {
      sweep.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.linear }), -1));
      pulse.set(withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.sin) }), -1, true));
    }
    if (beat === 2) {
      sweep.set(0);
      pulse.set(0);
      land.set(reduce ? 1 : withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }));
    }
  }, [beat, reduce, sweep, pulse, land]);

  // A tick each time a photo passes the pointer.
  useAnimatedReaction(
    () => Math.round(turn.get()),
    (now, before) => {
      if (before !== null && now !== before) scheduleOnRN(haptic.tap);
    },
  );

  // Everyone else round the ring; the pick in the place that lands under the pointer.
  const others = faces.filter((f) => f.userId !== pick?.userId);
  const faceAt = (i: number) => (i === FRONT ? (pick ?? undefined) : others.length ? others[i % others.length] : pick ?? undefined);

  const arc = useAnimatedStyle(() => ({ opacity: sweep.get() > 0 ? 1 : 0, transform: [{ rotate: `${sweep.get() * 360}deg` }] }));
  const middle = useAnimatedStyle(() => ({ opacity: 1 - land.get(), transform: [{ scale: 1 - land.get() * 0.15 }] }));
  const track = useAnimatedStyle(() => ({ opacity: 1 - land.get() * 0.7 }));

  const titles = [guide ? `${guide} is spinning the dial` : 'Spinning the dial', 'Checking who fits you both', 'Found someone…'];
  const lines = [circleName ? `Everyone you could meet in ${circleName}` : 'Everyone you could meet', 'What you want, and what they want', 'Ready?'];
  return (
    <View style={{ gap: space.lg, paddingTop: space.sm, paddingBottom: space.sm }}>
      <View style={{ height: DIAL + 4, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: DIAL, height: DIAL, alignItems: 'center', justifyContent: 'center' }}>
          {/* The ring, and the coral arc that sweeps it while checking. */}
          <Animated.View style={[{ position: 'absolute', width: RING * 2, height: RING * 2, borderRadius: RING, borderWidth: 1.5, borderColor: c.separator }, track]} />
          <Animated.View style={[{ position: 'absolute', width: RING * 2, height: RING * 2, borderRadius: RING, borderWidth: 2, borderColor: 'transparent', borderTopColor: c.tint }, arc]} />
          {/* The companion in the middle. */}
          <Animated.View style={middle}>{guide ? <Mascot name={guide} size={72} mood="happy" calm /> : <Icon name="sparkles" size={40} color={c.tint} />}</Animated.View>
          {/* The pointer, at the top. */}
          <View style={{ position: 'absolute', top: DIAL / 2 - RING - DOT * 0.65 - 13, width: 0, height: 0, borderLeftWidth: 8, borderRightWidth: 8, borderTopWidth: 11, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: c.tint }} />
          {Array.from({ length: SPOKES }, (_, i) => (
            <Dot key={i} i={i} front={i === FRONT} turn={turn} land={land} pulse={pulse} face={faceAt(i)} />
          ))}
        </View>
      </View>
      <View style={{ gap: 4, alignItems: 'center', minHeight: 58 }} accessibilityLiveRegion="polite">
        <Animated.View key={beat} entering={FadeIn.duration(260)} style={{ alignItems: 'center', gap: 4 }}>
          <Text weight="800" align="center" style={{ fontSize: 24, lineHeight: 29, fontFamily: rounded, letterSpacing: -0.4 }}>
            {titles[beat]}
          </Text>
          <Text variant="subheadline" color="secondaryLabel" align="center" numberOfLines={1}>
            {lines[beat]}
          </Text>
        </Animated.View>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: space.xxl }}>
        {BEATS.map((ms, i) => (
          <Beat key={i} state={!started ? 'next' : i < beat ? 'done' : i === beat ? 'now' : 'next'} ms={ms} />
        ))}
      </View>
    </View>
  );
}

/** One segment of the progress line: fills over its beat. */
function Beat({ state, ms }: { state: 'done' | 'now' | 'next'; ms: number }) {
  const c = useColors();
  const w = useSharedValue(state === 'done' ? 1 : 0);
  useEffect(() => {
    if (state === 'done') w.set(withTiming(1, { duration: 120 }));
    else if (state === 'now') w.set(withTiming(1, { duration: ms, easing: Easing.linear }));
  }, [state, ms, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  return (
    <View style={{ flex: 1, height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: c.fill }}>
      <Animated.View style={[{ height: '100%', borderRadius: 2, backgroundColor: c.tint }, fill]} />
    </View>
  );
}

/**
 * One photo on the ring, placed by the dial's turn (the top is under the pointer). Near the top it
 * swells a little; once found, the chosen one glides to the middle and grows, the rest fade.
 */
function Dot({ i, front, turn, land, pulse, face }: { i: number; front: boolean; turn: SharedValue<number>; land: SharedValue<number>; pulse: SharedValue<number>; face?: PersonCard }) {
  const c = useColors();
  const style = useAnimatedStyle(() => {
    const a = ((i - turn.get()) / SPOKES) * Math.PI * 2 - Math.PI / 2;
    // How close to the pointer (1 right under it, 0 a step or more away).
    let off = (((i - turn.get()) % SPOKES) + SPOKES) % SPOKES;
    if (off > SPOKES / 2) off -= SPOKES;
    const near = Math.max(0, 1 - Math.abs(off));
    const x = Math.cos(a) * RING;
    const y = Math.sin(a) * RING;
    const l = land.get();
    if (front) {
      return {
        opacity: 1,
        zIndex: 20,
        transform: [{ translateX: x * (1 - l) }, { translateY: y * (1 - l) }, { scale: (1 + near * 0.12 + pulse.get() * 0.03) * (1 + l * 0.8) }],
      };
    }
    return {
      opacity: (0.7 + near * 0.3) * (1 - l),
      zIndex: 10,
      transform: [{ translateX: x }, { translateY: y }, { scale: (1 + near * 0.12) * (1 - l * 0.15) }],
    };
  });
  const halo = useAnimatedStyle(() => ({ opacity: front ? Math.max(land.get(), pulse.get()) : 0 }));
  return (
    <Animated.View style={[{ position: 'absolute' }, style]}>
      <Animated.View style={[{ position: 'absolute', inset: -5, borderRadius: DOT, borderWidth: 2.5, borderColor: c.tint }, halo]} />
      <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, overflow: 'hidden', backgroundColor: '#1C1C1E', borderWidth: 2.5, borderColor: '#FFFFFF', boxShadow: '0 6px 16px rgba(0,0,0,0.22)' }}>
        {face ? <PersonPhoto userId={face.userId} position={face.photos[0] ?? 0} blur={BLUR} style={StyleSheet.absoluteFill} /> : null}
      </View>
    </Animated.View>
  );
}

/**
 * The pick, shown like a profile page (the same full-screen layout, photos, name and details) but
 * as its own reveal. Your companion pops up over the photo to say "Here's my pick for you!", then
 * steps aside; "✨ Phebe's pick for you" stays on the photo, and the details open with the
 * companion and "Why you two". Act right here (Not Now / Interested), or close to keep browsing
 * with them on top of the deck.
 */
function PickReveal({ fit, guide, circleName, canLike, onClose, onDecide }: { fit: BestFit | null; guide?: MascotName; circleName: string; canLike: boolean; onClose: () => void; onDecide: (liked: boolean) => void }) {
  const c = useColors();
  // The companion stays until you're done with it: tapped away, or the details opened.
  const [photoFull, setPhotoFull] = useState(true);
  const [heard, setHeard] = useState(false);
  const [openDetails, setOpenDetails] = useState(0);
  if (!fit) return null;
  const p = fit.card;
  return (
    <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <ImmersiveProfile
          userId={p.userId}
          photos={p.photos.length ? p.photos : [0]}
          name={p.firstName}
          age={p.age}
          location={p.location}
          badge={p.vouch}
          chips={
            <>
              {heard || !guide ? (
                <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.tint }}>
                  <Icon name="sparkles" size={12} color="#FFFFFF" />
                  <Text variant="footnote" weight="800" style={{ color: '#FFFFFF' }}>
                    {guide ? `${guide}’s pick for you` : 'Your best fit'}
                  </Text>
                </View>
              ) : null}
              {p.verified ? <GlassPill icon="shield" label="ID verified" /> : null}
            </>
          }
          moreLabel="Why you two"
          actions={
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xxl }}>
              <RevealButton icon="close" label="Not Now" size={64} onPress={() => onDecide(false)} />
              <RevealButton icon="heart" label="Interested" size={76} solid disabled={!canLike} onPress={() => onDecide(true)} />
            </View>
          }
          onClose={onClose}
          openDetails={openDetails}
          onExpandedChange={(full) => {
            setPhotoFull(full);
            if (!full) setHeard(true);
          }}
        >
          <PickDetails fit={fit} guide={guide} />
        </ImmersiveProfile>
        {guide && photoFull && !heard ? <PickBanner guide={guide} name={p.firstName} onPress={() => setOpenDetails((n) => n + 1)} /> : null}
      </View>
    </Modal>
  );
}

/**
 * Your companion's note, as a standard in-app banner: it slides down under the top buttons (off
 * their face) and stays until you've seen why or answered. Tapping it opens "Why you two".
 */
function PickBanner({ guide, name, onPress }: { guide: MascotName; name: string; onPress: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      entering={reduce ? undefined : FadeIn.delay(300).duration(320)}
      exiting={reduce ? undefined : FadeOut.duration(200)}
      style={{ position: 'absolute', top: insets.top + 56, left: space.lg, right: space.lg }}
    >
      <Pressable
        onPress={() => {
          haptic.tap();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${guide}: here's my pick for you. See why you and ${name} fit.`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingVertical: 10,
          paddingLeft: 10,
          paddingRight: space.lg,
          borderRadius: 24,
          borderCurve: 'continuous',
          backgroundColor: c.surface,
          boxShadow: '0 10px 28px rgba(0,0,0,0.28)',
          transform: [{ scale: pressed ? 0.98 : 1 }],
        })}
      >
        <Mascot name={guide} size={46} mood="happy" still />
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="headline" weight="800" numberOfLines={1}>
            Here’s my pick for you!
          </Text>
          <Text variant="subheadline" weight="600" numberOfLines={1} style={{ color: c.tint }}>
            {`See why you and ${name} fit`}
          </Text>
        </View>
        <Icon name="chevron" size={13} color={c.tertiaryLabel} />
      </Pressable>
    </Animated.View>
  );
}

/**
 * The details under the photo, as clear sections with very little text: "You & Ada" (your faces
 * and how much you share), quick facts at a glance, why you two in one card, a few lines about
 * them, what they're into, and their prompt answers to swipe through.
 */
function PickDetails({ fit, guide }: { fit: BestFit; guide?: MascotName }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const p = fit.card;
  const reasons = fit.reasons.length ? fit.reasons : ['You each fit what the other is looking for.'];
  const facts: { icon: IconName; label: string; value: string }[] = [
    ...(p.location ? [{ icon: 'pinLine' as IconName, label: 'Lives in', value: p.location }] : []),
    ...(p.intention ? [{ icon: 'heartLine' as IconName, label: 'Looking for', value: p.intention }] : []),
    ...(p.verified ? [{ icon: 'shieldLine' as IconName, label: 'Identity', value: 'Verified' }] : []),
  ];
  const enter = (_i: number) => (reduce ? undefined : FadeIn.duration(240));
  return (
    <>
      {/* You & them. */}
      <Animated.View entering={enter(0)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, overflow: 'hidden', borderWidth: 3, borderColor: c.background, backgroundColor: c.fill }}>
            <PersonPhoto own position={0} style={{ flex: 1 }} />
          </View>
          <View style={{ marginHorizontal: -9, zIndex: 2, width: 26, alignItems: 'center' }}>
            <Icon name="heart" size={22} color={c.tint} />
          </View>
          <View style={{ width: 52, height: 52, borderRadius: 26, overflow: 'hidden', borderWidth: 3, borderColor: c.background, backgroundColor: c.fill }}>
            <PersonPhoto userId={p.userId} position={p.photos[0] ?? 0} style={{ flex: 1 }} />
          </View>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight="800" numberOfLines={1} style={{ fontSize: 22, lineHeight: 27, fontFamily: rounded, letterSpacing: -0.4 }}>
            You & {p.firstName}
          </Text>
          <Text variant="footnote" weight="700" numberOfLines={1} style={{ color: c.tint }}>
            {`${guide ? `${guide}’s pick` : 'Best fit'} · ${reasons.length === 1 ? '1 thing' : `${reasons.length} things`} in common`}
          </Text>
        </View>
      </Animated.View>

      {/* At a glance. */}
      {facts.length ? (
        <Animated.View entering={enter(1)} style={{ flexDirection: 'row', gap: space.sm }}>
          {facts.map((f) => (
            <View key={f.label} style={{ flex: 1, gap: 6, padding: space.md, borderRadius: 18, borderCurve: 'continuous', backgroundColor: c.surface }}>
              <Icon name={f.icon} size={20} color={c.tint} />
              <View style={{ gap: 1 }}>
                <Text variant="caption1" weight="600" color="secondaryLabel" numberOfLines={1}>
                  {f.label}
                </Text>
                <Text variant="subheadline" weight="800" numberOfLines={2}>
                  {f.value}
                </Text>
              </View>
            </View>
          ))}
        </Animated.View>
      ) : null}

      {/* Why you two. */}
      <Animated.View entering={enter(2)} style={{ gap: space.sm }}>
        <SectionTitle>Why you two</SectionTitle>
        <View style={{ borderRadius: 20, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
          {reasons.map((r, i) => (
            <View key={r} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 14, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
              <Icon name={reasonIcon(r)} size={20} color={c.tint} />
              <Text variant="subheadline" weight="600" numberOfLines={2} style={{ flex: 1 }}>
                {r}
              </Text>
              <Icon name="check" size={13} color={c.green} />
            </View>
          ))}
        </View>
      </Animated.View>

      {/* About them. */}
      {p.bio ? (
        <Animated.View entering={enter(3)} style={{ gap: space.sm }}>
          <SectionTitle>About</SectionTitle>
          <Text variant="body" numberOfLines={5} style={{ fontSize: 17, lineHeight: 25 }}>
            {p.bio}
          </Text>
        </Animated.View>
      ) : null}

      {/* What they're into. */}
      {p.interests.length ? (
        <Animated.View entering={enter(4)} style={{ gap: space.sm }}>
          <SectionTitle>Into</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {p.interests.map((t) => (
              <View key={t} style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: c.surface }}>
                <Text variant="subheadline" weight="600">
                  {t}
                </Text>
              </View>
            ))}
          </View>
        </Animated.View>
      ) : null}

      {/* In their own words: swipe through. */}
      {p.prompts.length ? (
        <Animated.View entering={enter(5)} style={{ gap: space.sm }}>
          <SectionTitle>In their words</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={252} decelerationRate="fast" style={{ marginHorizontal: -space.xl }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl }}>
            {p.prompts.map((q) => (
              <View key={q.prompt} style={{ width: 244, minHeight: 120, padding: space.lg, gap: 8, borderRadius: 20, borderCurve: 'continuous', backgroundColor: c.surface }}>
                <Icon name="quote" size={16} color={c.tint} />
                <Text variant="footnote" weight="700" color="secondaryLabel" numberOfLines={1}>
                  {PROFILE_PROMPTS[q.prompt]}
                </Text>
                <Text weight="800" numberOfLines={3} style={{ fontSize: 18, lineHeight: 24 }}>
                  {q.answer}
                </Text>
              </View>
            ))}
          </ScrollView>
        </Animated.View>
      ) : null}
    </>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <Text variant="footnote" weight="800" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.9 }}>
      {children}
    </Text>
  );
}

function GlassPill({ label, icon }: { label: string; icon?: IconName }) {
  return (
    <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(18,18,22,0.5)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' }}>
      {icon ? <Icon name={icon} size={12} color="#FFFFFF" /> : null}
      <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
        {label}
      </Text>
    </View>
  );
}

/** The round Not Now / Interested buttons, as on the profile page. */
function RevealButton({ icon, label, size, solid, disabled, onPress }: { icon: IconName; label: string; size: number; solid?: boolean; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: solid ? c.tint : 'rgba(18,18,22,0.6)',
        borderWidth: solid ? 0 : StyleSheet.hairlineWidth,
        borderColor: 'rgba(255,255,255,0.4)',
        boxShadow: solid ? `0 6px 14px ${c.tint}66` : '0 6px 14px rgba(0,0,0,0.4)',
        opacity: disabled ? 0.5 : 1,
        transform: [{ scale: pressed ? 0.9 : 1 }],
      })}
    >
      <Icon name={icon} size={size * 0.4} color="#FFFFFF" />
    </Pressable>
  );
}

function Nothing({ error, onClose }: { error: string | null; onClose: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.lg, alignItems: 'center', paddingTop: space.md }}>
      <Icon name={error ? 'info' : 'checkCircle'} size={44} color={error ? c.secondaryLabel : c.green} />
      <View style={{ gap: 4, alignItems: 'center', paddingHorizontal: space.lg }}>
        <Text weight="800" align="center" style={{ fontSize: 22, fontFamily: rounded }}>
          {error ? 'Let’s try that again' : 'You’ve seen everyone here'}
        </Text>
        <Text variant="subheadline" color="secondaryLabel" align="center">
          {error ?? 'New people join all the time. We’ll show them to you first.'}
        </Text>
      </View>
      <View style={{ alignSelf: 'stretch' }}>
        <SecondaryButton label="OK" onPress={onClose} />
      </View>
    </View>
  );
}

const PICK_W = 292;
const PICK_H = 92;
const EDGE = 8;

/**
 * The way into Best Fit from Browse: your companion (Obi or Phebe) peeking over the corner of the
 * deck with a crisp speech bubble, "Want my pick? I'll find who fits you best". Drag them anywhere
 * over the deck; let go and they snap to the nearer side (mirrored on the left, so the bubble
 * still points at them). Tap to start; ✕ closes it for this circle until the app is next opened.
 */
export function CompanionPick({ name, circleName, width, height, onPress, onClose }: { name: MascotName; circleName: string; width: number; height: number; onPress: () => void; onClose: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const minX = EDGE;
  const maxX = Math.max(EDGE, width - PICK_W - EDGE);
  // From peeking over the top edge down to just above the round buttons.
  const minY = -34;
  const maxY = Math.max(minY, height - PICK_H - 64);
  const x = useSharedValue(maxX);
  const y = useSharedValue(minY);
  const from = useSharedValue({ x: 0, y: 0 });
  const lift = useSharedValue(0);
  const [left, setLeft] = useState(false);

  const pan = usePanGesture({
    minDistance: 6,
    onActivate: () => {
      'worklet';
      from.set({ x: x.get(), y: y.get() });
      lift.set(withTiming(1, { duration: 120 }));
    },
    onUpdate: (e) => {
      'worklet';
      x.set(Math.min(maxX, Math.max(minX, from.get().x + e.translationX)));
      y.set(Math.min(maxY, Math.max(minY, from.get().y + e.translationY)));
    },
    onDeactivate: () => {
      'worklet';
      const toLeft = x.get() < (minX + maxX) / 2;
      x.set(withSpring(toLeft ? minX : maxX, { damping: 20, stiffness: 220 }));
      lift.set(withTiming(0, { duration: 160 }));
      scheduleOnRN(setLeft, toLeft);
      scheduleOnRN(haptic.tap);
    },
  });
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: 1 + lift.get() * 0.04 }] }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View entering={reduce ? undefined : FadeIn.duration(320)} style={[{ position: 'absolute', left: 0, top: 0, width: PICK_W, height: PICK_H, zIndex: 10 }, place]}>
        <Pressable
          onPress={() => {
            haptic.tap();
            onPress();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${name}: want me to pick for you? Tap to find your best fit in ${circleName}.`}
          accessibilityHint="Drag to move"
          style={{ flex: 1, flexDirection: left ? 'row-reverse' : 'row', alignItems: 'flex-end', gap: 2 }}
        >
          {/* The bubble: crisp edge, soft shadow, a tail pointing at the companion. */}
          <View style={{ flex: 1, marginBottom: 22 }}>
            <View
              style={{
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 18,
                borderCurve: 'continuous',
                backgroundColor: c.surface,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: c.separator,
                boxShadow: '0 6px 18px rgba(0,0,0,0.16), 0 1px 2px rgba(0,0,0,0.08)',
                gap: 1,
              }}
            >
              <Text variant="subheadline" weight="800" numberOfLines={1}>
                Want me to pick for you?
              </Text>
              {/* The action, said plainly and in coral, with an arrow: it's a button. */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text variant="footnote" weight="800" numberOfLines={1} style={{ color: c.tint }}>
                  Tap to find your best fit
                </Text>
                <Icon name="chevron" size={10} color={c.tint} />
              </View>
            </View>
            <View
              style={{
                position: 'absolute',
                bottom: -7,
                [left ? 'left' : 'right']: 14,
                width: 14,
                height: 14,
                backgroundColor: c.surface,
                borderRightWidth: StyleSheet.hairlineWidth,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderColor: c.separator,
                transform: [{ rotate: '45deg' }],
              }}
            />
          </View>
          <Mascot name={name} size={58} mood="happy" />
        </Pressable>
        {/* Close: a small round ✕ on the bubble's outer corner. */}
        <Pressable
          onPress={() => {
            haptic.tap();
            onClose();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={({ pressed }) => ({
            position: 'absolute',
            top: -8,
            [left ? 'right' : 'left']: left ? -8 : -8,
            width: 22,
            height: 22,
            borderRadius: 11,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: c.surface,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: c.separator,
            boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon name="close" size={9} color={c.secondaryLabel} />
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}
