import { Image } from 'expo-image';
import { ID_CHECK } from '@/lib/config';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Modal, PixelRatio, Pressable, Text as RNText, useWindowDimensions, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  FadeIn,
  FadeInDown,
  FadeOut,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { COVER_IMAGES } from '@/features/circle-ui';

import { Icon, type IconName } from '@/ui/icon';
import { Mascot } from '@/ui/mascot';
import { PHOTOS } from '@/ui/vibe';

/**
 * The welcome screen's phone (ADR 0035, revised): the app's four main screens, drawn in code in
 * the app's own style, each with one privacy moment. Fictional people, bundled model photos.
 * Not a recording, so it is always sharp, always current, and light on the download.
 */

/** Designed at iPhone size (390 × 844 pt), then laid out at the real size: every length goes through z(). */
type Z = (n: number) => number;
const Scale = createContext(1);
function useZ(): Z {
  const k = useContext(Scale);
  return (n: number) => PixelRatio.roundToNearestPixel(n * k);
}

const W = 390;
const H = 844;
const STATUS_H = 54;
const SCENE_MS = 6200;

const BG = '#F6F5F8';
const SURFACE = '#FFFFFF';
const INK = '#111114';
const SOFT = 'rgba(17,17,20,0.55)';
const GREEN = '#1FA56B';

const SCENES: readonly { strong: string; rest: string; badge: { icon: IconName; text: string } }[] = [
  { strong: 'Only people', rest: ' your friends vouch for.', badge: { icon: 'shield', text: 'Vouched' } },
  { strong: 'You decide', rest: ' who sees you, circle by circle.', badge: { icon: 'eyeSlash', text: 'Hidden until you say so' } },
  { strong: 'You both say yes', rest: ' before anyone can talk.', badge: { icon: 'bubble', text: 'Just the two of you' } },
  { strong: 'Private by default.', rest: ' Nobody can search for you.', badge: { icon: 'lock', text: 'Never searchable' } },
];

/** Height of the caption headline (bars, gap, two lines), for the screen's layout maths. */
export const CAPTION_H = 3 + 14 + 28 * 2;

const bezelFor = (w: number) => Math.max(4, w * 0.024);
export function phoneHeightFor(width: number) {
  const bezel = bezelFor(width);
  return (width - bezel * 2) * (H / W) + bezel * 2;
}
export function phoneWidthFor(height: number) {
  return height / (phoneHeightFor(1000) / 1000);
}

export type Demo = ReturnType<typeof useDemo>;

/** Which screen is showing and how far through it we are (0 → 1), shared by the phone and its caption. */
export function useDemo(active = true) {
  const reduce = useReducedMotion();
  // `run` changes on every move, so tapping restarts the current screen's timer too.
  const [{ scene, run }, set] = useState({ scene: 0, run: 0 });
  const progress = useSharedValue(0);
  const go = useCallback((to: number) => set((s) => ({ scene: (to + SCENES.length) % SCENES.length, run: s.run + 1 })), []);
  useEffect(() => {
    if (!active) return;
    progress.set(0);
    progress.set(withTiming(1, { duration: SCENE_MS, easing: Easing.linear }));
    const id = setTimeout(() => go(scene + 1), SCENE_MS);
    return () => {
      clearTimeout(id);
      cancelAnimation(progress);
    };
  }, [scene, run, active, progress, go]);
  return { scene, progress, reduce, go };
}

/** 0 → 1 between two points of the scene's progress. */
function seg(p: number, from: number, to: number) {
  'worklet';
  return interpolate(p, [from, to], [0, 1], Extrapolation.CLAMP);
}

/**
 * The phone. Tap its right side for the next screen and its left side for the one before, like
 * stories; `onExpand` adds a full-screen button on its corner.
 */
export function PhoneDemo({ width: asked, demo, style, onExpand }: { width: number; demo: Demo; style?: StyleProp<ViewStyle>; onExpand?: () => void }) {
  const { scene, progress, reduce, go } = demo;
  // Whole points only, and the phone never moves: anything between pixels is resampled and blurs.
  const bezel = Math.round(bezelFor(asked));
  const screenW = Math.round(asked - bezel * 2);
  const screenH = Math.round(screenW * (H / W));
  const width = screenW + bezel * 2;
  const height = screenH + bezel * 2;
  const radius = Math.round(width * 0.165);
  const scale = screenW / W;

  const p = reduce ? fixed : progress;
  const badge = SCENES[scene].badge;

  return (
    <View style={[{ width, height }, style]}>
      <View style={{ width, height }}>
        {/* Frame: a thin black glass edge inside a slim titanium rim. */}
        <View style={{ width, height, borderRadius: radius, borderCurve: 'continuous', backgroundColor: '#0A0A0C', borderWidth: 1, borderColor: '#4A4A52', overflow: 'hidden' }}>
          <View style={{ position: 'absolute', left: bezel - 1, top: bezel - 1, width: screenW, height: screenH, borderRadius: radius - bezel, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: BG }}>
            <Scale.Provider value={scale}>
              <StatusBar />
              <Animated.View key={scene} entering={reduce ? undefined : FadeIn.duration(450)} exiting={reduce ? undefined : FadeOut.duration(250)} style={{ position: 'absolute', top: STATUS_H * scale, left: 0, width: screenW, height: screenH - STATUS_H * scale }}>
                {scene === 0 ? <DiscoverScreen p={p} /> : scene === 1 ? <CirclesScreen p={p} /> : scene === 2 ? <ChatScreen p={p} /> : <YouScreen p={p} />}
              </Animated.View>
              <TabBar active={scene} />
              {/* Dynamic Island */}
              <View style={{ position: 'absolute', top: 11 * scale, left: ((W - 122) / 2) * scale, width: 122 * scale, height: 36 * scale, borderRadius: 18 * scale, backgroundColor: '#000' }} />
            </Scale.Provider>
          </View>
        </View>
        {/* The privacy point of this screen, popping out past the edge. */}
        <Animated.View
          key={`badge-${scene}`}
          pointerEvents="none"
          entering={reduce ? undefined : FadeIn.delay(700).duration(180)}
          style={{ position: 'absolute', right: -Math.round(width * 0.12), top: Math.round(height * [0.36, 0.35, 0.37, 0.3][scene]!), flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 10, paddingRight: 13, height: 34, borderRadius: 17, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(0,0,0,0.06)' }}
        >
          <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: INK }}>
            <Icon name={badge.icon} size={11} color="#FFFFFF" />
          </View>
          <T size={12.5} weight="800">{badge.text}</T>
        </Animated.View>
        {/* Tap zones: a third back, two thirds forward. */}
        <View style={{ position: 'absolute', left: 0, top: 0, width, height, flexDirection: 'row' }}>
          <Pressable style={{ flex: 1 }} onPress={() => go(scene - 1)} accessibilityRole="button" accessibilityLabel="Previous screen" />
          <Pressable style={{ flex: 2 }} onPress={() => go(scene + 1)} accessibilityRole="button" accessibilityLabel={`Next screen. Showing: ${SCENES[scene].strong}${SCENES[scene].rest}`} />
        </View>
        {onExpand ? (
          <Pressable
            onPress={onExpand}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="See it full screen"
            style={({ pressed }) => ({ position: 'absolute', top: -8, left: -8, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', transform: [{ scale: pressed ? 0.92 : 1 }] })}
          >
            <Icon name="expand" size={15} color={INK} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** With reduced motion, every screen shows its finished state. */
const fixed = { get: () => 1, value: 1 } as unknown as SharedValue<number>;

// ─── Screens: the app's own four tabs, as they really look ─────────────────

const TINT = '#F2454B';
const AMBER = '#E89B1C';
const ON_PHOTO_GREEN = '#30D158';
const SEP = 'rgba(17,17,20,0.1)';
const MORE = {
  manPortrait: require('../../assets/images/photos/man-portrait.jpg') as number,
};

/** The app's large-title tab header. */
function TabHeader({ title, subtitle, trailing }: { title: string; subtitle?: string; trailing?: ReactNode }) {
  const z = useZ();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: z(12), paddingTop: z(8), paddingHorizontal: z(20), paddingBottom: z(12) }}>
      <View style={{ flex: 1 }}>
        <T size={z(34)} weight="800" spacing={0.4}>{title}</T>
        {subtitle ? <T size={z(15)} color={SOFT}>{subtitle}</T> : null}
      </View>
      {trailing}
    </View>
  );
}

/** Frosted chip over a photo. */
function OnPhoto({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const z = useZ();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: z(6), height: z(30), paddingHorizontal: z(11), borderRadius: z(15), backgroundColor: 'rgba(30,30,36,0.32)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' }, style]}>
      {children}
    </View>
  );
}

function GlassButton({ icon }: { icon: IconName }) {
  const z = useZ();
  return (
    <View style={{ width: z(38), height: z(38), borderRadius: z(19), alignItems: 'center', justifyContent: 'center', backgroundColor: SURFACE, borderWidth: 1, borderColor: SEP }}>
      <Icon name={icon} size={z(16)} color={INK} />
    </View>
  );
}

function DiscoverScreen({ p }: { p: SharedValue<number> }) {
  const z = useZ();
  // "Not now" is tapped: the card leaves, the next one rises, and nobody is told.
  const front = useAnimatedStyle(() => {
    const out = seg(p.get(), 0.4, 0.54);
    return { opacity: 1 - out * 0.6, transform: [{ translateX: -out * 460 }, { rotate: `${-out * 16}deg` }] };
  });
  const stamp = useAnimatedStyle(() => {
    const t = p.get();
    const a = seg(t, 0.3, 0.38);
    return { opacity: a, transform: [{ rotate: '14deg' }, { scale: 1.3 - a * 0.3 }] };
  });
  const back = useAnimatedStyle(() => {
    const up = seg(p.get(), 0.42, 0.58);
    return { transform: [{ scale: 0.94 + up * 0.06 }, { translateY: (1 - up) * 14 }] };
  });
  const press = useAnimatedStyle(() => {
    const t = p.get();
    const d = seg(t, 0.32, 0.37) - seg(t, 0.37, 0.42);
    return { transform: [{ scale: 1 - d * 0.12 }] };
  });
  const toast = useAnimatedStyle(() => {
    const t = p.get();
    const a = seg(t, 0.56, 0.64) * (1 - seg(t, 0.93, 0.99));
    return { opacity: a, transform: [{ translateY: (1 - a) * -14 }] };
  });

  const cardH = z(490);
  return (
    <View style={{ flex: 1 }}>
      <TabHeader title="Discover" trailing={<GlassButton icon="list" />} />
      <T size={z(13)} color={SOFT} style={{ paddingHorizontal: z(20), paddingBottom: z(8) }}>Adaeze’s pass · Adaeze’s Singles Circle until Fri</T>
      <View style={{ paddingHorizontal: z(16) }}>
        <View style={{ height: cardH }}>
          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, back]}>
            <SwipeFace photo={PHOTOS.womanLocs} name="Ife, 30" place="Lekki, Lagos" vouch="Vouched by Amara" intention="Something serious" />
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, front]}>
            <SwipeFace photo={PHOTOS.womanSmile} name="Kemi, 29" place="Yaba, Lagos" vouch="Vouched by Adaeze" intention="Marriage-minded" fresh />
            <Animated.View style={[{ position: 'absolute', top: z(64), right: z(22), flexDirection: 'row', alignItems: 'center', gap: z(8), paddingHorizontal: z(14), paddingVertical: z(8), borderRadius: z(12), borderWidth: z(4), borderColor: '#C9CBD3', backgroundColor: 'rgba(0,0,0,0.18)' }, stamp]}>
              <Icon name="close" size={z(22)} color="#C9CBD3" />
              <T size={z(28)} weight="800" color="#C9CBD3" spacing={1.5}>NOT NOW</T>
            </Animated.View>
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', alignSelf: 'center', top: z(18), flexDirection: 'row', alignItems: 'center', gap: z(8), paddingHorizontal: z(16), height: z(44), borderRadius: z(22), backgroundColor: INK }, toast]}>
            <Icon name="lock" size={z(14)} color="#FFFFFF" />
            <T size={z(14.5)} weight="700" color="#FFFFFF">Kemi will never know</T>
          </Animated.View>
        </View>
        {/* The real buttons: they overlap the card's bottom edge. */}
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: z(22), marginTop: z(-34) }}>
          <Labelled label="Not Now"><Animated.View style={press}><Round icon="close" size={z(58)} color={INK} /></Animated.View></Labelled>
          <Labelled label="Interested"><Round icon="heart" size={z(72)} color={TINT} solid /></Labelled>
          <Labelled label="Later"><Round icon="clock" size={z(58)} color={AMBER} /></Labelled>
        </View>
      </View>
    </View>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  const z = useZ();
  return (
    <View style={{ alignItems: 'center', gap: z(4) }}>
      <View style={{ height: z(72), justifyContent: 'center' }}>{children}</View>
      <T size={z(12.5)} weight="700" color={SOFT}>{label}</T>
    </View>
  );
}

function Round({ icon, size, color, solid }: { icon: IconName; size: number; color: string; solid?: boolean }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: solid ? color : SURFACE, borderWidth: solid ? 0 : 1, borderColor: SEP }}>
      <Icon name={icon} size={size * 0.38} color={solid ? '#FFFFFF' : color} />
    </View>
  );
}

/** The Discover card: photo bars, the circle and intention on top, the frosted name box below. */
function SwipeFace({ photo, name, place, vouch, intention, fresh }: { photo: number; name: string; place: string; vouch: string; intention: string; fresh?: boolean }) {
  const z = useZ();
  return (
    <View style={{ flex: 1, borderRadius: z(36), borderCurve: 'continuous', overflow: 'hidden', backgroundColor: INK }}>
      <Image source={photo} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
      <LinearGradient colors={['rgba(0,0,0,0.28)', 'transparent']} locations={[0, 0.22]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.62)']} locations={[0.5, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <View style={{ position: 'absolute', top: z(12), left: z(16), right: z(16), flexDirection: 'row', gap: z(5) }}>
        {[1, 0, 0].map((on, i) => (
          <View key={i} style={{ flex: 1, height: z(3), borderRadius: z(2), backgroundColor: on ? '#FFFFFF' : 'rgba(255,255,255,0.35)' }} />
        ))}
      </View>
      <OnPhoto style={{ position: 'absolute', top: z(26), left: z(16), paddingLeft: z(4) }}>
        <Image source={COVER_IMAGES['lagos-skyline']} style={{ width: z(22), height: z(22), borderRadius: z(11) }} contentFit="cover" />
        <T size={z(13)} weight="700" color="#FFFFFF">Adaeze’s circle</T>
      </OnPhoto>
      <OnPhoto style={{ position: 'absolute', top: z(26), right: z(16) }}>
        <T size={z(13)} weight="700" color="#FFFFFF">{intention}</T>
      </OnPhoto>
      {fresh ? (
        <View style={{ position: 'absolute', top: z(64), left: z(16), height: z(24), paddingHorizontal: z(10), borderRadius: z(12), justifyContent: 'center', backgroundColor: TINT }}>
          <T size={z(11)} weight="800" color="#FFFFFF" spacing={1.2}>NEW</T>
        </View>
      ) : null}
      <View style={{ position: 'absolute', left: z(12), right: z(12), bottom: z(46), flexDirection: 'row', alignItems: 'center', gap: z(12), padding: z(16), paddingRight: z(12), borderRadius: z(24), backgroundColor: 'rgba(30,30,36,0.34)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }}>
        <View style={{ flex: 1, gap: z(4) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6) }}>
            <View style={{ width: z(8), height: z(8), borderRadius: z(4), backgroundColor: ON_PHOTO_GREEN }} />
            <T size={z(13)} weight="600" color="rgba(255,255,255,0.9)">{vouch}</T>
          </View>
          <T size={z(28)} weight="800" color="#FFFFFF">{name}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6) }}>
            <Icon name="location" size={z(13)} color="rgba(255,255,255,0.85)" />
            <T size={z(15)} color="rgba(255,255,255,0.85)">{place}</T>
          </View>
        </View>
        <Icon name="chevronDown" size={z(20)} color="#FFFFFF" />
      </View>
    </View>
  );
}

function CirclesScreen({ p }: { p: SharedValue<number> }) {
  const z = useZ();
  // You decide: the circle shows you only once you turn it on.
  const hidden = useAnimatedStyle(() => ({ opacity: 1 - seg(p.get(), 0.38, 0.44) }));
  const shown = useAnimatedStyle(() => ({ opacity: seg(p.get(), 0.4, 0.46) }));
  const tap = useAnimatedStyle(() => {
    const t = p.get();
    const d = seg(t, 0.3, 0.35) - seg(t, 0.35, 0.4);
    return { transform: [{ scale: 1 - d * 0.1 }] };
  });
  const lead = useAnimatedStyle(() => ({ opacity: seg(p.get(), 0.46, 0.54) }));
  const leadOff = useAnimatedStyle(() => ({ opacity: 1 - seg(p.get(), 0.44, 0.5) }));

  return (
    <View style={{ flex: 1 }}>
      <TabHeader title="Circles" subtitle="Circles of singles, through people you know" trailing={<GlassButton icon="search" />} />
      <View style={{ marginHorizontal: z(16), padding: z(3), borderRadius: z(20), flexDirection: 'row', backgroundColor: 'rgba(17,17,20,0.06)' }}>
        {['Friends', 'Joined', 'My Circle'].map((x, i) => (
          <View key={x} style={{ flex: 1, height: z(34), borderRadius: z(17), alignItems: 'center', justifyContent: 'center', backgroundColor: i === 1 ? SURFACE : 'transparent' }}>
            <T size={z(14)} weight={i === 1 ? '700' : '600'} color={i === 1 ? INK : SOFT}>{x}</T>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(8), paddingHorizontal: z(20), paddingTop: z(18), paddingBottom: z(10) }}>
        <T size={z(20)} weight="800">Your circles</T>
        <T size={z(20)} weight="800" color="rgba(17,17,20,0.3)">1</T>
      </View>

      <View style={{ gap: z(16) }}>
        <View style={{ marginHorizontal: z(16), borderRadius: z(30), borderCurve: 'continuous', backgroundColor: SURFACE, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(17,17,20,0.05)' }}>
          <View style={{ height: z(190) }}>
            <Image source={COVER_IMAGES['lagos-skyline']} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
            <LinearGradient colors={['rgba(0,0,0,0.25)', 'transparent', 'rgba(0,0,0,0.72)']} locations={[0, 0.35, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
            <View style={{ position: 'absolute', top: z(12), left: z(12), right: z(12), flexDirection: 'row', justifyContent: 'space-between' }}>
              <Animated.View style={tap}>
                <View>
                  <Animated.View style={hidden}>
                    <OnPhoto><Icon name="eyeSlash" size={z(12)} color="#FFFFFF" /><T size={z(13)} weight="700" color="#FFFFFF">You’re hidden</T></OnPhoto>
                  </Animated.View>
                  <Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, shown]}>
                    <OnPhoto style={{ backgroundColor: 'rgba(48,209,88,0.85)', borderColor: 'rgba(255,255,255,0.4)' }}><Icon name="eye" size={z(12)} color="#FFFFFF" /><T size={z(13)} weight="700" color="#FFFFFF">You’re shown</T></OnPhoto>
                  </Animated.View>
                </View>
              </Animated.View>
              <OnPhoto><Icon name="personAdd" size={z(12)} color="#FFFFFF" /><T size={z(13)} weight="700" color="#FFFFFF">Bring a friend</T></OnPhoto>
            </View>
            <View style={{ position: 'absolute', left: z(16), right: z(16), bottom: z(12), gap: z(2) }}>
              <T size={z(26)} weight="800" color="#FFFFFF" spacing={-0.5}>Adaeze’s Singles Circle</T>
              <T size={z(15)} weight="600" color="rgba(255,255,255,0.85)">by Adaeze  ·  Lagos  ·  10–20 singles</T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), padding: z(12), paddingLeft: z(16) }}>
            <View style={{ flex: 1, height: z(36) }}>
              <Animated.View style={[{ position: 'absolute', left: 0, right: 0 }, leadOff]}>
                <Lead icon="eyeSlash" tint={SOFT} title="Only you can tell you’re here" sub="Nobody in this circle sees you" />
              </Animated.View>
              <Animated.View style={[{ position: 'absolute', left: 0, right: 0 }, lead]}>
                <Lead icon="heart" tint={TINT} title="Browse everyone" sub="Members Adaeze vouched for" />
              </Animated.View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6), height: z(42), paddingHorizontal: z(16), borderRadius: z(21), backgroundColor: TINT }}>
              <T size={z(15)} weight="700" color="#FFFFFF">Browse</T>
              <Icon name="arrowRight" size={z(13)} color="#FFFFFF" />
            </View>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(8), paddingHorizontal: z(20), paddingTop: z(2) }}>
          <T size={z(20)} weight="800">Your friends’ circles</T>
          <T size={z(20)} weight="800" color="rgba(17,17,20,0.3)">3</T>
        </View>
        <View style={{ flexDirection: 'row', gap: z(12), paddingLeft: z(16), marginTop: z(-6) }}>
          <FriendCircleCard cover={COVER_IMAGES['lagos-sunset']} initial="T" tint="#2C2C2E" name="Sunday Brunch" sub="Tunde’s circle · 10+ singles" pill="Invited you" />
          <FriendCircleCard cover={COVER_IMAGES.books} initial="A" tint="#D9363E" name="Book Club" sub="Amara’s circle · 10+ singles" pill="Visit" quiet />
        </View>
      </View>
    </View>
  );
}

/** A friend's circle in the "Your friends' circles" rail: cover, the friend's avatar on its edge, a pill. */
function FriendCircleCard({ cover, initial, tint, name, sub, pill, quiet }: { cover: number; initial: string; tint: string; name: string; sub: string; pill: string; quiet?: boolean }) {
  const z = useZ();
  return (
    <View style={{ width: z(236), borderRadius: z(26), borderCurve: 'continuous', overflow: 'hidden', backgroundColor: SURFACE, borderWidth: 1, borderColor: 'rgba(17,17,20,0.05)' }}>
      <Image source={cover} style={{ width: '100%', height: z(96) }} contentFit="cover" />
      <View style={{ position: 'absolute', top: z(10), right: z(10), height: z(26), paddingHorizontal: z(11), borderRadius: z(13), justifyContent: 'center', backgroundColor: quiet ? SURFACE : TINT }}>
        <T size={z(12.5)} weight="800" color={quiet ? INK : '#FFFFFF'}>{pill}</T>
      </View>
      <View style={{ position: 'absolute', top: z(74), left: z(12), width: z(42), height: z(42), borderRadius: z(21), borderWidth: z(3), borderColor: SURFACE, alignItems: 'center', justifyContent: 'center', backgroundColor: tint }}>
        <T size={z(17)} weight="800" color="#FFFFFF">{initial}</T>
      </View>
      <View style={{ paddingHorizontal: z(14), paddingTop: z(24), paddingBottom: z(12) }}>
        <T size={z(17)} weight="800">{name}</T>
        <T size={z(13)} color={SOFT}>{sub}</T>
      </View>
    </View>
  );
}

function Lead({ icon, tint, title, sub }: { icon: IconName; tint: string; title: string; sub: string }) {
  const z = useZ();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(12) }}>
      <Icon name={icon} size={z(21)} color={tint} />
      <View style={{ flex: 1 }}>
        <T size={z(15)} weight="800">{title}</T>
        <T size={z(12)} color={SOFT}>{sub}</T>
      </View>
    </View>
  );
}

function ChatScreen({ p }: { p: SharedValue<number> }) {
  const z = useZ();
  // A new match arrives only because you both said yes; chats stay between the two of you.
  const tile = useAnimatedStyle(() => {
    const a = seg(p.get(), 0.12, 0.24);
    return { opacity: a, transform: [{ scale: 0.85 + a * 0.15 }] };
  });
  const row = useAnimatedStyle(() => {
    const a = seg(p.get(), 0.34, 0.44);
    return { opacity: a, transform: [{ translateY: (1 - a) * 20 }] };
  });
  const typing = useAnimatedStyle(() => ({ opacity: seg(p.get(), 0.5, 0.56) * (1 - seg(p.get(), 0.72, 0.76)) }));
  const msg = useAnimatedStyle(() => ({ opacity: seg(p.get(), 0.74, 0.8) }));
  const badge = useAnimatedStyle(() => ({ opacity: seg(p.get(), 0.74, 0.8), transform: [{ scale: 0.6 + seg(p.get(), 0.74, 0.8) * 0.4 }] }));
  const note = useAnimatedStyle(() => ({ opacity: seg(p.get(), 0.6, 0.7) }));

  return (
    <View style={{ flex: 1 }}>
      {/* The slim bar: "…" on the left, a coral + (New chat) on the right, as in the app. */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: z(16), paddingTop: z(2) }}>
        <GlassButton icon="more" />
        <View style={{ width: z(38), height: z(38), borderRadius: z(19), alignItems: 'center', justifyContent: 'center', backgroundColor: TINT }}>
          <Icon name="plus" size={z(17)} color="#FFFFFF" />
        </View>
      </View>
      <T size={z(34)} weight="800" spacing={0.4} style={{ paddingHorizontal: z(20), paddingTop: z(2), paddingBottom: z(10) }}>Chats</T>
      <View style={{ marginHorizontal: z(16), flexDirection: 'row', alignItems: 'center', gap: z(8), height: z(38), paddingHorizontal: z(12), borderRadius: z(12), backgroundColor: 'rgba(118,118,128,0.12)' }}>
        <Icon name="search" size={z(15)} color={SOFT} />
        <T size={z(16)} color="rgba(17,17,20,0.4)">Search</T>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(8), paddingHorizontal: z(20), paddingTop: z(16), paddingBottom: z(10) }}>
        <T size={z(20)} weight="800">New for you</T>
        <T size={z(20)} weight="800" color="rgba(17,17,20,0.3)">1</T>
      </View>
      <View style={{ flexDirection: 'row', gap: z(10), paddingHorizontal: z(16) }}>
        <Animated.View style={[{ width: z(96), height: z(124), borderRadius: z(22), borderCurve: 'continuous', overflow: 'hidden' }, tile]}>
          <Image source={PHOTOS.womanBraids} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
          <LinearGradient colors={['transparent', 'rgba(0,0,0,0.6)']} locations={[0.5, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
          <View style={{ position: 'absolute', top: z(7), left: z(7), flexDirection: 'row', alignItems: 'center', gap: z(4), height: z(22), paddingHorizontal: z(7), borderRadius: z(11), backgroundColor: TINT }}>
            <Icon name="heart" size={z(9)} color="#FFFFFF" />
            <T size={z(10.5)} weight="800" color="#FFFFFF">Mutual</T>
          </View>
          <T size={z(15)} weight="800" color="#FFFFFF" style={{ position: 'absolute', left: z(9), bottom: z(8) }}>Bisi</T>
        </Animated.View>
      </View>

      {/* Filter chips, then flat rows: round photo, name and time, the last message. */}
      <View style={{ flexDirection: 'row', gap: z(8), paddingHorizontal: z(16), paddingTop: z(16), paddingBottom: z(6) }}>
        {['All', 'Unread', 'Favourites', 'Friends'].map((x, i) => (
          <View key={x} style={{ height: z(32), paddingHorizontal: z(13), borderRadius: z(16), alignItems: 'center', justifyContent: 'center', backgroundColor: i === 0 ? 'rgba(242,69,75,0.14)' : 'rgba(118,118,128,0.12)' }}>
            <T size={z(14)} weight={i === 0 ? '700' : '600'} color={i === 0 ? TINT : SOFT}>{x}</T>
          </View>
        ))}
      </View>
      <Animated.View style={row}>
        <ChatRow photo={PHOTOS.womanBraids} name="Bisi" time="now" timeTint>
          <View style={{ height: z(20) }}>
            <Animated.View style={[{ position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: z(6) }, typing]}>
              <T size={z(15)} weight="600" color={TINT}>typing…</T>
            </Animated.View>
            <Animated.View style={[{ position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center' }, msg]}>
              <T size={z(15)} color={SOFT} style={{ flex: 1 }}>Coffee on Saturday?</T>
              <Animated.View style={[{ minWidth: z(20), height: z(20), borderRadius: z(10), paddingHorizontal: z(6), alignItems: 'center', justifyContent: 'center', backgroundColor: TINT }, badge]}>
                <T size={z(12)} weight="800" color="#FFFFFF">1</T>
              </Animated.View>
            </Animated.View>
          </View>
        </ChatRow>
      </Animated.View>
      <ChatRow photo={MORE.manPortrait} name="Seun" time="Sat">
        <T size={z(15)} color={SOFT}>Haha, see you Sunday</T>
      </ChatRow>
      <Animated.View style={[{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: z(6), marginTop: z(10) }, note]}>
        <Icon name="lock" size={z(11)} color={SOFT} />
        <T size={z(12)} weight="600" color={SOFT}>Only the two of you can read a chat</T>
      </Animated.View>
    </View>
  );
}

function ChatRow({ photo, name, time, timeTint, children }: { photo: number; name: string; time: string; timeTint?: boolean; children: ReactNode }) {
  const z = useZ();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), paddingLeft: z(16), paddingTop: z(9) }}>
      <Image source={photo} style={{ width: z(52), height: z(52), borderRadius: z(26) }} contentFit="cover" />
      <View style={{ flex: 1, gap: z(3), paddingRight: z(16), paddingBottom: z(10), borderBottomWidth: 0.5, borderBottomColor: SEP }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T size={z(17)} weight="700" style={{ flex: 1 }}>{name}</T>
          <T size={z(13)} weight={timeTint ? '700' : '400'} color={timeTint ? TINT : SOFT}>{time}</T>
        </View>
        {children}
      </View>
    </View>
  );
}

function YouScreen({ p }: { p: SharedValue<number> }) {
  const z = useZ();
  const chips = ID_CHECK ? ['ID verified', 'Vouched for', 'Intention confirmed'] : ['Vouched for', 'Intention confirmed'];
  const card = useAnimatedStyle(() => {
    const a = seg(p.get(), 0.62, 0.72);
    return { opacity: a, transform: [{ translateY: (1 - a) * 18 }] };
  });
  return (
    <View style={{ flex: 1, paddingTop: z(8) }}>
      <View style={{ marginHorizontal: z(16), height: z(340), borderRadius: z(36), borderCurve: 'continuous', overflow: 'hidden' }}>
        <Image source={PHOTOS.manSmile} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
        <LinearGradient colors={['rgba(0,0,0,0.35)', 'transparent', 'transparent', 'rgba(0,0,0,0.75)']} locations={[0, 0.22, 0.5, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        <View style={{ position: 'absolute', top: z(12), left: z(12), right: z(12), flexDirection: 'row', justifyContent: 'space-between' }}>
          <OnPhoto><View style={{ width: z(8), height: z(8), borderRadius: z(4), backgroundColor: ON_PHOTO_GREEN }} /><T size={z(13)} weight="700" color="#FFFFFF">Active</T></OnPhoto>
          <OnPhoto><Icon name="eye" size={z(13)} color="#FFFFFF" /><T size={z(13)} weight="700" color="#FFFFFF">Preview</T></OnPhoto>
        </View>
        <View style={{ position: 'absolute', left: z(20), right: z(20), bottom: z(20), gap: z(4) }}>
          <T size={z(40)} weight="800" color="#FFFFFF" spacing={-1}>
            Tobi<RNText style={{ fontWeight: '300', fontSize: z(36) }}>  31</RNText>
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6) }}>
            <Icon name="location" size={z(14)} color="rgba(255,255,255,0.9)" />
            <T size={z(16)} weight="600" color="rgba(255,255,255,0.9)">Yaba, Lagos</T>
          </View>
        </View>
      </View>
      <T size={z(12)} color="rgba(17,17,20,0.35)" style={{ textAlign: 'center', marginTop: z(8) }}>Tap to see yourself the way others do</T>

      <View style={{ paddingHorizontal: z(20), paddingTop: z(16), paddingBottom: z(8) }}>
        <T size={z(20)} weight="700">Trust</T>
        <T size={z(13)} color={SOFT}>Shown separately, never as one score.</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: z(8), paddingHorizontal: z(16) }}>
        {chips.map((k, i) => (
          <TrustChip key={k} p={p} at={0.12 + i * 0.12} label={k} />
        ))}
      </View>

      <Animated.View style={[{ marginHorizontal: z(16), marginTop: z(14), flexDirection: 'row', alignItems: 'center', gap: z(12), padding: z(12), paddingRight: z(16), borderRadius: z(26), borderCurve: 'continuous', backgroundColor: SURFACE }, card]}>
        <Mascot name="Phebe" size={z(52)} still />
        <View style={{ flex: 1, gap: z(2) }}>
          <T size={z(11.5)} weight="700" color={SOFT} spacing={0.8} style={{ textTransform: 'uppercase' }}>Phebe says</T>
          <T size={z(15)} weight="600">Nobody can search for you here. Only your circles see you.</T>
        </View>
        <Icon name="quote" size={z(18)} color="rgba(17,17,20,0.3)" />
      </Animated.View>
    </View>
  );
}

function TrustChip({ p, at, label }: { p: SharedValue<number>; at: number; label: string }) {
  const z = useZ();
  const s = useAnimatedStyle(() => {
    const a = seg(p.get(), at, at + 0.08);
    return { opacity: a, transform: [{ scale: 0.8 + a * 0.2 }] };
  });
  return (
    <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: z(6), height: z(34), paddingHorizontal: z(12), borderRadius: z(17), backgroundColor: 'rgba(34,181,115,0.12)' }, s]}>
      <Icon name="checkCircle" size={z(14)} color={GREEN} />
      <T size={z(14)} weight="700" color={GREEN}>{label}</T>
    </Animated.View>
  );
}

// ─── Chrome ───────────────────────────────────────────────────────────────

const TABS: { icon: IconName; label: string }[] = [
  { icon: 'heart', label: 'Discover' },
  { icon: 'introductions', label: 'Circles' },
  { icon: 'messages', label: 'Chats' },
  { icon: 'profile', label: 'You' },
];

/** The floating tab bar, with the current screen picked out. */
function TabBar({ active }: { active: number }) {
  const z = useZ();
  return (
    <View style={{ position: 'absolute', left: z(22), right: z(22), bottom: z(26), height: z(64), borderRadius: z(32), flexDirection: 'row', alignItems: 'center', paddingHorizontal: z(6), backgroundColor: 'rgba(255,255,255,0.94)', borderWidth: 1, borderColor: 'rgba(17,17,20,0.06)' }}>
      {TABS.map((t, i) => (
        <View key={t.label} style={{ flex: 1, height: z(52), borderRadius: z(26), alignItems: 'center', justifyContent: 'center', gap: z(2), backgroundColor: i === active ? 'rgba(17,17,20,0.07)' : 'transparent' }}>
          <Icon name={t.icon} size={z(20)} color={i === active ? TINT : 'rgba(17,17,20,0.45)'} />
          <T size={z(10.5)} weight={i === active ? '700' : '600'} color={i === active ? TINT : 'rgba(17,17,20,0.45)'}>{t.label}</T>
        </View>
      ))}
    </View>
  );
}

/** Fixed-size text: the phone is a picture, so it ignores the reader's text size. */
function T({ children, size, weight = '400', color = INK, family, spacing, style }: { children: ReactNode; size: number; weight?: TextStyle['fontWeight']; color?: string; family?: string; spacing?: number; style?: StyleProp<TextStyle> }) {
  const k = useContext(Scale);
  return (
    <RNText allowFontScaling={false} numberOfLines={3} style={[{ fontSize: size, lineHeight: Math.round(size * 1.25), fontWeight: weight, color, fontFamily: family, letterSpacing: spacing === undefined ? undefined : spacing * k }, style]}>
      {children}
    </RNText>
  );
}

/** 9:41, signal, Wi-Fi and a full battery, in black like iOS in light mode. */
function StatusBar() {
  const z = useZ();
  return (
    <View style={{ height: z(STATUS_H), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: z(30), paddingTop: z(6) }}>
      <RNText allowFontScaling={false} style={{ fontSize: z(16), fontWeight: '700', color: '#000', letterSpacing: -0.3, width: z(70), textAlign: 'center' }}>
        9:41
      </RNText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(5) }}>
        <Svg width={z(18)} height={z(12)} viewBox="0 0 18 12">
          <Rect x="0" y="8" width="3" height="4" rx="1" fill="#000" />
          <Rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="#000" />
          <Rect x="10" y="3" width="3" height="9" rx="1" fill="#000" />
          <Rect x="15" y="0" width="3" height="12" rx="1" fill="#000" />
        </Svg>
        <Svg width={z(16)} height={z(12)} viewBox="0 0 16 12">
          <Path d="M8 11.5 10.4 8.9a3.4 3.4 0 0 0-4.8 0Z" fill="#000" />
          <Path d="M3.6 6.9a6.2 6.2 0 0 1 8.8 0l1.4-1.5a8.3 8.3 0 0 0-11.6 0Z" fill="#000" />
          <Path d="M.7 3.8a10.4 10.4 0 0 1 14.6 0L16 3A11.4 11.4 0 0 0 0 3Z" fill="#000" />
        </Svg>
        <Svg width={z(27)} height={z(13)} viewBox="0 0 27 13">
          <Rect x="0.5" y="0.5" width="23" height="12" rx="3.6" stroke="#000" strokeOpacity={0.4} fill="none" />
          <Rect x="2" y="2" width="20" height="9" rx="2.2" fill="#000" />
          <Path d="M25 4.5v4a2.2 2.2 0 0 0 0-4Z" fill="#000" fillOpacity={0.45} />
        </Svg>
      </View>
    </View>
  );
}

/**
 * The welcome headline, in step with the phone: what the person is watching, said to them.
 * Story bars on top; the key words bright, the rest quiet. Flat, no colour.
 */
export function DemoCaption({ demo }: { demo: Demo }) {
  const { scene, progress, reduce } = demo;
  const s = SCENES[scene];
  return (
    <View style={{ height: CAPTION_H, gap: 14 }} accessibilityRole="header" accessibilityLabel={s.strong + s.rest}>
      <View style={{ flexDirection: 'row', gap: 5 }}>
        {SCENES.map((_, i) => (
          <Bar key={i} state={i < scene ? 'done' : i === scene ? 'now' : 'next'} progress={progress} />
        ))}
      </View>
      <Animated.View key={scene} entering={reduce ? undefined : FadeInDown.duration(420)}>
        <RNText maxFontSizeMultiplier={1.15} numberOfLines={2} adjustsFontSizeToFit style={{ fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4, color: '#8A8A92' }}>
          <RNText style={{ color: '#FFFFFF' }}>{s.strong}</RNText>
          {s.rest}
        </RNText>
      </Animated.View>
    </View>
  );
}

function Bar({ state, progress }: { state: 'done' | 'now' | 'next'; progress: SharedValue<number> }) {
  const fill = useAnimatedStyle(() => ({ width: `${(state === 'done' ? 1 : state === 'now' ? progress.get() : 0) * 100}%` }));
  return (
    <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'hidden' }}>
      <Animated.View style={[{ height: 3, borderRadius: 2, backgroundColor: '#FFFFFF' }, fill]} />
    </View>
  );
}

/** The same tour, as big as the screen allows, with its caption. Taps work the same way. */
export function DemoFullScreen({ demo, visible, onClose }: { demo: Demo; visible: boolean; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const room = height - insets.top - insets.bottom - 64 - CAPTION_H - 40;
  const phoneW = Math.floor(Math.min(width - 56, phoneWidthFor(room)));
  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#0B0B0E', paddingTop: insets.top, paddingBottom: insets.bottom + 16 }}>
        <View style={{ height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 20 }}>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)', opacity: pressed ? 0.7 : 1 })}
          >
            <Icon name="close" size={16} color="#FFFFFF" />
          </Pressable>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <PhoneDemo width={phoneW} demo={demo} />
        </View>
        <View style={{ paddingHorizontal: 24, paddingTop: 24 }}>
          <DemoCaption demo={demo} />
        </View>
      </View>
    </Modal>
  );
}
