import { Image } from 'expo-image';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { useColors } from '@/theme/use-theme';
import { BrandTile } from '@/ui/brand';
import { MODELS } from '@/ui/kit';

const CORAL = ['#FF9A76', '#F2454B'] as const;
const PLUM = ['#FF6B6F', '#D93A40'] as const;
const GOLD = '#FF8A8D';

/** Floats its children up and down, slowly. */
function Float({ children, delay = 0, by = 6, ms = 2600 }: { children: ReactNode; delay?: number; by?: number; ms?: number }) {
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    y.set(withDelay(delay, withRepeat(withSequence(withTiming(-by, { duration: ms, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: ms, easing: Easing.inOut(Easing.sin) })), -1)));
  }, [reduce, y, delay, by, ms]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** A twinkling four-point star. */
function Spark({ x, y, size = 16, color = GOLD, delay = 0 }: { x: number; y: number; size?: number; color?: string; delay?: number }) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    s.set(withDelay(delay, withRepeat(withSequence(withTiming(0.55, { duration: 900 }), withTiming(1, { duration: 900 })), -1)));
  }, [reduce, s, delay]);
  const style = useAnimatedStyle(() => ({ opacity: 0.5 + s.get() * 0.5, transform: [{ scale: s.get() }, { rotate: `${(1 - s.get()) * 40}deg` }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x, top: y, width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M12 0C12.9 7.2 16.8 11.1 24 12C16.8 12.9 12.9 16.8 12 24C11.1 16.8 7.2 12.9 0 12C7.2 11.1 11.1 7.2 12 0Z" fill={color} />
      </Svg>
    </Animated.View>
  );
}

/** Soft colour glows behind the art. */
export function Aurora({ height = 260 }: { height?: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height }]}>
      <Svg width="100%" height="100%" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <RadialGradient id="a" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#FF8A6B" stopOpacity="0.38" />
            <Stop offset="1" stopColor="#FF8A6B" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="b" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#FF6B6F" stopOpacity="0.28" />
            <Stop offset="1" stopColor="#FF6B6F" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="c" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#F2454B" stopOpacity="0.22" />
            <Stop offset="1" stopColor="#F2454B" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="110" cy="110" r="150" fill="url(#a)" />
        <Circle cx="320" cy="70" r="140" fill="url(#b)" />
        <Circle cx="250" cy="230" r="120" fill="url(#c)" />
      </Svg>
    </View>
  );
}

function Stage({ children, height = 200 }: { children: ReactNode; height?: number }) {
  return (
    <View accessible={false} style={{ height, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 240, height }}>{children}</View>
    </View>
  );
}

/** "Use an email code": an envelope with a code card rising out of it. */
export function CodeArt() {
  const c = useColors();
  return (
    <Stage>
      <Float>
        <Svg width={240} height={200} viewBox="0 0 240 200">
          <Defs>
            <LinearGradient id="env" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={CORAL[0]} />
              <Stop offset="1" stopColor={CORAL[1]} />
            </LinearGradient>
            <LinearGradient id="flap" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFB199" />
              <Stop offset="1" stopColor="#F45A5F" />
            </LinearGradient>
          </Defs>
          <Circle cx="120" cy="104" r="86" fill={c.tintedFill} />
          <Rect x="44" y="82" width="152" height="98" rx="16" fill="url(#env)" />
          <Rect x="64" y="40" width="112" height="82" rx="12" fill="#000" opacity="0.08" transform="translate(0 4)" />
          <Rect x="64" y="40" width="112" height="82" rx="12" fill="#FFFFFF" />
          <Rect x="78" y="52" width="44" height="6" rx="3" fill="#F2454B" opacity="0.25" />
          {Array.from({ length: 6 }, (_, i) => (
            <Rect key={i} x={78 + i * 14.5} y={68} width={11} height={16} rx={3.5} fill="#F2454B" opacity={i < 3 ? 1 : 0.22} />
          ))}
          <Path d="M44 96 L120 142 L196 96 V164 A16 16 0 0 1 180 180 H60 A16 16 0 0 1 44 164 Z" fill="url(#flap)" />
          <Path d="M44 170 L104 128 M196 170 L136 128" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
        </Svg>
      </Float>
      <Spark x={22} y={46} size={18} />
      <Spark x={200} y={30} size={13} color="#F2454B" delay={500} />
      <Spark x={206} y={150} size={11} delay={900} />
    </Stage>
  );
}

/** "Forgot password": a shield with a keyhole, wrapped in a renewing arrow. */
export function KeyArt() {
  const c = useColors();
  return (
    <Stage>
      <Float>
        <Svg width={240} height={200} viewBox="0 0 240 200">
          <Defs>
            <LinearGradient id="sh" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={CORAL[0]} />
              <Stop offset="1" stopColor={CORAL[1]} />
            </LinearGradient>
            <LinearGradient id="ar" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={PLUM[0]} />
              <Stop offset="1" stopColor={PLUM[1]} />
            </LinearGradient>
          </Defs>
          <Circle cx="120" cy="100" r="86" fill={c.tintedFill} />
          <Path d="M184 100 A64 64 0 1 1 158 48" stroke="url(#ar)" strokeWidth="8" strokeLinecap="round" fill="none" />
          <Path d="M150 30 L170 48 L146 58 Z" fill={PLUM[1]} />
          <Path d="M120 50 L158 64 V98 C158 124 142 142 120 152 C98 142 82 124 82 98 V64 Z" fill="url(#sh)" />
          <Path d="M120 58 L150 69 V98 C150 118 138 132 120 141 Z" fill="#FFFFFF" opacity="0.14" />
          <Circle cx="120" cy="92" r="11" fill="#FFFFFF" />
          <Rect x="115" y="98" width="10" height="24" rx="5" fill="#FFFFFF" />
        </Svg>
      </Float>
      <Spark x={30} y={140} size={16} />
      <Spark x={196} y={124} size={12} color="#F2454B" delay={600} />
    </Stage>
  );
}

/** "Check your inbox": an open envelope, a letter, and a fresh badge. */
export function InboxArt() {
  const c = useColors();
  return (
    <Stage height={180}>
      <Float by={5}>
        <Svg width={240} height={180} viewBox="0 0 240 180">
          <Defs>
            <LinearGradient id="ib" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={PLUM[0]} />
              <Stop offset="1" stopColor={PLUM[1]} />
            </LinearGradient>
          </Defs>
          <Circle cx="120" cy="96" r="78" fill={c.tintedFill} />
          <Path d="M52 84 L120 40 L188 84 Z" fill="#7A63F0" />
          <Rect x="70" y="50" width="100" height="78" rx="10" fill="#FFFFFF" />
          <Rect x="84" y="66" width="56" height="7" rx="3.5" fill="#F2454B" opacity="0.3" />
          <Rect x="84" y="80" width="72" height="7" rx="3.5" fill="#F2454B" opacity="0.18" />
          <Rect x="84" y="94" width="40" height="7" rx="3.5" fill="#F2454B" opacity="0.18" />
          <Path d="M52 84 L120 128 L188 84 V150 A12 12 0 0 1 176 162 H64 A12 12 0 0 1 52 150 Z" fill="url(#ib)" />
          <Circle cx="186" cy="56" r="20" fill="#F2454B" />
          <Path d="M177 56 L184 63 L196 50" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      </Float>
      <Spark x={26} y={40} size={15} />
      <Spark x={210} y={128} size={11} color="#9B7BFF" delay={700} />
    </Stage>
  );
}

/** "Two quick things": a shield with a tick and an 18+ tag. */
export function ShieldArt() {
  const c = useColors();
  return (
    <Stage height={180}>
      <Float by={5}>
        <Svg width={240} height={180} viewBox="0 0 240 180">
          <Defs>
            <LinearGradient id="cs" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#4FD39A" />
              <Stop offset="1" stopColor="#D93A40" />
            </LinearGradient>
          </Defs>
          <Circle cx="120" cy="92" r="76" fill={c.tintedFill} />
          <Path d="M120 30 L164 46 V84 C164 114 146 134 120 146 C94 134 76 114 76 84 V46 Z" fill="url(#cs)" />
          <Path d="M100 88 L114 102 L142 72" stroke="#FFFFFF" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <G transform="translate(156 116) rotate(-10)">
            <Rect x="0" y="0" width="48" height="28" rx="14" fill="#F2454B" />
            <SvgText x="24" y="19" fontSize="14" fontWeight="800" fill="#FFFFFF" textAnchor="middle">
              18+
            </SvgText>
          </G>
        </Svg>
      </Float>
      <Spark x={36} y={34} size={15} />
    </Stage>
  );
}

/** "Create an account": your people in rings around the MyAlárinà tile. Real photos, never drawn people. */
export function CirclesArt() {
  const c = useColors();
  const faces = [
    { src: MODELS[0], x: 6, y: 82, s: 48, d: 0 },
    { src: MODELS[3], x: 52, y: 10, s: 42, d: 400 },
    { src: MODELS[6], x: 160, y: 4, s: 46, d: 800 },
    { src: MODELS[9], x: 196, y: 96, s: 42, d: 200 },
    { src: MODELS[4], x: 150, y: 160, s: 40, d: 600 },
    { src: MODELS[1], x: 40, y: 158, s: 38, d: 1000 },
  ];
  return (
    <View accessible={false} style={{ height: 216, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 250, height: 210 }}>
        <Svg width={250} height={210} viewBox="0 0 250 210" style={StyleSheet.absoluteFill}>
          <Circle cx="125" cy="105" r="96" stroke={c.separator} strokeWidth="1.5" strokeDasharray="4 7" fill="none" />
          <Circle cx="125" cy="105" r="62" stroke="#F2454B" strokeOpacity="0.28" strokeWidth="1.5" fill="none" />
          <Circle cx="125" cy="105" r="40" fill={c.tintedFill} />
        </Svg>
        <View style={{ position: 'absolute', left: 125 - 34, top: 105 - 34 }}>
          <BrandTile size={68} />
        </View>
        {faces.map((f, i) => (
          <View key={i} style={{ position: 'absolute', left: f.x, top: f.y }}>
            <Float delay={f.d} by={4} ms={2200 + i * 150}>
              <View style={{ width: f.s, height: f.s, borderRadius: f.s / 2, borderWidth: 3, borderColor: c.surface, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
                <Image source={f.src} style={{ flex: 1 }} contentFit="cover" />
              </View>
            </Float>
          </View>
        ))}
        <Spark x={200} y={40} size={14} />
        <Spark x={16} y={30} size={11} color="#F2454B" delay={500} />
      </View>
    </View>
  );
}

/** Google's "G", for the Continue with Google button. */
export function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4C12.955 4 4 12.955 4 24s8.955 20 20 20s20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <Path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4C16.318 4 9.656 8.337 6.306 14.691z" />
      <Path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <Path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </Svg>
  );
}

/** A ring that empties as the resend countdown runs. */
export function CountdownRing({ left, total, size = 22 }: { left: number; total: number; size?: number }) {
  const c = useColors();
  const r = size / 2 - 2;
  const len = 2 * Math.PI * r;
  const frac = total > 0 ? left / total : 0;
  return (
    <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.fillStrong} strokeWidth={2.5} fill="none" />
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.tint} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeDasharray={`${len} ${len}`} strokeDashoffset={len * (1 - frac)} />
    </Svg>
  );
}
