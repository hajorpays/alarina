import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import type { BestFit } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { prefs } from '@/lib/storage';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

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
}: {
  /** The circle to suggest from; null closes the sheet. */
  circle: { id: string; name: string } | null;
  /** Ask first (when a pass has just arrived); false goes straight to the suggestion. */
  ask: boolean;
  onClose: () => void;
  onView: (fit: BestFit) => void;
}) {
  const [stage, setStage] = useState<Stage>(ask ? 'ask' : 'finding');
  const [fit, setFit] = useState<BestFit | null>(null);
  const [err, setErr] = useState<string>();
  const circleId = circle?.id;

  useEffect(() => {
    if (stage !== 'finding' || !circleId) return;
    let live = true;
    // A short beat so the reveal feels considered, not instant.
    const minWait = new Promise((r) => setTimeout(r, 900));
    Promise.all([api<BestFit | null>(`/discover/best?circle=${encodeURIComponent(circleId)}`), minWait])
      .then(([res]) => {
        if (!live) return;
        setFit(res);
        setStage(res ? 'found' : 'none');
        if (res) haptic.success();
      })
      .catch((e: unknown) => {
        if (!live) return;
        setErr(errorMessage(e));
        setStage('error');
      });
    return () => {
      live = false;
    };
  }, [stage, circleId]);

  return (
    <BottomSheet visible={!!circle} onClose={onClose}>
      {stage === 'ask' ? (
        <Ask circleName={circle?.name ?? ''} onYes={() => setStage('finding')} onNo={onClose} />
      ) : stage === 'finding' ? (
        <Finding circleName={circle?.name ?? ''} />
      ) : stage === 'found' && fit ? (
        <Found fit={fit} onView={() => onView(fit)} onBrowse={onClose} />
      ) : (
        <Nothing message={stage === 'error' ? (err ?? 'Something went wrong.') : 'Nobody new to suggest here right now.'} onClose={onClose} />
      )}
    </BottomSheet>
  );
}

/** A soft, breathing coral glow behind the sparkle: the one bit of motion in the sheet. */
function Spark({ size = 64, busy }: { size?: number; busy?: boolean }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const glow = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    const d = busy ? 700 : 1300;
    glow.set(withRepeat(withSequence(withTiming(1, { duration: d, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: d, easing: Easing.inOut(Easing.sin) })), -1));
  }, [glow, reduce, busy]);
  const outer = useAnimatedStyle(() => ({ opacity: 0.12 + glow.get() * 0.16, transform: [{ scale: 1 + glow.get() * 0.14 }] }));
  const inner = useAnimatedStyle(() => ({ opacity: 0.22 + glow.get() * 0.2, transform: [{ scale: 1 + glow.get() * 0.06 }] }));
  return (
    <View style={{ width: size * 1.9, height: size * 1.9, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: size * 1.85, height: size * 1.85, borderRadius: size, backgroundColor: c.tint }, outer]} />
      <Animated.View style={[{ position: 'absolute', width: size * 1.4, height: size * 1.4, borderRadius: size, backgroundColor: c.tint }, inner]} />
      <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
        <Icon name="sparkles" size={size * 0.42} color="#FFFFFF" />
      </View>
    </View>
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

function CircleChip({ name }: { name: string }) {
  const c = useColors();
  return (
    <View style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: c.fill }}>
      <Icon name="people" size={12} color={c.secondaryLabel} />
      <Text variant="footnote" weight="700" color="secondaryLabel" numberOfLines={1}>
        {name}
      </Text>
    </View>
  );
}

function Ask({ circleName, onYes, onNo }: { circleName: string; onYes: () => void; onNo: () => void }) {
  return (
    <View style={{ gap: space.lg }}>
      <Spark />
      <View style={{ gap: space.sm, alignItems: 'center' }}>
        <CircleChip name={circleName} />
        <Text weight="800" align="center" style={{ fontSize: 28, lineHeight: 33, letterSpacing: -0.4, fontFamily: rounded }}>
          Start with your{'\n'}best fit?
        </Text>
        <Text variant="body" color="secondaryLabel" align="center" style={{ paddingHorizontal: space.lg }}>
          One person picked from what you both want.
        </Text>
      </View>
      <View style={{ gap: space.sm, paddingTop: space.xs }}>
        <PrimaryButton label="Show My Best Fit" icon="sparkles" onPress={onYes} />
        <SecondaryButton label="Browse Everyone" onPress={onNo} />
      </View>
    </View>
  );
}

function Finding({ circleName }: { circleName: string }) {
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.lg }}>
      <Spark size={58} busy />
      <Text weight="800" align="center" style={{ fontSize: 22, fontFamily: rounded }}>
        Finding your best fit
      </Text>
      <Text variant="subheadline" color="secondaryLabel" align="center" numberOfLines={1}>
        {circleName ? `Looking through ${circleName}…` : 'Looking…'}
      </Text>
    </Animated.View>
  );
}

/** An icon for each reason, from its wording (the reasons are plain sentences). */
function reasonIcon(r: string): IconName {
  const t = r.toLowerCase();
  if (/looking for|goals|relationship/.test(t)) return 'heart';
  if (/you're both in|lagos|state|city|area/.test(t)) return 'location';
  if (/interest/.test(t)) return 'sparkles';
  if (/faith/.test(t)) return 'leaf';
  if (/marriage|timing/.test(t)) return 'calendar';
  if (/family/.test(t)) return 'people';
  if (/smoke/.test(t)) return 'leaf';
  return 'check';
}

function Found({ fit, onView, onBrowse }: { fit: BestFit; onView: () => void; onBrowse: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const p = fit.card;
  const facts = [p.age ? String(p.age) : null, p.location].filter(Boolean).join(' · ');
  const reasons = fit.reasons.length ? fit.reasons : ['You each fit what the other is looking for.'];
  return (
    <View style={{ gap: space.lg }}>
      {/* The photo card: big, edge to edge, name on the photo. Tap it to open the profile. */}
      <Animated.View entering={reduce ? undefined : FadeIn.duration(260)}>
        <Pressable
          onPress={() => {
            haptic.tap();
            onView();
          }}
          accessibilityRole="button"
          accessibilityLabel={`See ${p.firstName}'s profile`}
          style={({ pressed }) => ({ height: 300, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fillStrong, transform: [{ scale: pressed ? 0.985 : 1 }] })}
        >
          <PersonPhoto userId={p.userId} position={p.photos[0] ?? 0} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.7)']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
          <View style={{ position: 'absolute', top: space.md, left: space.md, height: 30, paddingHorizontal: 12, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.tint }}>
            <Icon name="sparkles" size={12} color="#FFFFFF" />
            <Text variant="footnote" weight="800" style={{ color: '#FFFFFF' }}>
              Your best fit
            </Text>
          </View>
          <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 30, lineHeight: 34, letterSpacing: -0.4, fontFamily: rounded }}>
                {p.firstName}
              </Text>
              {facts ? (
                <Text variant="subheadline" weight="600" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.88)' }}>
                  {facts}
                </Text>
              ) : null}
            </View>
            <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.5)' }}>
              <Icon name="expand" size={14} color="#FFFFFF" />
            </View>
          </View>
        </Pressable>
      </Animated.View>

      {/* Why: plain reasons, one per row, never a score. */}
      <View style={{ gap: space.sm }}>
        <Text variant="footnote" weight="800" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.8, marginLeft: space.xs }}>
          Why you two
        </Text>
        <View style={{ borderRadius: radius.card - 6, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fill }}>
          {reasons.map((r, i) => (
            <Animated.View
              key={r}
              entering={reduce ? undefined : FadeInDown.delay(200 + i * 80).duration(260)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 13, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}
            >
              <View style={{ width: 28, alignItems: 'center' }}>
                <Icon name={reasonIcon(r)} size={20} color={c.label} weight="regular" />
              </View>
              <Text variant="subheadline" weight="600" style={{ flex: 1, lineHeight: 20 }}>
                {r}
              </Text>
            </Animated.View>
          ))}
        </View>
      </View>

      <View style={{ gap: space.sm }}>
        <PrimaryButton label={`See ${p.firstName}`} onPress={onView} />
        <SecondaryButton label={fit.others > 0 ? `Browse Everyone · ${fit.others + 1}` : 'Close'} onPress={onBrowse} />
      </View>
    </View>
  );
}

function Nothing({ message, onClose }: { message: string; onClose: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.lg, alignItems: 'center', paddingTop: space.md }}>
      <View style={{ alignItems: 'center' }}>
        <Icon name="sparkles" size={40} color={c.secondaryLabel} weight="regular" />
      </View>
      <Text weight="800" align="center" style={{ fontSize: 20, fontFamily: rounded, paddingHorizontal: space.lg }}>
        {message}
      </Text>
      <View style={{ alignSelf: 'stretch' }}>
        <SecondaryButton label="OK" onPress={onClose} />
      </View>
    </View>
  );
}

/**
 * The way into Best Fit from Browse: a clear, labelled bar above the deck, so nobody has to guess
 * what a sparkle icon does. Shown while the chosen circle still has people you haven't answered.
 */
export function BestFitBar({ circleName, onPress }: { circleName: string; onPress: () => void }) {
  const c = useColors();
  // A small, friendly pill above the deck: one line, in your own words, coral on a soft coral
  // wash. No tiles or arrows; the sparkle twinkles once when it appears.
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`Show me my best fit in ${circleName}`}
      hitSlop={6}
      style={({ pressed }) => ({
        alignSelf: 'center',
        maxWidth: '92%',
        marginBottom: space.sm,
        height: 40,
        paddingHorizontal: 18,
        borderRadius: 20,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        backgroundColor: pressed ? `${c.tint}2E` : c.tintedFill,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Icon name="sparkles" size={15} color={c.tint} bounce />
      <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
        Show me my best fit
      </Text>
      <Text variant="subheadline" weight="500" numberOfLines={1} style={{ color: c.tint, opacity: 0.6, flexShrink: 1 }}>
        {`· ${circleName}`}
      </Text>
    </Pressable>
  );
}
