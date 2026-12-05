import { useEffect, type ReactNode } from 'react';
import { ScrollView, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';

/**
 * Skeleton loaders: the shape of the screen in soft grey while it loads, with one gentle pulse
 * for the whole screen (not a spinner, not a shimmer per block).
 */
export type SkeletonKind = 'list' | 'circles' | 'discover' | 'chats' | 'chat' | 'hero' | 'cards' | 'form' | 'people' | 'profile';

export function Bone({ w = '100%', h = 14, r = 7, style }: { w?: DimensionValue; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const dark = useIsDark();
  return <View style={[{ width: w, height: h, borderRadius: r, borderCurve: 'continuous', backgroundColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(17,17,20,0.07)' }, style]} />;
}

function Pulse({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const o = useSharedValue(1);
  useEffect(() => {
    o.value = withRepeat(withTiming(0.5, { duration: 850, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View style={[style, anim]} accessibilityRole="progressbar" accessibilityLabel="Loading">
      {children}
    </Animated.View>
  );
}

function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.card, borderCurve: 'continuous', padding: space.md, gap: space.md }, style]}>{children}</View>;
}

function Row({ avatar = 48, round = true }: { avatar?: number; round?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Bone w={avatar} h={avatar} r={round ? avatar / 2 : radius.lg} />
      <View style={{ flex: 1, gap: 8 }}>
        <Bone w="55%" h={14} />
        <Bone w="80%" h={11} />
      </View>
    </View>
  );
}

function ChatHeader() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: 'absolute', top: insets.top + space.sm, left: space.md, right: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Bone w={40} h={40} r={20} />
      <Bone w={40} h={40} r={20} />
      <View style={{ gap: 6 }}>
        <Bone w={110} h={14} />
        <Bone w={60} h={10} />
      </View>
    </View>
  );
}

/** Tab title + subtitle placeholder, below the status bar. */
function TabTitle() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + space.md, paddingHorizontal: space.xl, paddingBottom: space.lg, gap: 8 }}>
      <Bone w={150} h={30} r={9} />
      <Bone w={190} h={12} />
    </View>
  );
}

export function Skeleton({ kind = 'list' }: { kind?: SkeletonKind }) {
  const c = useColors();
  const inline = kind === 'cards' || kind === 'profile';
  const body = (() => {
    switch (kind) {
      case 'circles':
        return (
          <>
            <TabTitle />
            <Bone w="auto" h={40} r={20} style={{ marginHorizontal: space.lg, marginBottom: space.lg }} />
            {[0, 1].map((i) => (
              <Card key={i} style={{ marginHorizontal: space.lg, marginBottom: space.md, padding: 6 }}>
                <Bone h={140} r={radius.card - 6} />
                <View style={{ padding: space.sm, gap: 8 }}>
                  <Bone w="60%" h={18} r={8} />
                  <Bone w="45%" h={12} />
                  <Bone h={44} r={radius.lg} style={{ marginTop: 6 }} />
                </View>
              </Card>
            ))}
          </>
        );
      case 'discover':
        return (
          <>
            <TabTitle />
            <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, marginBottom: space.md }}>
              {[150, 170, 140].map((w, i) => (
                <Bone key={i} w={w} h={54} r={27} />
              ))}
            </View>
            <View style={{ paddingHorizontal: space.lg }}>
              <Bone h={460} r={radius.card} />
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.xxl, paddingTop: space.lg }}>
                {[64, 64, 64].map((s, i) => (
                  <Bone key={i} w={s} h={s} r={s / 2} />
                ))}
              </View>
            </View>
          </>
        );
      case 'chats':
        return (
          <>
            <TabTitle />
            <Bone w="auto" h={40} r={12} style={{ marginHorizontal: space.lg, marginBottom: space.lg }} />
            <View style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, marginBottom: space.lg }}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={{ alignItems: 'center', gap: 6 }}>
                  <Bone w={64} h={64} r={32} />
                  <Bone w={44} h={10} />
                </View>
              ))}
            </View>
            <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
              {[0, 1, 2, 3, 4].map((i) => (
                <Row key={i} avatar={54} />
              ))}
            </View>
          </>
        );
      case 'chat':
        return (
          <View style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: space.md, paddingBottom: 120, gap: space.sm, backgroundColor: c.chatWall }}>
            <ChatHeader />
            {[
              [true, '62%', 40],
              [false, '48%', 40],
              [false, '70%', 58],
              [true, '40%', 40],
              [true, '66%', 58],
              [false, '52%', 40],
            ].map(([mine, w, h], i) => (
              <Bone key={i} w={w as DimensionValue} h={h as number} r={18} style={{ alignSelf: mine ? 'flex-end' : 'flex-start' }} />
            ))}
          </View>
        );
      case 'hero':
        return (
          <>
            <Bone h={340} r={0} />
            <Card style={{ marginHorizontal: space.lg, marginTop: -60, padding: space.lg }}>
              <Bone w="65%" h={24} r={9} />
              <Bone w="40%" h={12} />
              <Bone h={12} />
              <Bone w="85%" h={12} />
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: 4 }}>
                {[0, 1, 2].map((i) => (
                  <Bone key={i} w="auto" h={58} r={radius.lg} style={{ flex: 1 }} />
                ))}
              </View>
            </Card>
          </>
        );
      case 'people':
        return (
          <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
            <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
              <Bone w={96} h={96} r={48} />
              <Bone w={140} h={20} r={8} />
              <Bone w={200} h={12} />
            </Card>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              {[0, 1, 2, 3].map((i) => (
                <Bone key={i} w="47%" h={220} r={radius.card - 4} />
              ))}
            </View>
          </View>
        );
      case 'profile':
        return (
          <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Bone key={i} w="31.5%" h={150} r={radius.lg} />
              ))}
            </View>
            <Card>
              {[0, 1, 2].map((i) => (
                <Bone key={i} w={i === 1 ? '50%' : '70%'} h={14} />
              ))}
            </Card>
          </View>
        );
      case 'cards':
        return (
          <View style={{ paddingHorizontal: space.lg, gap: space.sm, paddingTop: space.lg }}>
            {[0, 1, 2, 3].map((i) => (
              <Card key={i} style={{ padding: space.sm }}>
                <Row avatar={76} round={false} />
              </Card>
            ))}
          </View>
        );
      case 'form':
        return (
          <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
            <Bone w="70%" h={28} r={9} />
            <Bone w="90%" h={12} />
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ gap: 8 }}>
                <Bone w={110} h={11} />
                <Bone h={50} r={radius.lg} />
              </View>
            ))}
            <Bone h={52} r={26} style={{ marginTop: space.md }} />
          </View>
        );
      default:
        return (
          <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
            {[3, 2].map((n, g) => (
              <View key={g} style={{ gap: space.sm }}>
                <Bone w={120} h={11} style={{ marginLeft: space.sm }} />
                <Card>
                  {Array.from({ length: n }).map((_, i) => (
                    <Row key={i} avatar={36} round={false} />
                  ))}
                </Card>
              </View>
            ))}
          </View>
        );
    }
  })();

  if (inline) return <Pulse>{body}</Pulse>;
  const tab = kind === 'circles' || kind === 'discover' || kind === 'chats' || kind === 'chat' || kind === 'hero';
  if (tab) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <Pulse style={{ flex: 1 }}>{body}</Pulse>
      </View>
    );
  }
  // The scroll view must be the screen's outermost view: only then does iOS push it below a
  // see-through header, exactly where the real screen's content will land.
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" scrollEnabled={false} style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ paddingTop: space.md }}>
      <Pulse>{body}</Pulse>
    </ScrollView>
  );
}
