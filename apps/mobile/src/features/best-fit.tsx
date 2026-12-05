import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeInUp, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import type { BestFit } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { prefs } from '@/lib/storage';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon } from '@/ui/icon';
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
        <Finding />
      ) : stage === 'found' && fit ? (
        <Found fit={fit} onView={() => onView(fit)} onBrowse={onClose} />
      ) : (
        <Nothing message={stage === 'error' ? (err ?? 'Something went wrong.') : 'Nobody new to suggest here right now.'} onClose={onClose} />
      )}
    </BottomSheet>
  );
}

function Spark({ size = 64 }: { size?: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const glow = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    glow.set(withRepeat(withSequence(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1100, easing: Easing.inOut(Easing.sin) })), -1));
  }, [glow, reduce]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.25 + glow.get() * 0.35, transform: [{ scale: 1 + glow.get() * 0.12 }] }));
  return (
    <View style={{ width: size * 1.5, height: size * 1.5, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: size * 1.35, height: size * 1.35, borderRadius: size, backgroundColor: c.tint }, ring]} />
      <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
        <Icon name="sparkles" size={size * 0.42} color="#FFFFFF" />
      </View>
    </View>
  );
}

function Ask({ circleName, onYes, onNo }: { circleName: string; onYes: () => void; onNo: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.lg }}>
      <Spark />
      <View style={{ gap: 6, alignItems: 'center' }}>
        <Text weight="800" align="center" style={{ fontSize: 24, lineHeight: 30, fontFamily: rounded }}>
          Want a suggestion first?
        </Text>
        <Text variant="subheadline" color="secondaryLabel" align="center" style={{ paddingHorizontal: space.md }}>
          {`Your pass to ${circleName} is ready. I can point out who fits you best, or you can browse everyone.`}
        </Text>
      </View>
      <View style={{ gap: space.sm }}>
        <Pressable
          onPress={() => {
            haptic.tap();
            onYes();
          }}
          accessibilityRole="button"
          style={({ pressed }) => ({ height: 54, borderRadius: 27, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, opacity: pressed ? 0.85 : 1 })}
        >
          <Icon name="sparkles" size={15} color="#FFFFFF" />
          <Text variant="headline" weight="700" style={{ color: '#FFFFFF' }}>
            Suggest Someone
          </Text>
        </Pressable>
        <Pressable onPress={onNo} accessibilityRole="button" style={({ pressed }) => ({ height: 50, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text variant="headline" weight="600" color="secondaryLabel">
            I’ll Browse Myself
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function Finding() {
  const c = useColors();
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
      <Spark size={56} />
      <Text variant="headline" weight="700">
        Finding your best fit…
      </Text>
      <ActivityIndicator color={c.tint} />
    </Animated.View>
  );
}

function Found({ fit, onView, onBrowse }: { fit: BestFit; onView: () => void; onBrowse: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const p = fit.card;
  const facts = [p.age ? String(p.age) : null, p.location].filter(Boolean).join(' · ');
  const reasons = fit.reasons.length ? fit.reasons : ['You fit what each other is looking for.'];
  return (
    <View style={{ gap: space.lg }}>
      <Animated.View entering={reduce ? undefined : FadeIn.duration(220)} style={{ alignSelf: 'center' }}>
        <View style={{ width: 200, height: 250, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fillStrong }}>
          <PersonPhoto userId={p.userId} position={p.photos[0] ?? 0} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.65)']} locations={[0.5, 1]} style={StyleSheet.absoluteFill} />
          <View style={{ position: 'absolute', left: space.md, right: space.md, bottom: space.md }}>
            <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 24, lineHeight: 28, fontFamily: rounded }}>
              {p.firstName}
            </Text>
            {facts ? (
              <Text variant="footnote" weight="600" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)' }}>
                {facts}
              </Text>
            ) : null}
          </View>
        </View>
        <Animated.View
          entering={reduce ? undefined : FadeInUp.delay(260).duration(300)}
          style={{ position: 'absolute', top: -12, alignSelf: 'center', height: 28, paddingHorizontal: 12, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: c.tint, borderWidth: 3, borderColor: c.background }}
        >
          <Icon name="sparkles" size={11} color="#FFFFFF" />
          <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
            Best fit for you
          </Text>
        </Animated.View>
      </Animated.View>

      <View style={{ gap: space.sm }}>
        {reasons.map((r, i) => (
          <Animated.View key={r} entering={reduce ? undefined : FadeInDown.delay(320 + i * 90).duration(280)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tintedFill }}>
              <Icon name="check" size={10} color={c.tint} />
            </View>
            <Text variant="subheadline" weight="600" style={{ flex: 1 }}>
              {r}
            </Text>
          </Animated.View>
        ))}
      </View>

      <View style={{ gap: space.sm }}>
        <Pressable
          onPress={() => {
            haptic.tap();
            onView();
          }}
          accessibilityRole="button"
          style={({ pressed }) => ({ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, opacity: pressed ? 0.85 : 1 })}
        >
          <Text variant="headline" weight="700" style={{ color: '#FFFFFF' }}>
            {`See ${p.firstName}`}
          </Text>
        </Pressable>
        <Pressable onPress={onBrowse} accessibilityRole="button" style={({ pressed }) => ({ height: 50, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text variant="headline" weight="600" color="secondaryLabel">
            {fit.others > 0 ? `Browse Everyone (${fit.others + 1})` : 'Close'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function Nothing({ message, onClose }: { message: string; onClose: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.lg, alignItems: 'center', paddingTop: space.md }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
        <Icon name="sparkles" size={22} color={c.secondaryLabel} />
      </View>
      <Text variant="headline" weight="700" align="center">
        {message}
      </Text>
      <Pressable onPress={onClose} accessibilityRole="button" style={({ pressed }) => ({ alignSelf: 'stretch', height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 })}>
        <Text variant="headline" weight="700">
          OK
        </Text>
      </Pressable>
    </View>
  );
}
