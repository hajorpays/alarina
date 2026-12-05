import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text as RNText, View, type StyleProp, type TextProps, type ViewStyle } from 'react-native';
import { displayRamp, gradients, radius, space, type ColorName, type DisplayVariant, type GradientName } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';
import { cardShadow, haptic, Text } from './primitives';

/**
 * The light, airy brand layer (product owner's pick from Pinterest, 2026-11-16: "Dating, With
 * Deeper Clarity"): near-white screens, soft pastel washes, clean system type, black pill
 * buttons and real photography (never AI imagery, never emoji "avatars").
 */

/** Big, clean system-font headline. `onColor` is kept for call sites on pastel cards (same ink). */
export function Display({
  variant = 'display',
  color = 'label',
  align,
  style,
  children,
  onColor: _onColor,
  ...rest
}: TextProps & { variant?: DisplayVariant; color?: ColorName; onColor?: boolean; align?: 'left' | 'center' }) {
  const c = useColors();
  return (
    <RNText
      accessibilityRole="header"
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[displayRamp[variant], { fontWeight: '800', color: c[color], letterSpacing: -0.8, textAlign: align }, style]}
    >
      {children}
    </RNText>
  );
}

/** The accent word inside a headline. */
export function Em({ children, color }: { children: ReactNode; color?: string }) {
  const c = useColors();
  return <RNText style={{ color: color ?? c.tint }}>{children}</RNText>;
}

/** A soft pastel wash behind the top of a screen, fading to the background. */
export function Aura({ height = 420, gradient = 'aura' }: { height?: number; gradient?: GradientName }) {
  const c = useColors();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height }}>
      <LinearGradient colors={[...gradients[gradient], c.background]} locations={[0, 0.35, 0.7, 1]} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={{ flex: 1 }} />
    </View>
  );
}

/** A four-point sparkle accent. */
export function Sparkle({ size = 18, color, style }: { size?: number; color?: string; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const fill = color ?? c.marigold;
  const arm = size * 0.22;
  return (
    <View pointerEvents="none" style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View style={{ position: 'absolute', width: arm, height: size, borderRadius: arm, backgroundColor: fill }} />
      <View style={{ position: 'absolute', width: size, height: arm, borderRadius: arm, backgroundColor: fill }} />
      <View style={{ position: 'absolute', width: size * 0.46, height: size * 0.46, transform: [{ rotate: '45deg' }], backgroundColor: fill, borderRadius: 2 }} />
    </View>
  );
}

/**
 * Real photographs (Unsplash, models — never members; credits in docs/brand.md). Only for
 * sign-in, joining and encouragement cards. Introductions never show a face before both people
 * say yes; after that, members' own photos are used.
 */
export const PHOTOS = {
  coupleHug: require('../../assets/images/photos/couple-hug.jpg'),
  coupleDenim: require('../../assets/images/photos/couple-denim.jpg'),
  coupleRedDress: require('../../assets/images/photos/couple-red-dress.jpg'),
  coupleSeated: require('../../assets/images/photos/couple-seated.jpg'),
  coupleStudio: require('../../assets/images/photos/couple-studio.jpg'),
  coupleTeal: require('../../assets/images/photos/couple-teal.jpg'),
  friendsGreen: require('../../assets/images/photos/friends-green.jpg'),
  womanBraids: require('../../assets/images/photos/woman-braids.jpg'),
  womanLocs: require('../../assets/images/photos/woman-locs.jpg'),
  womanSmile: require('../../assets/images/photos/woman-smile.jpg'),
  manSmile: require('../../assets/images/photos/man-smile.jpg'),
} as const;
export type PhotoName = keyof typeof PHOTOS;

/** Full-bleed rounded photo with a bottom scrim; children sit on the scrim in white. */
export function PhotoCard({
  photo,
  source,
  height = 360,
  children,
  onPress,
  accessibilityLabel,
  style,
  position = 'center',
}: {
  photo?: PhotoName;
  /** A member's photo from a protected route; kept in memory only, never on disk. */
  source?: { uri: string; headers?: Record<string, string>; cacheKey?: string } | null;
  height?: number;
  children?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  position?: 'center' | 'top';
}) {
  const c = useColors();
  const body = (
    <View style={{ height, borderRadius: radius.hero, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fillStrong }}>
      <Image
        source={source ?? PHOTOS[photo ?? 'coupleHug']}
        cachePolicy={source ? 'memory' : 'memory-disk'}
        contentFit="cover"
        contentPosition={position}
        transition={200}
        style={StyleSheet.absoluteFill}
        accessible={false}
      />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.72)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} />
      <View style={{ position: 'absolute', left: space.xl, right: space.xl, bottom: space.xl, gap: space.xs }}>{children}</View>
    </View>
  );
  const wrap: StyleProp<ViewStyle> = [{ marginHorizontal: space.lg, marginBottom: space.xl }, cardShadow(c.shadow), style];
  if (!onPress) return <View style={wrap}>{body}</View>;
  return (
    <Pressable
      onPress={() => {
        haptic.impact();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [wrap, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}
    >
      {body}
    </Pressable>
  );
}

/** White text for use on photo scrims. */
export function OnPhoto({ children, variant = 'body', weight, dim }: { children: ReactNode; variant?: 'title' | 'body' | 'kicker'; weight?: '600' | '700' | '800'; dim?: boolean }) {
  if (variant === 'title') return <Display variant="title" style={{ color: '#FFFFFF' }}>{children}</Display>;
  if (variant === 'kicker')
    return (
      <Text variant="caption1" weight="800" style={{ color: 'rgba(255,255,255,0.78)', textTransform: 'uppercase', letterSpacing: 1.1 }}>
        {children}
      </Text>
    );
  return (
    <Text variant="subheadline" weight={weight} style={{ color: dim ? 'rgba(255,255,255,0.82)' : '#FFFFFF' }}>
      {children}
    </Text>
  );
}

/** Small white chip, for use on photos. */
export function PhotoChip({ label }: { label: string }) {
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
      <Text variant="footnote" weight="700" style={{ color: '#121216' }}>
        {label}
      </Text>
    </View>
  );
}

/** A soft pastel card for heroes and highlights. Dark text sits on it. */
export function GradientCard({
  gradient = 'aura',
  children,
  style,
  onPress,
  accessibilityLabel,
}: {
  gradient?: GradientName;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const body = (
    <LinearGradient
      colors={gradients[gradient]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: radius.hero, borderCurve: 'continuous', padding: space.xxl, overflow: 'hidden' }}
    >
      <Sparkle size={14} style={{ position: 'absolute', right: 24, top: 22 }} />
      <Sparkle size={8} color={c.rose} style={{ position: 'absolute', right: 48, top: 44 }} />
      {children}
    </LinearGradient>
  );
  const wrap: StyleProp<ViewStyle> = [{ marginHorizontal: space.lg, marginBottom: space.xl }, cardShadow(c.shadow), style];
  if (!onPress) return <View style={wrap}>{body}</View>;
  return (
    <Pressable
      onPress={() => {
        haptic.impact();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [wrap, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}
    >
      {body}
    </Pressable>
  );
}

/** Small uppercase label above a headline. */
export function Kicker({ children, color = 'tint' }: { children: ReactNode; color?: ColorName }) {
  return (
    <Text variant="caption1" weight="800" color={color} style={{ textTransform: 'uppercase', letterSpacing: 1.1 }}>
      {children}
    </Text>
  );
}

/** A black pill "chip" used as a call to action inside pressable cards. */
export function InkPill({ label }: { label: string }) {
  const c = useColors();
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: c.ink, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11 }}>
      <Text variant="subheadline" weight="700" style={{ color: c.onInk }}>
        {label}
      </Text>
    </View>
  );
}

/** White action tile with a plain icon, used in two-column grids. */
export function ActionTile({
  icon,
  title,
  subtitle,
  gradient,
  onPress,
  badge,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  gradient: GradientName;
  onPress: () => void;
  badge?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, badge].filter(Boolean).join(', ')}
      style={({ pressed }) => [
        { flex: 1, minHeight: 140, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, padding: space.lg, justifyContent: 'space-between' },
        cardShadow(c.shadow),
        { transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Icon name={icon} size={26} color={c.label} />
        {badge ? (
          <View style={{ backgroundColor: c.tint, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text variant="caption1" weight="800" style={{ color: c.onTint }}>
              {badge}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={{ gap: 2, marginTop: space.md }}>
        <Text variant="headline" weight="700">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Two tiles per row. */
export function TileGrid({ children }: { children: ReactNode }) {
  const items = (Array.isArray(children) ? children : [children]).flat().filter(Boolean);
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={{ marginHorizontal: space.lg, marginBottom: space.xxl, gap: space.md }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.md }}>
          {r}
          {r.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

/** Screen title block: kicker + headline + optional lead. */
export function PageHeading({ kicker, title, lead, style }: { kicker?: string; title: ReactNode; lead?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ paddingHorizontal: space.xl, paddingBottom: space.xxl, gap: space.sm }, style]}>
      {kicker ? <Kicker>{kicker}</Kicker> : null}
      <Display variant="title">{title}</Display>
      {lead ? (
        <Text variant="body" color="secondaryLabel">
          {lead}
        </Text>
      ) : null}
    </View>
  );
}
