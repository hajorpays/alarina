import * as Haptics from 'expo-haptics';
import { useEffect, useRef, type ReactNode } from 'react';
import { Image } from 'expo-image';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type ScrollViewProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { MIN_TOUCH, radius, space, type as typeRamp, type ColorName, type TextVariant } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';
import { Glow } from './glow';
import { MODELS } from './models';
import { toast } from './toast-store';
import { Skeleton, type SkeletonKind } from './skeleton';
import { RefreshScroll } from './refresh-scroll';
import { DUR, EASE_IN } from './motion';

/* ───────────────────────── Haptics ───────────────────────── */

export const haptic = {
  tap: () => void Haptics.selectionAsync().catch(() => undefined),
  success: () =>
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined),
  warning: () =>
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined),
  impact: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined),
};

/* ───────────────────────── Text ───────────────────────── */

export function Text({
  variant = 'body',
  color = 'label',
  weight,
  align,
  style,
  ...rest
}: TextProps & {
  variant?: TextVariant;
  color?: ColorName;
  weight?: TextStyle['fontWeight'];
  align?: TextStyle['textAlign'];
}) {
  const c = useColors();
  return (
    <RNText
      maxFontSizeMultiplier={2}
      {...rest}
      style={[
        typeRamp[variant],
        { color: c[color] },
        weight ? { fontWeight: weight } : null,
        align ? { textAlign: align } : null,
        style,
      ]}
    />
  );
}

/* ───────────────────────── Screen ───────────────────────── */

/**
 * A scrolling screen on the grouped background. `contentInsetAdjustmentBehavior` lets the
 * native large-title header collapse as the content scrolls, as in iOS Settings.
 */
export function Screen({
  children,
  onRefresh,
  refreshing = false,
  contentStyle,
  ...rest
}: Omit<ScrollViewProps, 'onScroll' | 'refreshControl'> & {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  return (
    <RefreshScroll
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={[{ paddingTop: space.sm, paddingBottom: space.huge * 2 }, contentStyle]}
      onRefresh={onRefresh}
      refreshing={refreshing}
      {...rest}
    >
      {children}
    </RefreshScroll>
  );
}

/* ───────────────────────── Inset grouped list ───────────────────────── */

export function Section({
  header,
  footer,
  children,
  style,
}: {
  header?: string;
  footer?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const rows = (Array.isArray(children) ? children : [children]).flat().filter(Boolean);
  return (
    <View style={[{ marginHorizontal: space.lg, marginBottom: space.xxl }, style]}>
      {header ? (
        <Text
          variant="headline"
          weight="700"
          style={{ marginLeft: space.xs, marginBottom: space.sm }}
          accessibilityRole="header"
        >
          {header}
        </Text>
      ) : null}
      <View style={[cardShadow(c.shadow), { backgroundColor: c.surface, borderRadius: radius.card, borderCurve: 'continuous' }]}>
        <View style={{ borderRadius: radius.card, overflow: 'hidden' }}>
        {rows.map((row, i) => (
          <View key={i}>
            {row}
            {i < rows.length - 1 ? <Separator /> : null}
          </View>
        ))}
        </View>
      </View>
      {footer ? (
        typeof footer === 'string' ? (
          <Text variant="footnote" color="secondaryLabel" style={{ marginHorizontal: space.sm, marginTop: space.sm }}>
            {footer}
          </Text>
        ) : (
          footer
        )
      ) : null}
    </View>
  );
}

/** A soft, warm lift for cards (iOS shadow; Android elevation). */
export function cardShadow(color: string): ViewStyle {
  return Platform.select<ViewStyle>({
    ios: { shadowColor: color, shadowOpacity: 1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
    default: { elevation: 3, shadowColor: color },
  })!;
}

function Separator() {
  const c = useColors();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: c.separator,
        marginLeft: space.lg,
      }}
    />
  );
}

/** A row's leading icon: the glyph alone, no tile behind it. */
export function IconTile({ name, color, size = 30 }: { name: IconName; color: string; size?: number }) {
  return (
    <View style={{ width: size, alignItems: 'center' }}>
      <Icon name={name} size={Math.round(size * 0.7)} color={color} />
    </View>
  );
}

export function Row({
  title,
  subtitle,
  value,
  icon,
  iconColor,
  leading,
  trailing,
  onPress,
  chevron,
  destructive,
  tint,
  disabled,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  value?: string;
  icon?: IconName;
  iconColor?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  tint?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const titleColor: ColorName = destructive ? 'red' : tint ? 'tint' : disabled ? 'tertiaryLabel' : 'label';
  const body = (pressed: boolean) => (
    <View
      style={{
        minHeight: subtitle ? 60 : MIN_TOUCH + 4,
        paddingHorizontal: space.lg,
        paddingVertical: space.sm + 2,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        backgroundColor: pressed ? c.surfacePressed : c.surface,
      }}
    >
      {leading ?? (icon ? <IconTile name={icon} color={iconColor ?? c.label} /> : null)}
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="body" color={titleColor} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="subheadline" color="secondaryLabel" numberOfLines={3}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="body" color="secondaryLabel" numberOfLines={1} style={{ maxWidth: '45%' }}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {chevron ? <Icon name="chevron" size={13} color={c.tertiaryLabel} weight="bold" /> : null}
    </View>
  );
  if (!onPress) return body(false);
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(', ')}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

/** A row that toggles a checkmark — HIG's single-choice list. */
export function ChoiceRow({ title, selected, onSelect }: { title: string; selected: boolean; onSelect: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onSelect();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
    >
      {({ pressed }) => (
        <View
          style={{
            minHeight: MIN_TOUCH + 4,
            paddingHorizontal: space.lg,
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: pressed ? c.surfacePressed : c.surface,
          }}
        >
          <Text style={{ flex: 1 }}>{title}</Text>
          {selected ? <Icon name="check" size={17} color={c.tint} weight="bold" /> : null}
        </View>
      )}
    </Pressable>
  );
}

/* ───────────────────────── Fields ───────────────────────── */

export function Field({ label, style, multiline, ...rest }: TextInputProps & { label?: string }) {
  const c = useColors();
  return (
    <View
      style={{
        paddingHorizontal: space.lg,
        paddingVertical: multiline ? space.md : 0,
        minHeight: MIN_TOUCH + 4,
        flexDirection: label && !multiline ? 'row' : 'column',
        alignItems: label && !multiline ? 'center' : 'stretch',
        gap: label ? space.md : 0,
        backgroundColor: c.surface,
      }}
    >
      {label ? (
        <Text style={!multiline ? { width: 96 } : { marginBottom: space.xs }} variant={multiline ? 'footnote' : 'body'} color={multiline ? 'secondaryLabel' : 'label'}>
          {label}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={c.placeholder}
        selectionColor={c.tint}
        cursorColor={c.tint}
        multiline={multiline}
        maxFontSizeMultiplier={2}
        style={[
          typeRamp.body,
          {
            flex: multiline ? undefined : 1,
            color: c.label,
            minHeight: multiline ? 88 : MIN_TOUCH,
            paddingVertical: Platform.OS === 'android' ? space.sm : multiline ? 0 : space.md,
            textAlignVertical: multiline ? 'top' : 'center',
          },
          style,
        ]}
        {...rest}
      />
    </View>
  );
}

/* ───────────────────────── Buttons ───────────────────────── */

type ButtonKind = 'filled' | 'tinted' | 'gray' | 'plain' | 'destructive';

/**
 * iOS 26-style capsule buttons. `filled` is the one prominent action per screen; `tinted` and
 * `gray` are secondary; `plain` is a text button.
 */
export function Button({
  title,
  onPress,
  kind = 'filled',
  icon,
  busy,
  disabled,
  size = 'large',
  style,
  onDark,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  busy?: boolean;
  disabled?: boolean;
  size?: 'large' | 'medium' | 'small';
  style?: StyleProp<ViewStyle>;
  /** On an indigo hero surface. */
  onDark?: boolean;
}) {
  const c = useColors();
  const inactive = disabled || busy;
  const bg: Record<ButtonKind, string> = {
    filled: c.tint,
    tinted: c.tintedFill,
    gray: c.fill,
    plain: 'transparent',
    destructive: c.fill,
  };
  const fg: Record<ButtonKind, string> = {
    filled: c.onTint,
    tinted: c.tint,
    gray: c.label,
    plain: c.tint,
    destructive: c.red,
  };
  const height = size === 'large' ? 56 : size === 'medium' ? 46 : 34;
  void onDark; // kept for older call sites; every surface is light now
  return (
    <Pressable
      onPress={() => {
        if (kind === 'filled') haptic.impact();
        onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      hitSlop={size === 'small' ? 6 : 0}
      style={({ pressed }) => [
        {
          height,
          minWidth: MIN_TOUCH,
          paddingHorizontal: size === 'small' ? space.md + 2 : space.xl,
          borderRadius: radius.capsule,
          backgroundColor: bg[kind],
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: space.sm - 2,
          opacity: disabled && !busy ? 0.45 : pressed ? 0.72 : 1,
          overflow: 'hidden',
          transform: [{ scale: pressed && kind !== 'plain' ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      {kind === 'plain' ? null : <BusyFill busy={!!busy} color={kind === 'filled' ? 'rgba(255,255,255,0.26)' : `${c.tint}33`} />}
      {busy && kind === 'plain' ? (
        <ActivityIndicator color={fg[kind]} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={size === 'small' ? 14 : 17} color={fg[kind]} /> : null}
          <Text
            variant={size === 'small' ? 'subheadline' : 'headline'}
            weight={size === 'large' ? '700' : '600'}
            style={{ color: fg[kind] }}
            numberOfLines={1}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * Button → progress (docs/motion.md): while busy, a fill sweeps across the button itself, easing
 * towards 90% so it never looks finished early; when the work ends it completes and fades.
 */
function BusyFill({ busy, color }: { busy: boolean; color: string }) {
  const reduce = useReducedMotion();
  const w = useSharedValue(0);
  const o = useSharedValue(0);
  const was = useRef(false);
  useEffect(() => {
    if (busy) {
      w.set(0);
      o.set(1);
      w.set(withTiming(0.9, { duration: reduce ? 0 : 2600, easing: Easing.out(Easing.quad) }));
    } else if (was.current) {
      w.set(withTiming(1, { duration: reduce ? 0 : DUR.fast, easing: EASE_IN }));
      o.set(withSequence(withTiming(1, { duration: DUR.fast }), withTiming(0, { duration: DUR.fast })));
    }
    was.current = busy;
  }, [busy, reduce, w, o]);
  const a = useAnimatedStyle(() => ({ width: `${w.get() * 100}%`, opacity: o.get() }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: color }, a]} />;
}

/* ───────────────────────── Status ───────────────────────── */

export function Pill({ label, tone = 'gray' }: { label: string; tone?: 'gray' | 'green' | 'orange' | 'tint' | 'red' }) {
  const c = useColors();
  const color = tone === 'gray' ? c.secondaryLabel : c[tone];
  return (
    <View
      style={{
        paddingHorizontal: space.sm + 4,
        paddingVertical: 4,
        borderRadius: radius.capsule,
        backgroundColor: tone === 'gray' ? c.fill : `${tone === 'tint' ? c.tint : c[tone]}22`,
      }}
    >
      <Text variant="caption1" weight="700" style={{ color }}>
        {label}
      </Text>
    </View>
  );
}

/**
 * Empty state: three fanned photo cards (model photos, never members) on a warm glow, with a glossy
 * coral icon in front and two little badges, all drifting gently; then a title, one line, and an
 * optional action. `art="icon"` drops the photos where people would feel out of place.
 */
export function EmptyState({
  icon,
  title,
  message,
  action,
  art = 'people',
}: {
  icon: IconName;
  title: string;
  message: string;
  action?: ReactNode;
  art?: 'people' | 'icon';
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduce) t.set(withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1, false));
  }, [reduce, t]);
  const bob = useAnimatedStyle(() => ({ transform: [{ translateY: Math.sin(t.get() * Math.PI * 2) * 4 }] }));
  // A different set of faces per screen, steady across renders.
  const seed = [...title].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const faces = [0, 1, 2].map((k) => MODELS[(seed + k * 4) % MODELS.length]!);
  const people = art === 'people';
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(420)} style={{ alignItems: 'center', paddingHorizontal: space.xl, paddingVertical: space.xl, gap: space.sm }}>
      <View style={{ width: 260, height: people ? 210 : 170, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg }}>
        <Glow size={300} style={{ position: 'absolute' }} />
        {people ? (
          <>
            <Card source={faces[0]} rotate={-11} x={-62} y={14} t={t} phase={0.5} ring={c.background} />
            <Card source={faces[2]} rotate={11} x={62} y={14} t={t} phase={0.25} ring={c.background} />
            <Card source={faces[1]} rotate={0} x={0} y={-6} t={t} phase={0} ring={c.background} big />
            <Badge icon="check" color="#30C46C" ring={c.background} style={{ left: 26, top: 40 }} t={t} phase={0.1} />
            <Badge icon="heart" color="#F2454B" ring={c.background} style={{ right: 24, top: 26 }} t={t} phase={0.6} />
          </>
        ) : (
          <>
            <View style={{ position: 'absolute', width: 86, height: 110, borderRadius: 24, borderCurve: 'continuous', backgroundColor: c.surface, transform: [{ rotate: '-12deg' }, { translateX: -44 }], opacity: 0.9 }} />
            <View style={{ position: 'absolute', width: 86, height: 110, borderRadius: 24, borderCurve: 'continuous', backgroundColor: c.surface, transform: [{ rotate: '12deg' }, { translateX: 44 }], opacity: 0.9 }} />
          </>
        )}
        <Animated.View style={[{ position: 'absolute', bottom: people ? 0 : 30, width: 68, height: 68, borderRadius: 34, borderWidth: 4, borderColor: c.background, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', shadowColor: '#F2454B', shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 }, bob]}>
          <View style={{ position: 'absolute', inset: 0, backgroundColor: c.tint }} />
          <Icon name={icon} size={26} color="#FFFFFF" />
        </Animated.View>
      </View>
      <Text weight="800" align="center" style={{ fontSize: 26, lineHeight: 31, letterSpacing: -0.5, color: c.label }}>
        {title}
      </Text>
      <Text variant="body" color="secondaryLabel" align="center" style={{ maxWidth: 300 }}>
        {message}
      </Text>
      {action ? <View style={{ marginTop: space.md }}>{action}</View> : null}
    </Animated.View>
  );
}

/** One fanned photo card in the empty-state art. */
function Card({ source, rotate, x, y, t, phase, ring, big }: { source: number; rotate: number; x: number; y: number; t: SharedValue<number>; phase: number; ring: string; big?: boolean }) {
  const w = big ? 104 : 88;
  const h = big ? 136 : 116;
  const bob = useAnimatedStyle(() => ({ transform: [{ translateX: x }, { translateY: y + Math.sin((t.get() + phase) * Math.PI * 2) * 3 }, { rotate: `${rotate}deg` }] }));
  return (
    <Animated.View style={[{ position: 'absolute', width: w, height: h, borderRadius: 26, borderCurve: 'continuous', borderWidth: 3, borderColor: ring, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 5 }, bob]}>
      <Image source={source} contentFit="cover" style={{ width: '100%', height: '100%' }} accessible={false} />
    </Animated.View>
  );
}

function Badge({ icon, color, ring, style, t, phase }: { icon: IconName; color: string; ring: string; style: StyleProp<ViewStyle>; t: SharedValue<number>; phase: number }) {
  const bob = useAnimatedStyle(() => ({ transform: [{ translateY: Math.sin((t.get() + phase) * Math.PI * 2) * 5 }] }));
  return (
    <Animated.View style={[{ position: 'absolute', zIndex: 3, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: color, borderWidth: 3, borderColor: ring, shadowColor: color, shadowOpacity: 0.45, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 }, style, bob]}>
      <Icon name={icon} size={12} color="#FFFFFF" />
    </Animated.View>
  );
}

/**
 * A message for the person. By default it pops up as a toast at the top of the screen, so it's seen
 * wherever they are on the page. `inline` keeps it in place (a screen that failed to load).
 */
export function Banner({ message, tone = 'red', inline }: { message: string; tone?: 'red' | 'green'; inline?: boolean }) {
  const c = useColors();
  useEffect(() => {
    if (!inline) (tone === 'red' ? toast.error : toast.success)(message);
  }, [message, tone, inline]);
  if (!inline) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={{
        marginHorizontal: space.lg,
        marginBottom: space.lg,
        padding: space.md + 2,
        borderRadius: radius.md + 2,
        backgroundColor: `${c[tone]}1F`,
        flexDirection: 'row',
        gap: space.sm,
        alignItems: 'flex-start',
      }}
    >
      <Icon name={tone === 'red' ? 'xmark' : 'checkCircle'} size={17} color={c[tone]} />
      <Text variant="subheadline" style={{ flex: 1 }}>
        {message}
      </Text>
    </View>
  );
}

/** A skeleton of the screen while it loads (see ui/skeleton). */
/**
 * A whole screen that couldn't load: what went wrong, in plain words, and a way to try again.
 * Used everywhere a screen has nothing to show because a request failed (never a blank screen).
 */
export function ErrorState({ title, message, onRetry, actionLabel }: { title?: string; message: string; onRetry?: () => void | Promise<void>; actionLabel?: string }) {
  const c = useColors();
  const offline = /connection|reach|network|offline/i.test(message);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.md, backgroundColor: c.background }}>
      <Icon name={offline ? 'offline' : 'warning'} size={40} color={c.secondaryLabel} duo />
      <Text variant="title3" weight="800" align="center">
        {title ?? (offline ? 'You’re offline' : 'This didn’t load')}
      </Text>
      <Text variant="subheadline" color="secondaryLabel" align="center" style={{ maxWidth: 300 }}>
        {message}
      </Text>
      {onRetry ? (
        <View style={{ marginTop: space.md, width: '100%', maxWidth: 280 }}>
          <Button
            title={actionLabel ?? 'Try Again'}
            icon={actionLabel ? undefined : 'undo'}
            onPress={() => {
              haptic.tap();
              void onRetry();
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function Loading({ kind }: { kind?: SkeletonKind }) {
  return <Skeleton kind={kind} />;
}

const AVATAR_TONES = ['peach', 'lilac', 'mint', 'blush', 'sky', 'butter'] as const;

/** Initials in a tinted circle — the app never shows a photo before mutual approval. */
export function Avatar({ name, size = 40 }: { name: string | null | undefined; size?: number }) {
  const c = useColors();
  const initial = (name ?? '').trim().charAt(0).toUpperCase() || '·';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c[AVATAR_TONES[initial.charCodeAt(0) % AVATAR_TONES.length]!],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: size * 0.42, lineHeight: size * 0.52, color: c.label }} weight="700">
        {initial}
      </Text>
    </View>
  );
}
