import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, type ReactNode } from 'react';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { ActivityIndicator, Pressable, StyleSheet, Text as RNText, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useScreen } from '@/lib/screen';
import { rounded } from '@/theme/tokens';
import { BrandTile } from '@/ui/brand';
import { Icon, type IconName } from '@/ui/icon';
import { MODELS } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

/**
 * The sign-in world (always dark): a slowly drifting wall of real portraits (bundled model
 * photos, Unsplash; credits in docs/brand.md — never members), coral light, and glass.
 */
export const INK = '#0A0A0D';
export const CORAL = '#FF4F55';
export const CORAL_DEEP = '#E8364F';
export const WHITE_70 = 'rgba(255,255,255,0.7)';
export const WHITE_50 = 'rgba(255,255,255,0.5)';

const EXTRA = [
  require('../../assets/images/photos/woman-braids.jpg'),
  require('../../assets/images/photos/man-glasses.jpg'),
  require('../../assets/images/photos/woman-locs.jpg'),
  require('../../assets/images/photos/man-smile.jpg'),
  require('../../assets/images/photos/woman-smile.jpg'),
  require('../../assets/images/photos/man-portrait.jpg'),
];

const COLUMNS = [
  [MODELS[0], EXTRA[1], MODELS[4], MODELS[9], EXTRA[2], MODELS[6]],
  [MODELS[1], EXTRA[0], MODELS[8], MODELS[5], EXTRA[3], MODELS[10]],
  [MODELS[2], EXTRA[5], MODELS[7], EXTRA[4], MODELS[3], MODELS[11]],
];

/** One column of portraits gliding forever, up or down. */
function Column({ photos, tileW, tileH, gap, up, duration }: { photos: readonly number[]; tileW: number; tileH: number; gap: number; up: boolean; duration: number }) {
  const reduce = useReducedMotion();
  const loop = photos.length * (tileH + gap);
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    t.set(withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false));
  }, [duration, reduce, t]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: up ? -t.get() * loop : (t.get() - 1) * loop } as const] }));
  return (
    <Animated.View style={[{ gap }, style]}>
      {[...photos, ...photos].map((src, i) => (
        <Image key={i} source={src} contentFit="cover" transition={0} style={{ width: tileW, height: tileH, borderRadius: 22 }} />
      ))}
    </Animated.View>
  );
}

/**
 * The photo wall behind every sign-in screen. `dim` sinks it into the dark for the form steps,
 * so the welcome screen and the forms feel like one place.
 */
export function AuthBackdrop({ dim = false }: { dim?: boolean }) {
  const { width, height } = useScreen();
  const wallW = width * 1.45;
  const gap = 10;
  const tileW = (wallW - gap * 4) / 3;
  const tileH = tileW * 1.38;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: INK, overflow: 'hidden' }]} pointerEvents="none" accessible={false}>
      <View
        style={{
          position: 'absolute',
          top: -height * 0.12,
          left: (width - wallW) / 2,
          width: wallW,
          height: height * 1.3,
          flexDirection: 'row',
          gap,
          paddingHorizontal: gap,
          opacity: dim ? 0.32 : 0.92,
          transform: [{ rotate: '-9deg' }],
        }}
      >
        {COLUMNS.map((col, i) => (
          <View key={i} style={{ marginTop: i === 1 ? -tileH * 0.45 : i === 2 ? -tileH * 0.15 : 0 }}>
            <Column photos={col} tileW={tileW} tileH={tileH} gap={gap} up={i !== 1} duration={i === 1 ? 52000 : 64000} />
          </View>
        ))}
      </View>
      {/* Coral light rising from below, then the ink that the text sits on. */}
      <LinearGradient
        colors={dim ? ['rgba(10,10,13,0.55)', 'rgba(10,10,13,0.86)', INK] : ['rgba(10,10,13,0.35)', 'rgba(10,10,13,0)', 'rgba(10,10,13,0.2)']}
        locations={dim ? [0, 0.35, 0.62] : [0, 0.18, 0.4]}
        style={StyleSheet.absoluteFill}
      />
      {dim ? null : (
        <LinearGradient
          colors={['rgba(10,10,13,0)', 'rgba(10,10,13,0.78)', INK, INK]}
          locations={[0.36, 0.56, 0.72, 1]}
          style={StyleSheet.absoluteFill}
        />
      )}
      <Glow size={width * 1.5} left={-width * 0.25} top={dim ? -width * 0.85 : height * 0.36} strength={dim ? 0.3 : 0.26} />
    </View>
  );
}

/** Soft coral light: a radial gradient (CSS blur isn't available on iOS). */
function Glow({ size, left, top, strength }: { size: number; left: number; top: number; strength: number }) {
  return (
    <Svg width={size} height={size} style={{ position: 'absolute', left, top }}>
      <Defs>
        <RadialGradient id="authGlow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={CORAL} stopOpacity={strength} />
          <Stop offset="0.45" stopColor={CORAL} stopOpacity={strength * 0.35} />
          <Stop offset="1" stopColor={CORAL} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#authGlow)" />
    </Svg>
  );
}

/** A glass chip that floats over the wall, bobbing gently. */
export function FloatChip({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    y.set(withDelay(delay, withRepeat(withSequence(withTiming(-7, { duration: 2600, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 2600, easing: Easing.inOut(Easing.sin) })), -1)));
  }, [delay, reduce, y]);
  const bob = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.delay(500 + delay).duration(700)} style={[{ position: 'absolute' }, style]}>
      <Animated.View
        style={[
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 9,
            paddingLeft: 7,
            paddingRight: 14,
            height: 44,
            borderRadius: 22,
            backgroundColor: 'rgba(22,22,28,0.62)',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: 'rgba(255,255,255,0.28)',
            boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
          },
          bob,
        ]}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

export function ChipText({ children }: { children: string }) {
  return (
    <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
      {children}
    </Text>
  );
}

/** Two overlapping faces, as on a vouch. */
export function FacePair() {
  return (
    <View style={{ flexDirection: 'row' }}>
      {[MODELS[10], MODELS[1]].map((src, i) => (
        <Image key={i} source={src} contentFit="cover" style={{ width: 30, height: 30, borderRadius: 15, marginLeft: i ? -10 : 0, borderWidth: 2, borderColor: 'rgba(22,22,28,1)' }} />
      ))}
    </View>
  );
}

export function ChipIcon({ icon, color = CORAL }: { icon: IconName; color?: string }) {
  return (
    <Icon name={icon} size={18} color={color} />
  );
}

/** The app logo at the top of each form step, with a faint coral glow that breathes slowly. */
export function AuthLogo({ size = 64 }: { size?: number }) {
  const reduce = useReducedMotion();
  const glow = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    glow.set(withRepeat(withTiming(1, { duration: 3600, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [glow, reduce]);
  const halo = useAnimatedStyle(() => ({ opacity: 0.55 + glow.get() * 0.45 }));
  const ring = size * 2.4;
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[{ position: 'absolute', left: (size - ring) / 2, top: (size - ring) / 2 }, halo]} pointerEvents="none">
        <Svg width={ring} height={ring}>
          <Defs>
            <RadialGradient id="logoGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={CORAL} stopOpacity={0.32} />
              <Stop offset="1" stopColor={CORAL} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#logoGlow)" />
        </Svg>
      </Animated.View>
      <BrandTile size={size} />
    </View>
  );
}

/** Kicker, big left-aligned headline, one quiet line. */
export function AuthTitle({ kicker, title, subtitle }: { kicker: string; title: ReactNode; subtitle?: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 18, height: 2, borderRadius: 1, backgroundColor: CORAL }} />
        <Text variant="caption1" weight="800" style={{ color: CORAL, letterSpacing: 1.6, textTransform: 'uppercase' }}>
          {kicker}
        </Text>
      </View>
      <RNText accessibilityRole="header" maxFontSizeMultiplier={1.5} style={{ color: '#FFFFFF', fontSize: 38, lineHeight: 42, fontWeight: '800', letterSpacing: -1.4 }}>
        {title}
      </RNText>
      {subtitle ? (
        <Text variant="callout" style={{ color: WHITE_70, lineHeight: 22 }}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

/** The accent word in a headline. */
export function Coral({ children }: { children: ReactNode }) {
  return <RNText style={{ color: CORAL }}>{children}</RNText>;
}

/**
 * The sign-in buttons. coral: the main action, with a soft glow. white: the welcome screen's
 * first choice. glass: the quieter one beside it.
 */
export function AuthButton({
  title,
  onPress,
  kind = 'coral',
  busy,
  disabled,
  leading,
  arrow,
}: {
  title: string;
  onPress: () => void;
  kind?: 'coral' | 'white' | 'glass';
  busy?: boolean;
  disabled?: boolean;
  leading?: ReactNode;
  arrow?: boolean;
}) {
  const inactive = !!busy || !!disabled;
  // Nothing to send yet: a quiet glass pill, not a faded coral one. It lights up once ready.
  const look = kind === 'coral' && disabled && !busy ? 'waiting' : kind;
  const ink = look === 'white' ? INK : look === 'waiting' ? 'rgba(255,255,255,0.42)' : '#FFFFFF';
  const content = (
    <>
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <>
          {leading}
          <RNText style={{ color: ink, fontSize: 17, fontWeight: '800', letterSpacing: -0.2, fontFamily: rounded }}>{title}</RNText>
          {arrow ? (
            <Icon name="arrowRight" size={17} color={look === 'waiting' ? 'rgba(255,255,255,0.42)' : '#FFFFFF'} />
          ) : null}
        </>
      )}
    </>
  );
  return (
    <Pressable
      onPress={() => {
        haptic.impact();
        onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: !!busy }}
      style={({ pressed }) => ({ opacity: disabled && look !== 'waiting' ? 0.45 : 1, transform: [{ scale: pressed ? 0.975 : 1 }] })}
    >
      {look === 'coral' ? (
        <LinearGradient
          colors={[CORAL, CORAL_DEEP]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ height: 60, borderRadius: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, boxShadow: disabled ? undefined : `0 12px 32px ${CORAL}55` }}
        >
          <View style={{ ...StyleSheet.absoluteFill, borderRadius: 30, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }} />
          {content}
        </LinearGradient>
      ) : (
        <View
          style={{
            height: 60,
            borderRadius: 30,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            backgroundColor: look === 'white' ? '#FFFFFF' : look === 'waiting' ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.09)',
            borderWidth: look === 'white' ? 0 : 1,
            borderColor: look === 'waiting' ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.16)',
            boxShadow: look === 'white' ? '0 12px 32px rgba(0,0,0,0.35)' : undefined,
          }}
        >
          {content}
        </View>
      )}
    </Pressable>
  );
}

/** Email → Code → Password as a glass capsule of dots. */
export function AuthSteps({ labels, at }: { labels: string[]; at: number }) {
  return (
    <View
      accessibilityLabel={`Step ${at + 1} of ${labels.length}: ${labels[at]}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)' }}
    >
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {labels.map((l, i) => (
          <View key={l} style={{ width: i === at ? 20 : 6, height: 6, borderRadius: 3, backgroundColor: i <= at ? CORAL : 'rgba(255,255,255,0.25)' }} />
        ))}
      </View>
      <Text variant="caption1" weight="800" style={{ color: '#FFFFFF' }}>
        {labels[at]}
      </Text>
    </View>
  );
}

/** The round glass back button. */
export function AuthBack({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.09)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.2)', opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name="back" size={17} color="#FFFFFF" />
    </Pressable>
  );
}
