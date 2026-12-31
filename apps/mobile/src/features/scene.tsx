import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, View } from 'react-native';
import Animated, { FadeInDown, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, ZoomIn, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, Ellipse, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { Choice } from '@/features/start-flow';
import { useScreen } from '@/lib/screen';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Fuzzy, LEDGE, poke, type MascotName } from '@/ui/mascot';
import { DUR, EASE_IN, EASE_MORPH, stagger } from '@/ui/motion';

/**
 * The scene behind the questions before sign-up (ADR 0082) and the guided setup (ADR 0039), after
 * the owner's reference video: a clean page, one big line of type, and Obi and Phebe holding the
 * edge of a sheet that rises and falls with each question. Between steps they duck behind it.
 */

/* ─────────────────────────── Going from step to step ─────────────────────────── */

/**
 * The step on screen, a beat behind the real one: the words leave and they duck (`veil` to 1), the
 * step changes, and they spring back up (`veil` to 0). With reduced motion the step simply changes.
 */
export function useDissolve<K extends string>(key: K): { shown: K; veil: SharedValue<number> } {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(key);
  const veil = useSharedValue(reduce ? 0 : 1);
  useEffect(() => {
    if (key === shown) {
      veil.set(reduce ? 0 : withSpring(0, { damping: 13, stiffness: 230, mass: 0.7 }));
      return;
    }
    veil.set(withTiming(1, { duration: reduce ? 0 : DUR.fast }));
    const t = setTimeout(() => setShown(key), reduce ? 0 : DUR.instant); // Before they're fully down, so the screen is never empty.
    return () => clearTimeout(t);
  }, [key, shown, reduce, veil]);
  return { shown, veil };
}

/* ─────────────────────────── The scene ─────────────────────────── */

/** The app's own page, with a little light where they are. Coral is for them and for the buttons. */
function Backdrop() {
  const dark = useIsDark();
  return (
    <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="light" cx="50%" cy="46%" rx="75%" ry="42%">
          <Stop offset="0" stopColor={dark ? '#2B2B31' : '#FFFFFF'} stopOpacity={1} />
          <Stop offset="1" stopColor={dark ? '#2B2B31' : '#FFFFFF'} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#light)" />
    </Svg>
  );
}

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

/** The soft shadow someone standing leaves on the floor. */
function Floor({ width }: { width: number }) {
  return (
    <Svg width={width} height={width * 0.16} style={{ position: 'absolute', bottom: -width * 0.03, alignSelf: 'center' }}>
      <Defs>
        <RadialGradient id="floor" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#111114" stopOpacity={0.22} />
          <Stop offset="1" stopColor="#111114" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill="url(#floor)" />
    </Svg>
  );
}

/** On the web a hidden overflow can still be scrolled by the browser (a focus, a tap): `clip` can't. */
const CUT = (Platform.OS === 'web' ? 'clip' : 'hidden') as 'hidden';

export function Stage({
  k,
  veil,
  title,
  sub,
  keepSub,
  who: everyone,
  children,
  footer,
  bars,
  onBars,
  barsLabel,
  onBack,
  onClose,
  locked,
}: {
  /** The step on screen: a new one brings new words in. */
  k: string;
  veil: SharedValue<number>;
  title: string;
  sub?: string;
  /** Words that matter (privacy): shown in the sheet when the scene is too short for them. */
  keepSub?: boolean;
  who: readonly MascotName[];
  /** The sheet's content. Without it, they stand in the open and wave. */
  children?: ReactNode;
  footer?: ReactNode;
  /** 0 to 1 for each part. */
  bars?: number[];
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
  const most = boxH - top - (boxH < 500 ? 88 : 150);
  const sheetH = sheet ? Math.min(bodyH + footH, most) : 0;
  const free = boxH - sheetH - top;
  // Room above the sheet: they sit in the middle, under the words. Short of it: beside them.
  const beside = sheet && free < 300;
  // Beside the words there's room for one of them; they take turns.
  const who = beside && everyone.length > 1 ? [everyone[k.length % everyone.length]!] : everyone;
  const count = who.length;
  const size = beside
    ? Math.min(190, Math.max(96, (free - 6) / 0.66))
    : sheet
      ? Math.min(count > 1 ? width * 0.6 : 290, Math.max(130, (free - titleH - 6) / 0.64))
      : Math.min(count > 1 ? width * 0.6 : 360, Math.max(150, boxH - footH - top - titleH - 20));
  const big = width < 375 ? 33 : beside ? 35 : 40;

  const y = useSharedValue(height);
  const to = sheet ? boxH - sheetH : boxH + 40;
  const measured = !sheet || bodyH > 0;
  useEffect(() => {
    if (measured) y.set(withTiming(to, { duration: reduce ? 0 : DUR.morph, easing: EASE_MORPH }));
  }, [to, measured, reduce, y]);
  const words = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, veil.get()) * 1.4), transform: [{ translateY: Math.max(0, veil.get()) * -10 }] }));
  const inside = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, veil.get()) * 1.4) }));
  const ride = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const enter = (delay: number) => (reduce ? undefined : FadeInDown.duration(DUR.slow).delay(delay).easing(EASE_IN));
  const icon = ({ pressed }: { pressed: boolean }) => ({ width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const, opacity: pressed ? 0.5 : 1 });

  return (
    <View style={{ flex: 1, overflow: CUT, backgroundColor: c.background }}>
      <StatusBar style="auto" />
      <Backdrop />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, overflow: CUT }} onLayout={(e) => setBoxH(e.nativeEvent.layout.height)} pointerEvents={locked ? 'none' : 'auto'}>
          <Animated.View style={[{ position: 'absolute', top, left: 26, right: beside ? 26 + size * 0.62 : 26 }, words]} onLayout={(e) => setTitleH(e.nativeEvent.layout.height)}>
            <Title key={k} text={title} size={big} />
            {sub && !beside ? (
              <Animated.Text key={`s${k}`} entering={enter(140)} maxFontSizeMultiplier={1.3} style={{ marginTop: 10, color: c.secondaryLabel, fontSize: 16.5, lineHeight: 23, letterSpacing: -0.25 }}>
                {sub}
              </Animated.Text>
            ) : null}
          </Animated.View>

          {!sheet ? (
            <Animated.View key={`s${k}`} pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, bottom: footH + 4, flexDirection: 'row', justifyContent: 'center' }, inside]}>
              {who.map((n, i) => (
                <View key={n} pointerEvents="box-none" style={{ marginLeft: i ? -size * 0.3 : 0 }}>
                  <Floor width={size * 0.8} />
                  <Fuzzy name={n} pose="wave" size={size} late={i * 110} />
                </View>
              ))}
            </Animated.View>
          ) : null}

          <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: boxH + 80 }, ride]}>
            <View style={{ flex: 1, backgroundColor: c.surface, borderTopLeftRadius: 34, borderTopRightRadius: 34, borderCurve: 'continuous', boxShadow: '0 -10px 44px rgba(17, 17, 20, 0.10)' }}>
              {sheet ? (
                <ScrollView key={k} style={{ flexGrow: 0, maxHeight: Math.max(60, most - footH) }} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>
                  <Animated.View onLayout={(e) => setBodyH(e.nativeEvent.layout.height)} style={[{ paddingHorizontal: 22, paddingTop: beside ? 34 : 38, paddingBottom: 10, gap: 14 }, inside]}>
                    {sub && beside && keepSub ? <RNText maxFontSizeMultiplier={1.4} style={{ color: c.secondaryLabel, fontSize: 15.5, lineHeight: 21, letterSpacing: -0.2 }}>{sub}</RNText> : null}
                    {children}
                  </Animated.View>
                </ScrollView>
              ) : null}
            </View>
            {sheet ? (
              <View pointerEvents="box-none" style={{ position: 'absolute', top: -size * LEDGE, left: beside ? undefined : 0, right: beside ? 6 : 0, flexDirection: 'row', justifyContent: 'center' }}>
                {who.map((n, i) => (
                  <View key={n} pointerEvents="box-none" style={{ marginLeft: i ? -size * 0.3 : 0 }}>
                    <Fuzzy name={n} pose="peek" size={size} hide={veil} late={i * 60} />
                  </View>
                ))}
              </View>
            ) : null}
          </Animated.View>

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
              <Bar key={i} fill={f} />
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

function Bar({ fill }: { fill: number }) {
  const reduce = useReducedMotion();
  const c = useColors();
  const dark = useIsDark();
  const w = useSharedValue(fill);
  useEffect(() => {
    w.set(withTiming(fill, { duration: reduce ? 0 : DUR.morph, easing: EASE_MORPH }));
  }, [fill, reduce, w]);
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
      onPress={() => {
        poke();
        onPress();
      }}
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
