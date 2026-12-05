import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useId, useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';
import type { ParticipantView } from '@alarina/shared';
import { router } from 'expo-router';
import { api } from '@/lib/api';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import { Text } from '@/ui/primitives';

export const CORAL = ['#FF8A6B', '#F2454B'] as const;
export const CORAL_DEEP = '#F2454B';
export { Aurora } from '@/ui/glow';

/* ───────────────────────── You + them ───────────────────────── */

let myPhoto: { has: boolean; version?: string } | undefined;

/** Your own main photo, loaded once per app run. */
function useMyPhoto() {
  const [v, setV] = useState(myPhoto);
  useEffect(() => {
    if (myPhoto) return;
    api<ParticipantView>('/participants/me')
      .then((p) => {
        const main = p.photos.find((x) => x.position === 0);
        myPhoto = { has: !!main, version: main?.updatedAt };
        setV(myPhoto);
      })
      .catch(() => undefined);
  }, []);
  return v;
}

/**
 * Your photo beside theirs, joined by a heart. Their side stays a glossy coral orb until you have
 * both said yes (ADR 0005/0027): before that their photo is never sent to this device.
 * `them` is their photo route and `initial` their initial, once they're revealed.
 */
export function Pair({ size = 112, them, initial }: { size?: number; them?: string; initial?: string }) {
  const c = useColors();
  const mine = useMyPhoto();
  const overlap = size * 0.22;
  const ring = Math.max(3, size * 0.04);
  const heart = size * 0.34;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }} accessible accessibilityLabel={them || initial ? 'You and them' : 'You, and someone you’ll meet on a mutual yes'}>
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: ring, borderColor: c.background, overflow: 'hidden', backgroundColor: c.fillStrong, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-4deg' }] }}>
        {mine?.has ? <PersonPhoto own position={0} version={mine.version} style={StyleSheet.absoluteFill} /> : <Icon name="person" size={size * 0.38} color={c.tertiaryLabel} />}
      </View>
      <View style={{ marginLeft: -overlap, transform: [{ rotate: '4deg' }] }}>
        {them ? (
          <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: ring, borderColor: c.background, overflow: 'hidden', backgroundColor: c.fillStrong }}>
            <PersonPhoto path={them} style={StyleSheet.absoluteFill} />
          </View>
        ) : (
          <Orb size={size} ring={ring} initial={initial} />
        )}
      </View>
      <View style={{ position: 'absolute', left: size - overlap / 2 - heart / 2, bottom: -heart * 0.2, width: heart, height: heart, borderRadius: heart / 2, borderWidth: ring, borderColor: c.background, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        <LinearGradient colors={CORAL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <Icon name="heart" size={heart * 0.4} color="#FFFFFF" />
      </View>
    </View>
  );
}

/** Their side before the reveal: a glossy coral orb inside a slowly turning dashed ring. */
function Orb({ size, ring, initial }: { size: number; ring: number; initial?: string }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduce && !initial) t.set(withRepeat(withTiming(1, { duration: 14000, easing: Easing.linear }), -1, false));
  }, [reduce, t, initial]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.get() * 360}deg` }] }));
  const outer = size * 1.2;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {initial ? null : (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: outer, height: outer }, spin]}>
          <Svg width={outer} height={outer}>
            <Circle cx={outer / 2} cy={outer / 2} r={outer / 2 - 2} stroke={CORAL_DEEP} strokeOpacity={0.5} strokeWidth={2} strokeDasharray="2 9" strokeLinecap="round" fill="none" />
          </Svg>
        </Animated.View>
      )}
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: ring, borderColor: c.background, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        <LinearGradient colors={['#FFB08F', '#FF6B5E', '#F2454B']} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['rgba(255,255,255,0.45)', 'rgba(255,255,255,0)']} locations={[0, 0.5]} style={StyleSheet.absoluteFill} />
        {initial ? (
          <Text weight="800" style={{ color: '#FFFFFF', fontSize: size * 0.42, lineHeight: size * 0.5 }}>
            {initial}
          </Text>
        ) : (
          <Icon name="sparkles" size={size * 0.3} color="#FFFFFF" />
        )}
      </View>
    </View>
  );
}

/* ───────────────────────── Chips ───────────────────────── */

/** A small themed chip with a coloured icon (age range, area…). */
export function FactChip({ icon, colors, label, style }: { icon: IconName; colors: readonly [string, string]; label: string; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 7, height: 38, paddingLeft: 5, paddingRight: 14, borderRadius: 19, backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 }, style]}>
      <Icon name={icon} size={16} color={c.label} />
      <Text variant="subheadline" weight="700" numberOfLines={1} style={{ maxWidth: 160 }}>
        {label}
      </Text>
    </View>
  );
}

/* ───────────────────────── Countdown ring ───────────────────────── */

/** Time left to reply, as a ring that empties. */
export function CountdownRing({ left, days, size = 58 }: { left: number; days: number | null; size?: number }) {
  const id = useId().replace(/:/g, '');
  const c = useColors();
  const stroke = Math.max(3.5, size * 0.085);
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={days === null ? 'No deadline' : `${days} days left to reply`}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFB08F" />
            <Stop offset="1" stopColor="#F2454B" />
          </SvgGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.fill} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={circ * (1 - Math.max(0.04, left))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text weight="800" style={{ fontSize: size * 0.32, lineHeight: size * 0.36, color: c.label }}>
        {days === null ? '∞' : days}
      </Text>
      <Text weight="700" style={{ fontSize: size * 0.16, lineHeight: size * 0.19, color: c.secondaryLabel }}>
        {days === 1 ? 'day' : 'days'}
      </Text>
    </View>
  );
}

/* ───────────────────────── Helpers ───────────────────────── */

/** An icon and a colour pair for each thing someone may share. */
export function factLook(label: string): { icon: IconName; colors: readonly [string, string] } {
  const l = label.toLowerCase();
  if (l.includes('age')) return { icon: 'calendar', colors: ['#FFB08F', '#F2454B'] };
  if (l.includes('location') || l.includes('area') || l.includes('lives')) return { icon: 'location', colors: ['#5CC8FF', '#3A6BD9'] };
  if (l.includes('looking') || l.includes('intention')) return { icon: 'heart', colors: ['#FF7A9A', '#D9336E'] };
  if (l.includes('trust') || l.includes('verif')) return { icon: 'shield', colors: ['#3CD3B4', '#11897A'] };
  if (l.includes('interest')) return { icon: 'star', colors: ['#FFC24B', '#F28A1C'] };
  if (l.includes('about') || l.includes('bio')) return { icon: 'quote', colors: ['#A487FF', '#5B4BDB'] };
  if (l.includes('name')) return { icon: 'person', colors: ['#A487FF', '#5B4BDB'] };
  return { icon: 'info', colors: ['#9AA0AE', '#5E6472'] };
}

export const factIcon = (label: string) => factLook(label).icon;

/** How much of the reply window is left, 0–1. */
export function windowLeft(createdAt: string, respondBy: string, now = Date.now()) {
  const start = new Date(createdAt).getTime();
  const end = new Date(respondBy).getTime();
  if (end <= start) return 0;
  return Math.min(1, Math.max(0, (end - now) / (end - start)));
}

export function daysLeft(iso: string, now = Date.now()) {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 86_400_000));
}

/** Short version of a fact for a chip ("Yaba, Surulere & Ebute Metta, Lagos" → "Yaba"). */
export function shortFact(label: string, value: string) {
  const l = label.toLowerCase();
  if (l.includes('location')) return value.split(/[,&]/)[0]!.trim();
  if (l.includes('looking')) return /marriage/i.test(value) ? 'Marriage-minded' : /serious/i.test(value) ? 'Serious' : value.split(' ').slice(0, 3).join(' ');
  if (l.includes('trust')) return value.split('·')[0]!.trim();
  return value;
}

/** A floating glass back button; the screen has no header bar so the glow can run to the top. */
export function BackButton({ top }: { top: number }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/discover'))}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
      style={({ pressed }) => ({ position: 'absolute', zIndex: 10, top: top + 8, left: space.lg, transform: [{ scale: pressed ? 0.92 : 1 }] })}
    >
      <Glass interactive style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="back" size={18} color={c.label} />
      </Glass>
    </Pressable>
  );
}
