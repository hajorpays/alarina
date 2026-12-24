/**
 * The redesign's building blocks (ADR 0031): Liquid Glass on iOS 26 (blur elsewhere), full-bleed
 * photo cards with a glass name panel, round glass action buttons and a large title header.
 */
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthedImage } from '@/lib/use-authed-image';
import { radius, space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';
import { MODELS } from './models';
import { haptic, Text } from './primitives';

const LIQUID = Platform.OS === 'ios' && isLiquidGlassAvailable();

/** A glass surface: native Liquid Glass where available, a system blur everywhere else. */
/** Web only: a stacking context on the glass, with its frosted layers behind the content. */
const WEB_LAYERS =
  Platform.OS === 'web'
    ? { box: { zIndex: 0 } as ViewStyle, layer: { zIndex: -1 } as ViewStyle }
    : { box: undefined, layer: undefined };

export function Glass({
  children,
  style,
  interactive,
  tint,
  onPhoto,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  interactive?: boolean;
  tint?: string;
  /** Sits on a photo: always the dark, legible variant. */
  onPhoto?: boolean;
}) {
  const c = useColors();
  const dark = useIsDark();
  if (LIQUID) {
    return (
      <GlassView
        glassEffectStyle="regular"
        isInteractive={interactive}
        tintColor={tint}
        colorScheme={onPhoto ? 'dark' : 'auto'}
        style={[{ overflow: 'hidden' }, style]}
      >
        {children}
      </GlassView>
    );
  }
  return (
    <View
      style={[
        {
          overflow: 'hidden',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: onPhoto ? 'rgba(255,255,255,0.22)' : c.glassBorder,
        },
        WEB_LAYERS.box,
        style,
      ]}
    >
      {/*
        The frosted layers never take a tap, and on the web they sit behind the content: browsers
        paint positioned layers over unpositioned ones, and a text box isn't positioned there, so
        without this the glass covered it and it couldn't be clicked or typed into.
      */}
      <BlurView
        pointerEvents="none"
        intensity={onPhoto ? 40 : 60}
        tint={onPhoto || dark ? 'systemThinMaterialDark' : 'systemThinMaterialLight'}
        experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
        style={[StyleSheet.absoluteFill, WEB_LAYERS.layer]}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          WEB_LAYERS.layer,
          { backgroundColor: tint ?? (onPhoto ? 'rgba(20,20,24,0.28)' : c.glass) },
        ]}
      />
      {children}
    </View>
  );
}

/** Round glass button with an icon (close, back, more…). */
export function GlassButton({
  icon,
  label,
  onPress,
  size = 44,
  onPhoto,
  color,
  weight,
  iconScale = 0.42,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  onPhoto?: boolean;
  color?: string;
  /** The symbol's stroke; lighter reads crisper at larger sizes. */
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
  /** The icon's size as a share of the button's. */
  iconScale?: number;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}
    >
      <Glass interactive onPhoto={onPhoto} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={size * iconScale} color={color ?? (onPhoto ? '#FFFFFF' : c.label)} weight={weight} />
      </Glass>
    </Pressable>
  );
}

/** The big round "Not now" / "Interested" buttons under a card. */
export function ActionButton({
  kind,
  onPress,
  disabled,
}: {
  kind: 'pass' | 'like';
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = useColors();
  const like = kind === 'like';
  const size = like ? 76 : 64;
  return (
    <Pressable
      onPress={() => {
        if (like) haptic.success();
        else haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={like ? 'Interested' : 'Not now'}
      style={({ pressed }) => ({ opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.9 : 1 }] })}
    >
      {like ? (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: c.tint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="heart" size={32} color="#FFFFFF" />
        </View>
      ) : (
        <Glass interactive style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close" size={26} color={c.label} weight="bold" />
        </Glass>
      )}
    </Pressable>
  );
}

/** A member's photo through the protected route (kept in memory only, never on disk). */
export function PersonPhoto({
  userId,
  position = 0,
  own,
  version,
  style,
  local,
  path: explicitPath,
  blur,
}: {
  userId?: string;
  position?: number;
  /** Your own photo (from /participants/me/photos). */
  own?: boolean;
  version?: string | null;
  style?: StyleProp<ViewStyle>;
  /** A bundled image instead (welcome screens). */
  local?: number;
  /** Any other protected photo route, e.g. `/introductions/:id/photo`. */
  path?: string | null;
  /** Blur so strong nobody can be recognised (the Best fit shuffle). */
  blur?: number;
}) {
  const c = useColors();
  const path = local ? null : explicitPath !== undefined ? explicitPath : own ? `/participants/me/photos/${position}` : userId ? `/people/${userId}/photos/${position}` : null;
  const source = useAuthedImage(path, version);
  return (
    <View style={[{ backgroundColor: c.fillStrong, overflow: 'hidden' }, style]}>
      {local || source ? (
        <Image
          source={local ?? source!}
          cachePolicy={local ? 'memory-disk' : 'memory'}
          contentFit="cover"
          contentPosition="top"
          transition={180}
          blurRadius={blur}
          style={StyleSheet.absoluteFill}
          accessible={false}
        />
      ) : null}
    </View>
  );
}

/** A full-bleed photo card with a glass name panel at the bottom, like the reference design. */
export function PhotoHero({
  userId,
  local,
  position = 0,
  title,
  subtitle,
  badge,
  height,
  onPress,
  style,
  children,
}: {
  userId?: string;
  local?: number;
  position?: number;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  height: number;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const body = (
    <View style={{ height, borderRadius: radius.hero, borderCurve: 'continuous', overflow: 'hidden' }}>
      <PersonPhoto userId={userId} local={local} position={position} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.55)']} locations={[0.5, 1]} style={StyleSheet.absoluteFill} />
      {children}
      <Glass onPhoto style={{ position: 'absolute', left: space.md, right: space.md, bottom: space.md, borderRadius: radius.lg + 4, padding: space.lg, gap: 4 }}>
        {badge ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#30D158' }} />
            <Text variant="footnote" weight="600" style={{ color: 'rgba(255,255,255,0.9)' }} numberOfLines={1}>
              {badge}
            </Text>
          </View>
        ) : null}
        <Text variant="title1" weight="800" style={{ color: '#FFFFFF' }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="location" size={13} color="rgba(255,255,255,0.85)" />
            <Text variant="subheadline" style={{ color: 'rgba(255,255,255,0.85)' }} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        ) : null}
      </Glass>
    </View>
  );
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Pressable
      onPress={() => {
        haptic.impact();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [style, { transform: [{ scale: pressed ? 0.985 : 1 }] }]}
    >
      {body}
    </Pressable>
  );
}

/** A tappable rounded chip; filled when selected. */
export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
}) {
  const c = useColors();
  const content = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        height: 34,
        borderRadius: 17,
        backgroundColor: selected ? c.label : c.fill,
      }}
    >
      {icon ? <Icon name={icon} size={13} color={selected ? c.background : c.label} /> : null}
      <Text variant="subheadline" weight="600" style={{ color: selected ? c.background : c.label }}>
        {label}
      </Text>
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
    >
      {content}
    </Pressable>
  );
}

/** Screen title row for tab roots that hide the native header: big title, optional trailing. */
export function TabHeader({ title, trailing, subtitle }: { title: string; trailing?: ReactNode; subtitle?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.xl, paddingBottom: space.md, flexDirection: 'row', alignItems: 'flex-end', gap: space.md }}>
      <View style={{ flex: 1 }}>
        <Text variant="largeTitle" weight="800">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="subheadline" color="secondaryLabel">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

/** A soft rounded panel on the background (lists, settings groups). */
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[{ marginHorizontal: space.lg, backgroundColor: c.surface, borderRadius: radius.lg + 2, borderCurve: 'continuous', overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

/** Section label above a panel or a row of items. */
export function Label({ children, trailing }: { children: string; trailing?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, marginTop: space.xl, marginBottom: space.sm }}>
      <Text variant="title3" weight="700" style={{ flex: 1 }}>
        {children}
      </Text>
      {trailing}
    </View>
  );
}

export { MODELS };

/** The welcome screen's staggered photo wall (model photos only), fading into the background. */
export function PhotoWall({ height = 340, fade }: { height?: number; fade?: string }) {
  const c = useColors();
  const cols = [
    [MODELS[0], MODELS[3], MODELS[8]],
    [MODELS[1], MODELS[4], MODELS[9]],
    [MODELS[2], MODELS[5], MODELS[10]],
  ];
  return (
    <View style={{ height, overflow: 'hidden' }} accessible={false}>
      <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.sm }}>
        {cols.map((col, i) => (
          <View key={i} style={{ flex: 1, gap: space.sm, marginTop: i === 1 ? -40 : i === 2 ? -12 : 8 }}>
            {col.map((src, j) => (
              <PersonPhoto key={j} local={src} style={{ aspectRatio: 0.72, borderRadius: radius.lg + 2 }} />
            ))}
          </View>
        ))}
      </View>
      <LinearGradient colors={['transparent', fade ?? c.surface]} locations={[0.55, 1]} style={StyleSheet.absoluteFill} />
    </View>
  );
}
