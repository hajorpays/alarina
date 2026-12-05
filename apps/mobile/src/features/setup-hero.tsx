import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text as RNText, View, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { ParticipantView } from '@alarina/shared';
import { useScreen } from '@/lib/screen';
import { useSession } from '@/lib/session';
import { rounded, space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { MODELS } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { JOURNEY_DONE, type StepKey } from './onboarding';
import { prefs } from '@/lib/storage';

type Item = { step: StepKey; label: string; icon: IconName; hue: [string, string]; done: boolean };

function itemsOf(view: ParticipantView): Item[] {
  const missing = new Set(view.missing);
  return [
    { step: 'about', label: 'About you', icon: 'person', hue: ['#FF7A6E', '#F2454B'], done: !missing.has('basics') && !missing.has('matchingDetails') },
    { step: 'intention', label: 'Intentions', icon: 'heart', hue: ['#9C8CFF', '#6A5AE0'], done: !missing.has('intention') },
    { step: 'partner', label: 'Age and area', icon: 'location', hue: ['#5CB8FF', '#2E7BEF'], done: !missing.has('partner') },
    { step: 'values', label: 'Lifestyle', icon: 'leaf', hue: ['#4FD8A4', '#1FA67A'], done: !missing.has('lifestyle') },
    { step: 'photos', label: 'Your photos', icon: 'camera', hue: ['#FFB35C', '#F2774B'], done: view.photos.length > 0 },
  ];
}

/**
 * The first thing a new member sees: a soft moving light, their own card filling up, and the
 * steps as a bento grid. Portraits are bundled model photos, never members.
 */
export function SetupHero({ view }: { view: ParticipantView }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { me } = useSession();
  const name = me?.preferredName?.trim() || null;
  const items = itemsOf(view);
  const doneCount = items.filter((i) => i.done).length;
  const next = items.find((i) => !i.done);
  const go = (step: StepKey) => {
    haptic.tap();
    router.push(`/onboarding/${step}`);
  };
  // Someone brand new goes straight into the guided setup, once (ADR 0039).
  useEffect(() => {
    if (view.status !== 'NOT_STARTED') return;
    void prefs.get(JOURNEY_DONE).then((done) => {
      if (!done) router.push('/journey');
    }).catch(() => undefined);
  }, [view.status]);
  const enter = (ms: number) => (reduce ? undefined : FadeInDown.delay(ms).duration(600));
  // The button stays in reach above the tab bar (on iOS the screen runs under it).
  const bottom = Platform.OS === 'ios' ? insets.bottom + space.sm : space.md;
  const [about, intention, partner, values, photos] = items as [Item, Item, Item, Item, Item];
  const tile = (item: Item, style: ViewStyle, big?: boolean) => <Tile item={item} next={item === next} big={big} onPress={() => go(item.step)} style={style} />;

  return (
    <View style={{ flex: 1 }}>
      <Glow />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 60 + 40 + bottom + space.lg, gap: 12 }} showsVerticalScrollIndicator={false}>
        <Animated.View entering={enter(0)}>
          <HeroCard name={name} done={doneCount} total={items.length} />
        </Animated.View>

        <Animated.View entering={enter(120)} style={{ flexDirection: 'row', gap: 12 }}>
          {tile(about, { flex: 1.25, height: 180 }, true)}
          <View style={{ flex: 1, gap: 12 }}>
            {tile(intention, { height: 84 })}
            {tile(partner, { height: 84 })}
          </View>
        </Animated.View>
        <Animated.View entering={enter(220)} style={{ flexDirection: 'row', gap: 12 }}>
          {tile(values, { flex: 1, height: 120 })}
          <PhotosTile item={photos} next={photos === next} onPress={() => go('photos')} />
        </Animated.View>
      </ScrollView>

      <Animated.View entering={enter(320)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: bottom, gap: 10 }}>
        <LinearGradient colors={[`${c.background}00`, c.background, c.background]} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <Pressable
          onPress={() => {
            haptic.tap();
            router.push('/journey');
          }}
          accessibilityRole="button"
          accessibilityLabel={doneCount === 0 ? 'Get Started' : next ? `Continue with ${next.label}` : 'Review and Finish'}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.975 : 1 }] })}
        >
          <LinearGradient
            colors={['#FF5A5F', '#E8364F']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ height: 60, borderRadius: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, boxShadow: '0 12px 30px rgba(242,69,75,0.35)' }}
          >
            <RNText style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '800', letterSpacing: -0.2, fontFamily: rounded }}>
              {doneCount === 0 ? 'Get Started' : next ? `Continue: ${next.label}` : 'Review and Finish'}
            </RNText>
            <Icon name="arrowRight" size={17} color="#FFFFFF" />
          </LinearGradient>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Icon name="lock" size={11} color={c.tertiaryLabel} />
          <Text variant="caption1" color="tertiaryLabel">
            Only people in your circles see your profile
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

/** Two soft lights drifting slowly behind everything. */
function Glow() {
  const { width } = useScreen();
  const dark = useIsDark();
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    t.set(withRepeat(withTiming(1, { duration: 10000, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [reduce, t]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: (t.get() - 0.5) * 36 }, { translateY: (t.get() - 0.5) * 18 }] }));
  const s = dark ? 0.3 : 0.22;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -80, left: -40 }, move]}>
      <Svg width={width + 80} height={520}>
        <Defs>
          <RadialGradient id="shA" cx="25%" cy="30%" r="45%">
            <Stop offset="0" stopColor="#FF4F55" stopOpacity={s} />
            <Stop offset="1" stopColor="#FF4F55" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="shB" cx="80%" cy="45%" r="45%">
            <Stop offset="0" stopColor="#7D6FF0" stopOpacity={s * 0.9} />
            <Stop offset="1" stopColor="#7D6FF0" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#shA)" />
        <Rect width="100%" height="100%" fill="url(#shB)" />
      </Svg>
    </Animated.View>
  );
}

/** Ink card: the greeting, your initial in a progress ring, and two portraits peeking in. */
function HeroCard({ name, done, total }: { name: string | null; done: number; total: number }) {
  const ring = 74;
  const stroke = 5;
  const r = (ring - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const progress = done / total;
  const initial = (name?.[0] ?? '').toUpperCase();
  return (
    <View style={{ height: 212, borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', boxShadow: '0 18px 40px rgba(20,10,30,0.28)' }}>
      <LinearGradient colors={['#1B1420', '#3A1825', '#7A1F33']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {[
        { src: MODELS[6], right: -22, top: 22, rot: '12deg' },
        { src: MODELS[1], right: 52, top: 58, rot: '-6deg' },
      ].map((p, i) => (
        <View key={i} style={{ position: 'absolute', right: p.right, top: p.top, width: 92, height: 124, borderRadius: 18, overflow: 'hidden', transform: [{ rotate: p.rot }], borderWidth: 2, borderColor: 'rgba(255,255,255,0.18)' }}>
          <Image source={p.src} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} />
        </View>
      ))}
      <LinearGradient colors={['rgba(27,20,32,0.96)', 'rgba(27,20,32,0.75)', 'rgba(27,20,32,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} locations={[0, 0.5, 0.85]} style={StyleSheet.absoluteFill} />

      <View style={{ flex: 1, padding: 20, justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: ring, height: ring, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={`${done} of ${total} steps done`}>
            <Svg width={ring} height={ring} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
              <Circle cx={ring / 2} cy={ring / 2} r={r} stroke="rgba(255,255,255,0.14)" strokeWidth={stroke} fill="none" />
              <Circle cx={ring / 2} cy={ring / 2} r={r} stroke="#FF5A5F" strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${circ} ${circ}`} strokeDashoffset={circ * (1 - Math.max(progress, 0.04))} />
            </Svg>
            <LinearGradient colors={['#FF7A6E', '#E8364F']} style={{ width: ring - 20, height: ring - 20, borderRadius: ring, alignItems: 'center', justifyContent: 'center' }}>
              {initial ? <RNText style={{ color: '#FFFFFF', fontSize: 24, fontWeight: '800', fontFamily: rounded }}>{initial}</RNText> : <Icon name="person" size={22} color="#FFFFFF" />}
            </LinearGradient>
          </View>
          <View style={{ gap: 2 }}>
            <Text variant="caption1" weight="800" style={{ color: '#FF8A80', letterSpacing: 1.4, textTransform: 'uppercase' }}>
              {name ? `Hi, ${name}` : 'Welcome'}
            </Text>
            <Text variant="subheadline" weight="700" style={{ color: 'rgba(255,255,255,0.7)' }}>
              {`${done} of ${total} done`}
            </Text>
          </View>
        </View>
        <RNText accessibilityRole="header" maxFontSizeMultiplier={1.4} style={{ color: '#FFFFFF', fontSize: 34, lineHeight: 37, fontWeight: '800', letterSpacing: -1.2, maxWidth: 230 }}>
          {done === 0 ? "Let's get you " : done === total ? "You're " : 'Nearly '}
          <RNText style={{ color: '#FF5A5F' }}>{done === 0 ? 'seen.' : done === total ? 'ready.' : 'there.'}</RNText>
        </RNText>
      </View>
    </View>
  );
}

function Badge({ item, next }: { item: Item; next: boolean }) {
  if (item.done)
    return (
      <Icon name="check" size={14} color="#30D158" />
    );
  if (next)
    return (
      <View style={{ height: 24, paddingHorizontal: 9, borderRadius: 12, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.25)' }}>
        <Text variant="caption2" weight="800" style={{ color: '#FFFFFF', letterSpacing: 0.6, textTransform: 'uppercase' }}>
          Start
        </Text>
      </View>
    );
  return null;
}

/** One step as a tile. The next one glows in its own colour; finished ones get a green tick. */
function Tile({ item, next, big, onPress, style }: { item: Item; next: boolean; big?: boolean; onPress: () => void; style: ViewStyle }) {
  const c = useColors();
  const dark = useIsDark();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.label}${item.done ? ', done' : next ? ', start here' : ''}`}
      style={({ pressed }) => [
        {
          borderRadius: 24,
          borderCurve: 'continuous',
          overflow: 'hidden',
          padding: big ? 18 : 12,
          backgroundColor: next ? undefined : c.surface,
          borderWidth: next ? 0 : StyleSheet.hairlineWidth,
          borderColor: c.separator,
          boxShadow: next ? `0 14px 30px ${item.hue[1]}55` : dark ? undefined : '0 8px 24px rgba(20,20,40,0.06)',
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      {next ? <LinearGradient colors={item.hue} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
      <View style={{ flex: 1, justifyContent: 'space-between', gap: big ? 10 : 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ width: big ? 46 : 30, height: big ? 46 : 30, borderRadius: big ? 16 : 10, alignItems: 'center', justifyContent: 'center', backgroundColor: next ? 'rgba(255,255,255,0.22)' : `${item.hue[1]}22` }}>
            <Icon name={item.icon} size={big ? 20 : 14} color={next ? '#FFFFFF' : item.hue[1]} />
          </View>
          <Badge item={item} next={next} />
        </View>
        <View style={{ gap: 2 }}>
          <RNText numberOfLines={1} style={{ color: next ? '#FFFFFF' : c.label, fontSize: big ? 22 : 15, lineHeight: big ? 25 : 19, fontWeight: '800', letterSpacing: big ? -0.6 : -0.2 }}>
            {item.label}
          </RNText>
          {big ? (
            <Text variant="footnote" weight="600" style={{ color: next ? 'rgba(255,255,255,0.8)' : c.secondaryLabel }}>
              {item.done ? 'Done' : 'About a minute'}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

/** Photos: three little portraits fanned in the corner. */
function PhotosTile({ item, next, onPress }: { item: Item; next: boolean; onPress: () => void }) {
  const c = useColors();
  const dark = useIsDark();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.label}${item.done ? ', done' : next ? ', start here' : ''}`}
      style={({ pressed }) => ({
        flex: 1.25,
        height: 120,
        borderRadius: 24,
        borderCurve: 'continuous',
        overflow: 'hidden',
        padding: 14,
        backgroundColor: next ? undefined : c.surface,
        borderWidth: next ? 0 : StyleSheet.hairlineWidth,
        borderColor: c.separator,
        boxShadow: next ? `0 14px 30px ${item.hue[1]}55` : dark ? undefined : '0 8px 24px rgba(20,20,40,0.06)',
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      {next ? <LinearGradient colors={item.hue} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
      {[MODELS[3], MODELS[8], MODELS[5]].map((src, i) => (
        <View
          key={i}
          style={{ position: 'absolute', right: 10 + i * 24, top: 12 + (i % 2) * 8, width: 44, height: 58, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: next ? 'rgba(255,255,255,0.6)' : c.surface, transform: [{ rotate: `${(i - 1) * 9}deg` }], zIndex: 3 - i }}
        >
          <Image source={src} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} />
        </View>
      ))}
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <RNText style={{ color: next ? '#FFFFFF' : c.label, fontSize: 15, fontWeight: '800', letterSpacing: -0.2 }}>{item.label}</RNText>
          <Badge item={item} next={next} />
        </View>
      </View>
    </Pressable>
  );
}
