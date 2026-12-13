import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useScreen } from '@/lib/screen';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  FadeOut,
  ZoomIn,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

const SPRING = { damping: 22, stiffness: 190, mass: 0.9 };
/** Collapsed, the photo takes this share of the screen. */
const COLLAPSED = 0.62;

/**
 * A profile that opens full screen: the photo edge to edge with the name over it. Swipe up, tap
 * "More", or press back to settle into the details; pull down on the details to go full screen
 * again; swipe down on the full photo to close. Photos slide sideways.
 */
export function ImmersiveProfile({
  userId,
  own,
  path,
  photos,
  version,
  name,
  age,
  location,
  badge,
  chips,
  actions,
  children,
  onClose,
  onLikePhoto,
  moreLabel,
  onMore,
  onExpandedChange,
  openDetails,
}: {
  userId?: string;
  /** Your own photos (preview). */
  own?: boolean;
  /** A single photo served from this path instead (e.g. a match's photo). */
  path?: string | null;
  /** Photo positions to show, main first. */
  photos: number[];
  version?: string | null;
  name: string;
  age?: number | null;
  location?: string | null;
  /** A short line over the photo, e.g. how you know them or a vouch. */
  badge?: string | null;
  /** Small pills on the photo (top). */
  chips?: ReactNode;
  /** Buttons floating at the bottom (Interested / Not now). */
  actions?: ReactNode;
  /** The details under the photo. */
  children: ReactNode;
  onClose: () => void;
  /** Shows a heart on the photo to like the one showing (ADR 0046). */
  onLikePhoto?: (position: number) => void;
  /** A labelled button on the photo that opens the details, e.g. "See her 2 circles". */
  moreLabel?: string;
  /** A "more" button top right (report, message). */
  onMore?: () => void;
  /** Told when the photo goes full screen (true) or the details open (false). */
  onExpandedChange?: (expanded: boolean) => void;
  /** Change this number to open the details from outside (e.g. a banner's "See why"). */
  openDetails?: number;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width, height } = useScreen();
  const collapsedH = Math.round(height * COLLAPSED);
  const [expanded, setExpanded] = useState(true);
  useEffect(() => {
    onExpandedChange?.(expanded);
    // Only when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);
  const [page, setPage] = useState(0);
  // Double-tap a photo to like it (a heart bursts, then the Interested sheet opens); one tap opens
  // the full view as before, a beat later so a double-tap can be told apart.
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);
  const single = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (single.current) clearTimeout(single.current);
  }, []);
  const likeShowing = () => onLikePhoto?.((photos.length ? photos : [0])[page] ?? 0);
  const tapPhoto = (now: number) => {
    if (!onLikePhoto) return expanded ? undefined : settle(1);
    if (now - lastTap.current < 280) {
      lastTap.current = 0;
      if (single.current) clearTimeout(single.current);
      haptic.success();
      setBurst((b) => b + 1);
      setTimeout(likeShowing, 520);
      return;
    }
    lastTap.current = now;
    if (!expanded) single.current = setTimeout(() => settle(1), 280);
  };
  /** 1 = full screen, 0 = details. */
  const open = useSharedValue(1);
  /** Dragging the full photo down to close. */
  const drop = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const nudge = useSharedValue(0);
  const count = Math.max(1, photos.length);
  const actionsH = actions ? 92 : 0;

  const settle = (to: 0 | 1) => {
    haptic.tap();
    setExpanded(to === 1);
    open.set(reduce ? withTiming(to, { duration: 1 }) : withSpring(to, SPRING));
  };
  useEffect(() => {
    if (openDetails) settle(0);
    // Only when asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openDetails]);

  useEffect(() => {
    if (reduce) return;
    nudge.set(withRepeat(withSequence(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 700, easing: Easing.inOut(Easing.quad) })), -1));
  }, [reduce, nudge]);

  // Android back (Escape on the web): full screen → details → leave.
  useEffect(() => {
    if (Platform.OS === 'web') {
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && expanded) settle(0);
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!expanded) return false;
      settle(0);
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  const pan = usePanGesture({
    enabled: expanded,
    activeOffsetY: [-12, 12],
    failOffsetX: [-14, 14],
    onUpdate: (e) => {
      'worklet';
      if (e.translationY < 0) {
        open.set(Math.max(0, 1 + e.translationY / (height - collapsedH)));
        drop.set(0);
      } else {
        drop.set(e.translationY);
      }
    },
    onDeactivate: (e) => {
      'worklet';
      if (drop.get() > 0) {
        if (drop.get() > 130 || e.velocityY > 900) {
          scheduleOnRN(onClose);
        } else drop.set(withSpring(0, SPRING));
        return;
      }
      const toDetails = open.get() < 0.75 || e.velocityY < -700;
      open.set(withSpring(toDetails ? 0 : 1, SPRING));
      if (toDetails) scheduleOnRN(setExpanded, false);
    },
  });

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  const onEndDrag = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (e.nativeEvent.contentOffset.y < -80) settle(1);
  };

  const shell = useAnimatedStyle(() => ({
    transform: [{ translateY: drop.get() * 0.9 }, { scale: interpolate(drop.get(), [0, 400], [1, 0.9], Extrapolation.CLAMP) }],
    borderRadius: interpolate(drop.get(), [0, 60], [0, 32], Extrapolation.CLAMP),
  }));
  const photo = useAnimatedStyle(() => {
    const h = collapsedH + (height - collapsedH) * open.get();
    const pull = open.get() < 0.01 ? Math.min(0, scrollY.get()) : 0;
    return {
      height: h - pull,
      transform: [{ translateY: open.get() < 0.01 ? -Math.max(0, scrollY.get()) * 0.6 : 0 }],
    };
  });
  const pager = useAnimatedStyle(() => ({ transform: [{ translateY: -(1 - open.get()) * ((height - collapsedH) / 2) }] }));
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: open.get() * (height - collapsedH) }] }));
  const caption = useAnimatedStyle(() => ({
    bottom: interpolate(open.get(), [0, 1], [radius.hero + space.lg, insets.bottom + actionsH + space.xl + 36]),
  }));
  const more = useAnimatedStyle(() => ({
    opacity: interpolate(open.get(), [0.6, 1], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: -nudge.get() * 5 }],
  }));

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Animated.View style={[{ flex: 1, overflow: 'hidden', backgroundColor: c.background }, shell]}>
        {/* The photo */}
        <GestureDetector gesture={pan}>
          <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden', backgroundColor: '#111114' }, photo]}>
            <Animated.View style={[{ width, height }, pager]}>
              <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>
                {(photos.length ? photos : [0]).map((pos) => (
                  <Pressable key={pos} onPress={(e) => tapPhoto(e.nativeEvent.timestamp)} accessible={false}>
                    {path !== undefined ? <PersonPhoto path={path} style={{ width, height }} /> : <PersonPhoto userId={userId} own={own} position={pos} version={version} style={{ width, height }} />}
                  </Pressable>
                ))}
              </ScrollView>
            </Animated.View>
            <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.45)', 'transparent']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 110 }} />
            <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.82)']} locations={[0.35, 0.6, 1]} style={StyleSheet.absoluteFill} />
            {burst ? <HeartBurst key={burst} onDone={() => setBurst(0)} /> : null}

            {count > 1 ? (
              <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 6, left: space.lg + 52, right: space.lg + 52, flexDirection: 'row', gap: 4 }}>
                {Array.from({ length: count }).map((_, i) => (
                  <View key={i} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i === page ? '#FFFFFF' : 'rgba(255,255,255,0.38)' }} />
                ))}
              </View>
            ) : null}

            {chips ? <View style={{ position: 'absolute', top: insets.top + 56, left: space.lg, right: space.lg, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{chips}</View> : null}

            <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: space.xl, right: space.xl, gap: 6 }, caption]}>
              {onLikePhoto ? (
                // Said in words, not just a heart: what it does is on the button.
                <Pressable
                  onPress={() => {
                    haptic.tap();
                    likeShowing();
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Like this photo"
                  accessibilityHint="Says you're Interested, and they see it was this photo. You can also double-tap the photo."
                  style={({ pressed }) => ({
                    alignSelf: 'flex-start',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 7,
                    height: 38,
                    paddingHorizontal: 14,
                    marginBottom: 6,
                    borderRadius: 19,
                    backgroundColor: 'rgba(18,18,22,0.5)',
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: 'rgba(255,255,255,0.4)',
                    transform: [{ scale: pressed ? 0.95 : 1 }],
                  })}
                >
                  <Icon name="heart" size={15} color={c.tint} />
                  <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
                    Like this photo
                  </Text>
                </Pressable>
              ) : null}
              <Text weight="800" numberOfLines={2} style={{ color: '#FFFFFF', fontSize: 42, lineHeight: 46, letterSpacing: -1, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 12 }}>
                {name}
                {age ? <Text weight="300" style={{ color: '#FFFFFF', fontSize: 38 }}>{`  ${age}`}</Text> : null}
              </Text>
              {location ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="location" size={14} color="rgba(255,255,255,0.92)" />
                  <Text variant="callout" weight="600" style={{ color: 'rgba(255,255,255,0.92)' }}>
                    {location}
                  </Text>
                </View>
              ) : null}
              {badge ? (
                <View style={{ flexDirection: 'row' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.2)', maxWidth: '100%' }}>
                    <Icon name="shield" size={12} color="#FFFFFF" />
                    <Text variant="footnote" weight="700" numberOfLines={1} style={{ color: '#FFFFFF', flexShrink: 1 }}>
                      {badge}
                    </Text>
                  </View>
                </View>
              ) : null}
              <Animated.View style={more}>
                {moreLabel ? (
                  <Pressable
                    onPress={() => settle(0)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={moreLabel}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8, alignSelf: 'flex-start', height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: pressed ? 'rgba(255,255,255,0.85)' : '#FFFFFF' })}
                  >
                    <Icon name="people" size={15} color="#111114" />
                    <Text variant="subheadline" weight="800" style={{ color: '#111114' }}>
                      {moreLabel}
                    </Text>
                    <Icon name="chevronDown" size={11} color="#111114" />
                  </Pressable>
                ) : (
                <Pressable onPress={() => settle(0)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`More about ${name}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, alignSelf: 'flex-start' }}>
                  <Icon name="chevronDown" size={12} color="#FFFFFF" />
                  <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
                    Swipe up for more
                  </Text>
                </Pressable>
                )}
              </Animated.View>
            </Animated.View>
          </Animated.View>
        </GestureDetector>

        {/* The details */}
        <Animated.ScrollView
          pointerEvents={expanded ? 'none' : 'auto'}
          scrollEnabled={!expanded}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onScrollEndDrag={onEndDrag}
          showsVerticalScrollIndicator={false}
          style={[StyleSheet.absoluteFill, sheet]}
          contentContainerStyle={{ paddingTop: collapsedH - radius.hero, paddingBottom: insets.bottom + actionsH + 40 }}
        >
          <Pressable onPress={() => settle(1)} accessibilityLabel="Show the photo full screen" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: collapsedH - radius.hero }} />
          <View style={{ minHeight: height - collapsedH + radius.hero, paddingTop: space.xl, paddingHorizontal: space.xl, gap: space.lg, backgroundColor: c.background, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero }}>
            <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: c.separator, marginTop: -space.sm }} />
            {children}
          </View>
        </Animated.ScrollView>

        {/* Back */}
        <View style={{ position: 'absolute', top: insets.top + space.xs, left: space.lg }}>
          <DarkButton icon={expanded ? 'chevronDown' : 'back'} label={expanded ? 'Close' : 'Back'} onPress={onClose} />
        </View>
        {onMore ? (
          <View style={{ position: 'absolute', top: insets.top + space.xs, right: space.lg }}>
            <DarkButton icon="more" label="More" onPress={onMore} />
          </View>
        ) : null}

        {actions ? (
          <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + space.md, paddingTop: space.xl }}>
            <LinearGradient pointerEvents="none" colors={expanded ? ['transparent', 'rgba(0,0,0,0.35)'] : [`${c.background}00`, c.background]} locations={[0, 0.6]} style={StyleSheet.absoluteFill} />
            {actions}
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

/**
 * A round button that stays readable on any photo, light or dark: a dark frosted disc with a
 * white hairline and a soft shadow.
 */
/** The double-tap heart: pops in the middle of the photo, then fades. */
function HeartBurst({ onDone }: { onDone: () => void }) {
  const c = useColors();
  useEffect(() => {
    const t = setTimeout(onDone, 700);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      <Animated.View entering={ZoomIn.springify().damping(9).stiffness(220)} exiting={FadeOut.duration(220)} style={{ shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 18 }}>
        <Icon name="heart" size={110} color={c.tint} />
      </Animated.View>
    </View>
  );
}

export function DarkButton({ icon, label, onPress, size = 44 }: { icon: Parameters<typeof Icon>[0]['name']; label: string; onPress: () => void; size?: number }) {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(18,18,22,0.55)',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(255,255,255,0.35)',
        shadowColor: '#000',
        shadowOpacity: 0.3,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <Icon name={icon} size={size * 0.4} color="#FFFFFF" />
    </Pressable>
  );
}

/** A section in the details: a small title and its content. */
export function Detail({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="footnote" weight="800" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function Chips({ items, tint }: { items: string[]; tint?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {items.map((i) => (
        <View key={i} style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: tint ? c.tintedFill : c.surface }}>
          <Text variant="subheadline" weight="600" style={{ color: tint ? c.tint : c.label }}>
            {i}
          </Text>
        </View>
      ))}
    </View>
  );
}
