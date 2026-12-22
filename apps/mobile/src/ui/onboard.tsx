import { Image } from 'expo-image';
import { ID_CHECK } from '@/lib/config';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { DUR, EASE_IN, exitMs } from './motion';
import { useScreen } from '@/lib/screen';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { OptionsSheet } from './forms';
import { Icon, type IconName } from './icon';
import { Banner, haptic, Text } from './primitives';
import { PHOTOS, type PhotoName } from './vibe';
import { Toggle } from './toggle';

/**
 * The "one big question per screen" onboarding kit (product owner's pick, 2026-11-16: the light
 * "Vibeo" Dribbble shot). White screens, a centred bold question, playful controls instead of
 * form rows, and one black pill at the bottom.
 */

/* ───────────────────────── Page frame ───────────────────────── */

export function OnboardFrame({
  index,
  total,
  title,
  intro,
  children,
  footer,
  error,
  onBack,
  onSkip,
  skipLabel = 'Skip',
}: {
  index?: number;
  total?: number;
  title: ReactNode;
  intro?: string;
  children?: ReactNode;
  footer?: ReactNode;
  error?: string;
  onBack?: () => void;
  onSkip?: () => void;
  skipLabel?: string;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const back = onBack ?? (router.canGoBack() ? () => router.back() : undefined);
  const stepped = index !== undefined && !!total;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 }}>
          {back ? <RoundIconButton icon="back" label="Back" onPress={back} /> : <View style={{ width: 44 }} />}
          <View style={{ flex: 1 }}>{stepped ? <Segments index={index} total={total} /> : null}</View>
          {onSkip ? (
            <Pressable
              onPress={onSkip}
              accessibilityRole="button"
              hitSlop={8}
              style={({ pressed }) => ({
                paddingHorizontal: 6,
                height: 36,
                justifyContent: 'center',
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text variant="body" weight="600" color="secondaryLabel">
                {skipLabel}
              </Text>
            </Pressable>
          ) : stepped ? (
            <View style={{ width: 44 }} />
          ) : null}
        </View>
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: space.xl, paddingBottom: space.huge * 2 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={reduce ? undefined : FadeInDown.duration(300)} style={{ paddingHorizontal: space.xl, marginBottom: space.xl, gap: 8 }}>
          <RNText accessibilityRole="header" maxFontSizeMultiplier={1.5} style={{ color: c.label, fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.8 }}>
            {title}
          </RNText>
          {intro ? (
            <Text variant="callout" color="secondaryLabel" style={{ lineHeight: 22 }}>
              {intro}
            </Text>
          ) : null}
        </Animated.View>
        <Animated.View entering={reduce ? undefined : FadeInDown.delay(60).duration(300)}>{children}</Animated.View>
      </ScrollView>
      {footer || error ? (
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: insets.bottom + space.md, gap: space.sm, marginTop: -space.xl }}>
          <LinearGradient colors={[`${c.background}00`, c.background, c.background]} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
          {error ? <Banner message={error} /> : null}
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** A slim progress track: done segments solid, the current one in coral. */
function Segments({ index, total }: { index: number; total: number }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessibilityLabel={`Step ${index + 1} of ${total}`} accessible>
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: 4,
            borderRadius: 2,
            backgroundColor: i <= index ? c.tint : c.fillStrong,
          }}
        />
      ))}
    </View>
  );
}

export function RoundIconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: c.glass,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: c.separator,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon name={icon} size={17} color={c.label} weight="bold" />
    </Pressable>
  );
}

/** The main action: a solid coral pill; a quiet pill until it's ready. */
export function ContinueButton({
  title = 'Continue',
  onPress,
  busy,
  disabled,
  arrow = true,
}: {
  title?: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  arrow?: boolean;
}) {
  const c = useColors();
  const inactive = busy || disabled;
  const waiting = disabled && !busy;
  return (
    <Pressable
      onPress={() => {
        haptic.impact();
        onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      style={({ pressed }) => ({
        height: 60,
        borderRadius: 30,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        backgroundColor: waiting ? c.fill : undefined,
        borderWidth: waiting ? StyleSheet.hairlineWidth : 0,
        borderColor: c.separator,
        boxShadow: waiting ? undefined : `0 12px 30px ${c.tint}55`,
        transform: [{ scale: pressed ? 0.975 : 1 }],
      })}
    >
      {waiting ? null : (
        <View style={[[StyleSheet.absoluteFill, { borderRadius: 30 }], { backgroundColor: c.tint }]} />
      )}
      <RNText style={{ color: waiting ? c.tertiaryLabel : '#FFFFFF', fontSize: 17, fontWeight: '800', letterSpacing: -0.2, fontFamily: rounded }}>
        {busy ? 'One moment…' : title}
      </RNText>
      {arrow && !busy ? (
        <Icon name="arrowRight" size={17} color={waiting ? c.tertiaryLabel : '#FFFFFF'} weight="bold" />
      ) : null}
    </Pressable>
  );
}

/* ───────────────────────── Question block ───────────────────────── */

export function Question({
  title,
  hint,
  optional,
  icon,
  children,
  style,
}: {
  title: string;
  hint?: string;
  optional?: boolean;
  icon?: IconName;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  void icon; // Questions are plain text now: no icon, no card.
  return (
    <View style={[{ marginHorizontal: space.xl, marginBottom: space.xxl, gap: space.md }, style]}>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.sm }}>
          <RNText accessibilityRole="header" style={{ flexShrink: 1, color: c.label, fontSize: 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3 }}>
            {title}
          </RNText>
          {optional ? (
            <Text variant="footnote" color="tertiaryLabel">
              Optional
            </Text>
          ) : null}
        </View>
        {hint ? (
          <Text variant="footnote" color="secondaryLabel">
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** A small lock line explaining how an answer is used. */
export function Why({ children }: { children: string }) {
  const c = useColors();
  return (
    <View style={{ marginHorizontal: space.xl, marginBottom: space.xl, flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
      <View style={{ marginTop: 2 }}>
        <Icon name="lockLine" size={13} color={c.secondaryLabel} />
      </View>
      <Text variant="footnote" color="secondaryLabel" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/* ───────────────────────── Chips ───────────────────────── */

function Chip({ label, on, onPress, plus, role }: { label: string; on: boolean; onPress: () => void; plus?: boolean; role: 'checkbox' | 'radio' }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={{ checked: on, selected: on }}
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: 42,
        paddingLeft: space.lg,
        paddingRight: plus || on ? 12 : space.lg,
        borderRadius: radius.capsule,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: on ? c.tint : c.fill,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Text variant="subheadline" weight={on ? '800' : '600'} style={{ color: on ? '#FFFFFF' : c.label }}>
        {label}
      </Text>
      {on ? (
        <Icon name="check" size={13} color="#FFFFFF" weight="bold" />
      ) : plus ? (
        <Icon name="plus" size={11} color={c.tertiaryLabel} weight="bold" />
      ) : null}
    </Pressable>
  );
}

/** Tap-to-add tags ("Concerts +"). */
export function TagCloud<T extends string>({
  options,
  values,
  onChange,
  max,
}: {
  options: Record<T, string>;
  values: T[];
  onChange: (v: T[]) => void;
  max?: number;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {(Object.keys(options) as T[]).map((k) => {
        const on = values.includes(k);
        return (
          <Chip
            key={k}
            label={options[k]}
            on={on}
            plus
            role="checkbox"
            onPress={() => {
              if (on) return onChange(values.filter((v) => v !== k));
              if (max && values.length >= max) return haptic.warning();
              haptic.tap();
              onChange([...values, k]);
            }}
          />
        );
      })}
    </View>
  );
}

/** Single choice as pills. With `allowNone`, tapping the chosen pill clears it. */
export function PillChoice<T extends string>({
  options,
  value,
  onChange,
  allowNone,
}: {
  options: Record<T, string>;
  value: T | null | undefined;
  onChange: (v: T | null) => void;
  allowNone?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityRole="radiogroup">
      {(Object.keys(options) as T[]).map((k) => (
        <Chip
          key={k}
          label={options[k]}
          on={value === k}
          role="radio"
          onPress={() => {
            haptic.tap();
            onChange(allowNone && value === k ? null : k);
          }}
        />
      ))}
    </View>
  );
}

/** Big tiles side by side, for short single choices (I am / introduce me to). */
export function ChoiceTiles<T extends string>({
  options,
  value,
  onChange,
  icons,
}: {
  options: Record<T, string>;
  value: T | null | undefined;
  onChange: (v: T) => void;
  /** Kept for callers; tiles are text only now. */
  icons?: Partial<Record<T, IconName>>;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityRole="radiogroup">
      {(Object.keys(options) as T[]).map((k) => {
        const on = value === k;
        return (
          <Pressable
            key={k}
            onPress={() => {
              haptic.tap();
              onChange(k);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={options[k]}
            style={({ pressed }) => ({
              flexGrow: 1,
              flexBasis: '40%',
              height: 56,
              paddingHorizontal: space.lg,
              borderRadius: 16,
              borderCurve: 'continuous',
              borderWidth: 1.5,
              borderColor: on ? c.tint : 'transparent',
              backgroundColor: on ? c.tintedFill : c.fill,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: space.sm,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Text variant="body" weight="600" numberOfLines={1} style={{ flexShrink: 1, color: on ? c.tint : c.label }}>
              {options[k]}
            </Text>
            {on ? <Icon name="checkCircle" size={18} color={c.tint} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/* ───────────────────────── Fields ───────────────────────── */

/** A soft grey field that opens the searchable option sheet. */
export function SelectField<T extends string>({
  label,
  options,
  value,
  onChange,
  multiple,
  values,
  onChangeMany,
  searchable,
  noneLabel,
  placeholder = 'Choose',
}: {
  label: string;
  options: Record<T, string>;
  value?: T | null;
  onChange?: (v: T | null) => void;
  multiple?: boolean;
  values?: T[];
  onChangeMany?: (v: T[]) => void;
  searchable?: boolean;
  noneLabel?: string;
  placeholder?: string;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const shown = multiple
    ? values?.length
      ? values.length <= 2
        ? values.map((v) => options[v]).join(', ')
        : `${values.length} chosen`
      : (noneLabel ?? placeholder)
    : value
      ? options[value]
      : (noneLabel ?? placeholder);
  const empty = multiple ? !values?.length && !noneLabel : !value && !noneLabel;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
        style={({ pressed }) => ({
          minHeight: 58,
          paddingHorizontal: space.lg,
          borderRadius: 16,
          borderCurve: 'continuous',
          backgroundColor: pressed ? c.fillStrong : c.fill,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
        })}
      >
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="caption1" color="secondaryLabel" weight="500">
            {label}
          </Text>
          <Text variant="body" weight="600" color={empty ? 'placeholder' : 'label'} numberOfLines={1}>
            {shown}
          </Text>
        </View>
        <Icon name="chevronDown" size={13} color={c.tertiaryLabel} weight="semibold" />
      </Pressable>
      <OptionsSheet
        visible={open}
        title={label}
        options={options}
        multiple={multiple}
        selected={multiple ? (values ?? []) : value ? [value] : []}
        searchable={searchable}
        noneLabel={noneLabel}
        onClose={() => setOpen(false)}
        onPick={(picked) => {
          if (multiple) onChangeMany?.(picked);
          else {
            onChange?.(picked[0] ?? null);
            setOpen(false);
          }
        }}
      />
    </>
  );
}

/** A soft grey card with a switch. */
export function SwitchCard({ label, subtitle, value, onChange }: { label: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ minHeight: 62, padding: space.lg, borderRadius: 20, borderCurve: 'continuous', backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: value ? `${c.tint}66` : c.separator, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      {/* The words toggle it too (the switch stays the one control screen readers announce). */}
      <Pressable
        style={{ flex: 1, gap: 2 }}
        accessible={false}
        onPress={() => {
          haptic.tap();
          onChange(!value);
        }}
      >
        <Text weight="600" style={{ fontFamily: rounded }}>{label}</Text>
        {subtitle ? (
          <Text variant="footnote" color="secondaryLabel">
            {subtitle}
          </Text>
        ) : null}
      </Pressable>
      <Toggle
        value={value}
        onValueChange={(v) => {
          haptic.tap();
          onChange(v);
        }}
        // The phone draws its own grey "off" track; the browser needs one given.
        trackColor={{ true: c.tint, false: Platform.OS === 'web' ? c.tertiaryLabel : undefined }}
        thumbColor={Platform.OS === 'web' ? '#FFFFFF' : undefined}
        accessibilityLabel={label}
      />
    </View>
  );
}

/* ───────────────────────── Big numbers and sliders ───────────────────────── */

export function BigNumber({ value, caption, size = 64 }: { value: string; caption?: string; size?: number }) {
  return (
    <View style={{ alignItems: 'center' }} accessible accessibilityLabel={`${value} ${caption ?? ''}`}>
      <Text
        style={{ fontSize: size, lineHeight: size * 1.08, letterSpacing: -size * 0.05, fontVariant: ['tabular-nums'] }}
        weight="800"
      >
        {value}
      </Text>
      {caption ? (
        <Text variant="subheadline" color="secondaryLabel" weight="600">
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

const THUMB = 30;

/**
 * A two-thumb range slider (thick black track, white thumbs). Built on PanResponder so it needs
 * no extra native setup; each whole-number change gives a light tick.
 */
export function RangeSlider({
  min,
  max,
  low,
  high,
  onChange,
  label,
}: {
  min: number;
  max: number;
  low: number;
  high: number;
  onChange: (low: number, high: number) => void;
  label: string;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [width, setWidth] = useState(0);
  // Velocity tilt (docs/motion.md): while dragging, a floating number leans with your speed.
  const [dragging, setDragging] = useState<'low' | 'high' | null>(null);
  const tilt = useSharedValue(0);
  const lift = useSharedValue(0);
  const bubble = useAnimatedStyle(() => ({ opacity: lift.get(), transform: [{ translateY: (1 - lift.get()) * 6 }, { rotate: `${tilt.get()}deg` }] }));
  const motion = useRef({ tilt, lift, reduce, setDragging });
  useLayoutEffect(() => {
    motion.current.reduce = reduce;
  }, [reduce]);
  // Touch state lives outside React's render data: a plain object the handlers read and write.
  const dragRef = useRef({ low, high, width, onChange, active: 'low' as 'low' | 'high', startX: 0 });
  useLayoutEffect(() => {
    Object.assign(dragRef.current, { low, high, width, onChange });
  });

  const span = max - min;
  // A value outside the range (an old answer, a preset beyond `max`) still sits on the track.
  const toX = (v: number) => ((Math.min(Math.max(v, min), max) - min) / span) * Math.max(width - THUMB, 1);

  // eslint-disable-next-line react-hooks/refs -- the handlers read the ref only during a drag, never while rendering
  const [responder] = useState(() => {
    const toValue = (x: number, w: number) =>
      Math.round(min + (Math.min(Math.max(x, 0), w - THUMB) / Math.max(w - THUMB, 1)) * span);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const drag = dragRef.current;
        const x = e.nativeEvent.locationX - THUMB / 2;
        const lx = ((drag.low - min) / span) * (drag.width - THUMB);
        const hx = ((drag.high - min) / span) * (drag.width - THUMB);
        drag.active = Math.abs(x - lx) <= Math.abs(x - hx) ? 'low' : 'high';
        if (drag.low === drag.high) drag.active = x >= hx ? 'high' : 'low';
        drag.startX = drag.active === 'low' ? lx : hx;
        const m = motion.current;
        m.setDragging(drag.active);
        m.lift.set(withTiming(1, { duration: m.reduce ? 0 : DUR.fast, easing: EASE_IN }));
      },
      onPanResponderRelease: () => {
        const m = motion.current;
        m.tilt.set(withTiming(0, { duration: DUR.base, easing: EASE_IN }));
        m.lift.set(withTiming(0, { duration: m.reduce ? 0 : exitMs(DUR.fast) }));
        setTimeout(() => m.setDragging(null), exitMs(DUR.fast));
      },
      onPanResponderMove: (_, g) => {
        const drag = dragRef.current;
        const m = motion.current;
        if (!m.reduce) m.tilt.set(withTiming(Math.max(-12, Math.min(12, g.vx * 10)), { duration: 90 }));
        const v = toValue(drag.startX + g.dx, drag.width);
        if (drag.active === 'low') {
          const next = Math.min(v, drag.high);
          if (next !== drag.low) {
            haptic.tap();
            drag.onChange(next, drag.high);
          }
        } else {
          const next = Math.max(v, drag.low);
          if (next !== drag.high) {
            haptic.tap();
            drag.onChange(drag.low, next);
          }
        }
      },
    });
  });

  const step = (which: 'low' | 'high', d: number) => {
    if (which === 'low') onChange(Math.min(Math.max(low + d, min), high), high);
    else onChange(low, Math.max(Math.min(high + d, max), low));
  };

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: THUMB + 16, justifyContent: 'center' }}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" style={{ height: 10, borderRadius: 5, marginHorizontal: THUMB / 2, backgroundColor: c.fillStrong }} />
      {width ? (
        <>
          <View
            pointerEvents="none"
            style={{ position: 'absolute', height: 10, borderRadius: 5, left: toX(low) + THUMB / 2, width: toX(high) - toX(low), backgroundColor: c.tint, boxShadow: `0 0 12px ${c.tint}66` }}
          />
          {(['low', 'high'] as const).map((which) => (
            <View
              key={which}
              pointerEvents="none"
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={`${label}, ${which === 'low' ? 'from' : 'to'}`}
              accessibilityValue={{ min, max, now: which === 'low' ? low : high }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) => step(which, e.nativeEvent.actionName === 'increment' ? 1 : -1)}
              style={[
                styles.thumb,
                { left: toX(which === 'low' ? low : high), borderColor: c.tint, backgroundColor: '#FFFFFF' },
              ]}
            />
          ))}
          {dragging ? (
            <Animated.View
              pointerEvents="none"
              style={[{ position: 'absolute', bottom: THUMB + 14, left: toX(dragging === 'low' ? low : high) + THUMB / 2 - 24, width: 48, height: 34, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, transformOrigin: 'bottom' }, bubble]}
            >
              <Text variant="headline" weight="800" style={{ color: c.onTint }}>
                {String(dragging === 'low' ? low : high)}
              </Text>
            </Animated.View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/* ───────────────────────── Photo collage ───────────────────────── */

type Tag = { label: string; icon: IconName; color: string };

/**
 * Tilted "stamp" photos with floating tags, after the Vibeo welcome screen. Stock photos of
 * models (Unsplash), never members.
 */
export function PhotoCollage({
  height = 360,
  main = 'womanSmile',
  side = 'manSmile',
  tags,
}: {
  height?: number;
  main?: PhotoName;
  side?: PhotoName;
  tags?: [Tag, Tag, Tag];
}) {
  const c = useColors();
  const { width } = useScreen();
  const t: [Tag, Tag, Tag] = tags ?? [
    { label: 'Introduced by a friend', icon: 'heart', color: c.tint },
    ID_CHECK ? { label: 'ID verified', icon: 'shield', color: c.green } : { label: 'Vouched for', icon: 'shield', color: c.green },
    { label: 'You both said yes', icon: 'checkCircle', color: c.indigo },
  ];
  const mainW = Math.min(width * 0.56, 240);
  const mainH = mainW * 1.24;
  const sideW = mainW * 0.62;
  const sideH = sideW * 1.25;
  return (
    <View style={{ height, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel="Photos of models, not members">
      <LinearGradient
        colors={[c.blush, c.blush]}
        start={{ x: 0.1, y: 0.1 }}
        end={{ x: 0.9, y: 0.95 }}
        style={{ position: 'absolute', width: width * 0.86, height: height * 0.86, borderRadius: radius.hero * 2, transform: [{ rotate: '-8deg' }] }}
      />
      <Stamp photo={side} w={sideW} h={sideH} style={{ position: 'absolute', right: width * 0.08, bottom: height * 0.06, transform: [{ rotate: '8deg' }] }} />
      <Stamp photo={main} w={mainW} h={mainH} style={{ transform: [{ rotate: '-5deg' }, { translateX: -width * 0.06 }] }} />
      <FloatTag tag={t[0]} style={{ position: 'absolute', top: height * 0.08, right: width * 0.06, transform: [{ rotate: '4deg' }] }} />
      <FloatTag tag={t[1]} style={{ position: 'absolute', top: height * 0.44, left: width * 0.04, transform: [{ rotate: '-6deg' }] }} />
      <FloatTag tag={t[2]} style={{ position: 'absolute', bottom: height * 0.02, left: width * 0.16, transform: [{ rotate: '3deg' }] }} />
    </View>
  );
}

function Stamp({ photo, w, h, style }: { photo: PhotoName; w: number; h: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.stamp, { width: w, height: h }, style]}>
      <Image source={PHOTOS[photo]} contentFit="cover" contentPosition="top" style={{ flex: 1, borderRadius: 14 }} accessible={false} />
    </View>
  );
}

function FloatTag({ tag, style }: { tag: Tag; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.tag, style]}>
      <Icon name={tag.icon} size={14} color={tag.color} />
      <Text variant="footnote" weight="700" style={{ color: '#121216' }}>
        {tag.label}
      </Text>
    </View>
  );
}

const shadow: ViewStyle = Platform.select<ViewStyle>({
  ios: { shadowColor: 'rgba(40,30,70,1)', shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 10 } },
  default: { elevation: 6 },
})!;

const styles = StyleSheet.create({
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    ...shadow,
  },
  stamp: {
    padding: 7,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    ...shadow,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 5,
    paddingRight: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    ...shadow,
  },
});
