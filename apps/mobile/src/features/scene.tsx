import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text as RNText, View } from 'react-native';
import Animated, { Easing, FadeInDown, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, ZoomIn, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { Choice } from '@/features/start-flow';
import { useScreen } from '@/lib/screen';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { DUR, EASE_IN, EASE_MORPH, stagger } from '@/ui/motion';

/**
 * The scene behind the questions before sign-up (ADR 0082) and the guided setup (ADR 0039): type and
 * a sheet, nothing else. The question sits on the sheet's edge and moves with it; what we say back
 * stands alone in the middle of the page.
 */

/* ─────────────────────────── Going from step to step ─────────────────────────── */

/**
 * The step on screen, a beat behind the real one: the words leave (`veil` to 1), the step changes,
 * and the next ones arrive (`veil` to 0). With reduced motion the step simply changes.
 */
export function useDissolve<K extends string>(key: K): { shown: K; veil: SharedValue<number> } {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(key);
  const veil = useSharedValue(reduce ? 0 : 1);
  useEffect(() => {
    if (key === shown) {
      veil.set(withTiming(0, { duration: reduce ? 0 : DUR.base, easing: EASE_IN }));
      return;
    }
    veil.set(withTiming(1, { duration: reduce ? 0 : DUR.fast }));
    const t = setTimeout(() => setShown(key), reduce ? 0 : DUR.instant); // Before they're fully down, so the screen is never empty.
    return () => clearTimeout(t);
  }, [key, shown, reduce, veil]);
  return { shown, veil };
}

/* ─────────────────────────── The scene ─────────────────────────── */

/** The big line, a word at a time: each comes up quickly behind the last. */
function Title({ text, size }: { text: string; size: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={text} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: size * 0.22 }}>
      {text.split(' ').map((w, i) => (
        <Animated.Text
          key={`${i}${w}`}
          maxFontSizeMultiplier={1.15}
          entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(Math.min(i, 10) * 28).easing(EASE_IN)}
          style={{ color: c.label, fontSize: size, lineHeight: size * 1.1, fontWeight: '600', letterSpacing: -size * 0.042 }}
        >
          {w}
        </Animated.Text>
      ))}
    </View>
  );
}

/** On the web a hidden overflow can still be scrolled by the browser (a focus, a tap): `clip` can't. */
const CUT = (Platform.OS === 'web' ? 'clip' : 'hidden') as 'hidden';

export function Stage({
  k,
  veil,
  over,
  title,
  sub,
  art,
  artKey,
  children,
  footer,
  bars,
  playing,
  onBars,
  barsLabel,
  onBack,
  onClose,
  locked,
}: {
  /** The step on screen: a new one brings new words in. */
  k: string;
  veil: SharedValue<number>;
  /** A small line above the title: their goal, kept in sight. */
  over?: string;
  title: string;
  sub?: string;
  /** A picture that fills the page between the words (then at the top) and the button. */
  art?: (w: number, h: number) => ReactNode;
  /** The same key keeps the same picture going while the words change. */
  artKey?: string;
  /** The sheet's content. Without it, the words stand alone. */
  children?: ReactNode;
  footer?: ReactNode;
  /** 0 to 1 for each part. */
  bars?: number[];
  /** The part that fills by itself, like a status, and how long it takes. */
  playing?: { i: number; ms: number };
  onBars?: () => void;
  barsLabel?: string;
  onBack?: () => void;
  onClose?: () => void;
  /** Saving: taps wait. */
  locked?: boolean;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width, height } = useScreen();
  const [boxH, setBoxH] = useState(height);
  const [bodyH, setBodyH] = useState(0);
  const [footH, setFootH] = useState(0);
  const [titleH, setTitleH] = useState(90);

  const sheet = !!children;
  const top = insets.top + 58;
  // The words always fit above the sheet: a tall one scrolls inside instead.
  const most = Math.max(200, boxH - top - titleH - 26);
  const sheetH = sheet ? Math.min(bodyH + footH, most) : 0;
  const big = (sheet || art ? 40 : 46) * (width < 375 ? 0.84 : 1);

  const y = useSharedValue(height);
  const to = sheet ? boxH - sheetH : boxH + 40;
  const measured = !sheet || bodyH > 0;
  useEffect(() => {
    if (measured) y.set(withTiming(to, { duration: reduce ? 0 : DUR.morph, easing: EASE_MORPH }));
  }, [to, measured, reduce, y]);
  const words = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, veil.get()) * 1.4), transform: [{ translateY: Math.max(0, veil.get()) * -10 }] }));
  const inside = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, veil.get()) * 1.4) }));
  // Where the last line of the words ends: on the sheet's edge, or centred when they're alone.
  const line = sheet ? boxH - sheetH - 26 : art ? top + titleH + 6 : top + (boxH - top - footH + titleH) / 2;
  const at = useSharedValue(line);
  useEffect(() => {
    at.set(withTiming(line, { duration: reduce || !sheet ? 0 : DUR.morph, easing: EASE_MORPH }));
  }, [line, sheet, reduce, at]);
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: at.get() - boxH }] }));
  const ride = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const enter = (delay: number) => (reduce ? undefined : FadeInDown.duration(DUR.slow).delay(delay).easing(EASE_IN));
  const icon = ({ pressed }: { pressed: boolean }) => ({ width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const, opacity: pressed ? 0.5 : 1 });

  return (
    <View style={{ flex: 1, overflow: CUT, backgroundColor: c.background }}>
      <StatusBar style="auto" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, overflow: CUT }} onLayout={(e) => setBoxH(e.nativeEvent.layout.height)} pointerEvents={locked ? 'none' : 'auto'}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', bottom: 0, left: 24, right: 24 }, place]}>
            <Animated.View style={words} onLayout={(e) => setTitleH(e.nativeEvent.layout.height)}>
            {over ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }} accessible accessibilityLabel={`Your goal: ${over}`}>
                <Icon name="flag" size={13} color={c.tint} />
                <RNText maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ flexShrink: 1, color: c.tint, fontSize: 14.5, fontWeight: '600', letterSpacing: -0.2 }}>{over}</RNText>
              </View>
            ) : null}
            <Title key={k} text={title} size={big} />
            {sub ? (
              <Animated.Text key={`s${k}`} entering={enter(140)} maxFontSizeMultiplier={1.3} style={{ marginTop: 10, color: c.secondaryLabel, fontSize: 16.5, lineHeight: 23, letterSpacing: -0.25 }}>
                {sub}
              </Animated.Text>
            ) : null}
            </Animated.View>
          </Animated.View>

          <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: boxH + 80 }, ride]}>
            <View style={{ flex: 1, backgroundColor: c.surface, borderTopLeftRadius: 34, borderTopRightRadius: 34, borderCurve: 'continuous', boxShadow: '0 -10px 44px rgba(17, 17, 20, 0.10)' }}>
              {sheet ? (
                <ScrollView key={k} style={{ flexGrow: 0, maxHeight: Math.max(60, most - footH) }} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>
                  <Animated.View onLayout={(e) => setBodyH(e.nativeEvent.layout.height)} style={[{ paddingHorizontal: 22, paddingTop: 24, paddingBottom: 10, gap: 14 }, inside]}>
                    {children}
                  </Animated.View>
                </ScrollView>
              ) : null}
            </View>
          </Animated.View>

          {art && footH > 0 ? (
            <Animated.View key={`a${artKey ?? k}`} style={[{ position: 'absolute', left: 0, right: 0, top: top + titleH + 6, bottom: footH }, inside]}>
              {art(width, Math.max(220, boxH - top - titleH - 6 - footH))}
            </Animated.View>
          ) : null}

          <View onLayout={(e) => setFootH(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 22, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12) + 8, gap: 8, backgroundColor: sheet ? c.surface : undefined }}>
            {footer}
          </View>
        </View>
      </KeyboardAvoidingView>

      <View style={{ position: 'absolute', zIndex: 6, top: insets.top + 4, left: 14, right: 14, height: 44, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {onBack ? (
          <Pressable onPress={onBack} disabled={locked} accessibilityRole="button" accessibilityLabel="Back" style={icon}>
            <Icon name="back" size={21} color={c.label} weight="semibold" />
          </Pressable>
        ) : (
          <View style={{ width: 12 }} />
        )}
        {bars ? (
          <Pressable onPress={onBars} disabled={!onBars || locked} accessibilityRole={onBars ? 'button' : 'progressbar'} accessibilityLabel={barsLabel} style={({ pressed }) => ({ flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1 })}>
            {bars.map((f, i) => (
              <Bar key={`${bars.length}-${i}`} fill={f} ms={playing?.i === i ? playing.ms : undefined} />
            ))}
          </Pressable>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        {onClose ? (
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Finish setup later" style={icon}>
            <Icon name="close" size={17} color={c.label} weight="semibold" />
          </Pressable>
        ) : (
          <View style={{ width: 12 }} />
        )}
      </View>
    </View>
  );
}

function Bar({ fill, ms }: { fill: number; ms?: number }) {
  const reduce = useReducedMotion();
  const c = useColors();
  const dark = useIsDark();
  const w = useSharedValue(fill);
  useEffect(() => {
    if (ms && !reduce) {
      w.set(0);
      w.set(withTiming(1, { duration: ms, easing: Easing.linear }));
      return;
    }
    w.set(withTiming(fill, { duration: reduce ? 0 : DUR.morph, easing: EASE_MORPH }));
  }, [fill, ms, reduce, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  return (
    <View style={{ flex: 1, height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: dark ? '#36363C' : '#DDDBE3' }}>
      <Animated.View style={[{ height: '100%', borderRadius: 2, backgroundColor: c.tint }, style]} />
    </View>
  );
}

/* ─────────────────────────── On the sheet ─────────────────────────── */

/** One answer: a row with an icon, or a chip. */
export function Answer({ ch, chip, multi, on, onPress }: { ch: Choice; chip: boolean; multi: boolean; on: boolean; onPress: () => void }) {
  const c = useColors();
  const t = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    t.set(withTiming(on ? 1 : 0, { duration: DUR.fast, easing: EASE_IN }));
  }, [on, t]);
  const fill = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(t.get(), [0, 1], [c.fill, c.tint]) }));
  const ink = on ? '#FFFFFF' : c.label;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: on } : { selected: on }}
      accessibilityLabel={ch.label}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, borderCurve: 'continuous' }, chip ? { minHeight: 44, paddingHorizontal: 16, borderRadius: 22 } : { minHeight: 56, paddingVertical: 9, paddingHorizontal: 18, borderRadius: 28 }, fill]}>
        {!chip && ch.icon ? <Icon name={ch.icon} size={19} color={on ? '#FFFFFF' : c.tint} /> : null}
        <View style={chip ? undefined : { flex: 1, gap: 1 }}>
          <RNText maxFontSizeMultiplier={1.3} style={{ color: ink, fontSize: chip ? 15.5 : 16.5, fontWeight: '500', letterSpacing: -0.3 }}>{ch.label}</RNText>
          {!chip && ch.detail ? <RNText maxFontSizeMultiplier={1.3} style={{ color: on ? 'rgba(255,255,255,0.88)' : c.secondaryLabel, fontSize: 13.5, letterSpacing: -0.1 }}>{ch.detail}</RNText> : null}
        </View>
        {!chip && on ? (
          <Animated.View entering={ZoomIn.duration(DUR.fast)}>
            <Icon name="check" size={16} color="#FFFFFF" weight="bold" />
          </Animated.View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

/** Arrives one after another. */
export function Rise({ i, children }: { i: number; children: ReactNode }) {
  const reduce = useReducedMotion();
  return <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(40 + stagger(i)).easing(EASE_IN)}>{children}</Animated.View>;
}

/** The quiet button under a coral one, on the open scene. */
export function WhiteButton({ title, onPress }: { title: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ height: 56, borderRadius: 28, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <RNText maxFontSizeMultiplier={1.3} style={{ color: c.label, fontSize: 16.5, fontWeight: '600', letterSpacing: -0.3 }}>{title}</RNText>
    </Pressable>
  );
}

/** A small text button. */
export function Quiet({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => ({ height: 44, justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <RNText maxFontSizeMultiplier={1.3} style={{ color: c.secondaryLabel, fontSize: 15.5, fontWeight: '600', letterSpacing: -0.3 }}>{title}</RNText>
    </Pressable>
  );
}

/** A tapped answer shows as chosen for a moment, then moves on. Mounted while one is waiting. */
export function MoveOn({ go }: { go: () => void }) {
  const latest = useRef(go);
  useEffect(() => {
    latest.current = go;
  });
  useEffect(() => {
    const t = setTimeout(() => latest.current(), DUR.base);
    return () => clearTimeout(t);
  }, []);
  return null;
}
