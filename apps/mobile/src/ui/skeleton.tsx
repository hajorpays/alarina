import { useEffect, type ReactNode } from 'react';
import { ScrollView, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { useScreen } from '@/lib/screen';

/**
 * Skeleton loaders: the shape of the screen in soft grey while it loads, with one gentle pulse
 * for the whole screen (not a spinner, not a shimmer per block).
 */
export type SkeletonKind = 'list' | 'circles' | 'discover' | 'helper' | 'chats' | 'chat' | 'hero' | 'friend' | 'profile' | 'cards' | 'form' | 'people' | 'members' | 'grid' | 'circle' | 'ask' | 'pair' | 'photos' | 'thread';

export function Bone({ w = '100%', h = 14, r = 7, style }: { w?: DimensionValue; h?: DimensionValue; r?: number; style?: StyleProp<ViewStyle> }) {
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

/** The tab title (large title, like `TabHeader`) and its subtitle, below the status bar. */
function TabTitle({ subtitle = true }: { subtitle?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.xl, paddingBottom: space.md, gap: 8 }}>
      <Bone w={160} h={34} r={10} />
      {subtitle ? <Bone w={220} h={13} /> : null}
    </View>
  );
}

/** A pushed screen's own big heading and a line under it. */
function PageTitle({ w = 220 }: { w?: number }) {
  return (
    <View style={{ paddingHorizontal: space.xl, gap: 8, marginBottom: space.lg }}>
      <Bone w={w} h={28} r={9} />
      <Bone w={w + 30} h={12} />
    </View>
  );
}

/** The two- or three-way switch (`Segmented`): a capsule. */
function Switch() {
  return <Bone w="auto" h={44} r={22} style={{ marginHorizontal: space.lg, marginBottom: space.lg }} />;
}

/** A section heading. */
function Heading({ w = 130 }: { w?: number }) {
  return <Bone w={w} h={20} r={8} style={{ marginHorizontal: space.xl, marginTop: space.xl, marginBottom: space.md }} />;
}

/** Two columns of portrait photo cards. */
function PhotoGrid({ ratio, count = 4, button }: { ratio: number; count?: number; button?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingHorizontal: space.lg }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ width: '47.5%', gap: space.sm }}>
          <Bone w="100%" h="auto" r={radius.card - 4} style={{ aspectRatio: ratio }} />
          {button ? <Bone w="100%" h={34} r={17} /> : null}
        </View>
      ))}
    </View>
  );
}

export function Skeleton({ kind = 'list' }: { kind?: SkeletonKind }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useScreen();
  const inline = kind === 'cards';
  const body = (() => {
    switch (kind) {
      case 'circles':
        return (
          <>
            <TabTitle />
            <Switch />
            {[0, 1].map((i) => (
              <Card key={i} style={{ marginHorizontal: space.lg, marginBottom: space.md, padding: 6 }}>
                <Bone h={150} r={radius.card - 6} />
                <View style={{ padding: space.sm, gap: 8 }}>
                  <Bone w="60%" h={18} r={8} />
                  <Bone w="45%" h={12} />
                </View>
              </Card>
            ))}
          </>
        );
      case 'discover': {
        // The deck fills the screen down to the tab bar, as Discover sizes it, with the buttons
        // overlapping its bottom edge.
        const deck = Math.max(380, height - insets.top - 88 - 30 - 84 - 46);
        return (
          <>
            <TabTitle subtitle={false} />
            <Bone w={120} h={12} style={{ marginHorizontal: space.xl, marginBottom: space.sm }} />
            <View style={{ paddingHorizontal: space.lg }}>
              <Bone w={width - space.lg * 2} h={deck} r={radius.hero} />
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.lg, marginTop: -38 }}>
                {[48, 64, 76, 48].map((d, i) => (
                  <View key={i} style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
                    <Bone w={d - 6} h={d - 6} r={(d - 6) / 2} />
                  </View>
                ))}
              </View>
            </View>
          </>
        );
      }
      case 'helper':
        // Discover for someone who helps friends: hello, the friends card, quick actions, circles.
        return (
          <>
            <TabTitle subtitle={false} />
            <View style={{ paddingHorizontal: space.xl, gap: 8, marginBottom: space.xl }}>
              <Bone w={170} h={13} />
              <Bone w={230} h={30} r={10} />
            </View>
            <Card style={{ marginHorizontal: space.lg, padding: space.lg }}>
              <View style={{ flexDirection: 'row' }}>
                {[0, 1, 2, 3].map((i) => (
                  <View key={i} style={{ marginLeft: i ? -12 : 0, borderRadius: 26, borderWidth: 3, borderColor: c.surface }}>
                    <Bone w={46} h={46} r={23} />
                  </View>
                ))}
              </View>
              <Bone w="70%" h={22} r={8} />
              <Bone w="55%" h={12} />
            </Card>
            <Heading />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
              {[0, 1, 2, 3].map((i) => (
                <Bone key={i} w={(width - space.lg * 2 - space.sm) / 2} h={112} r={22} />
              ))}
            </View>
            <Heading />
            <View style={{ flexDirection: 'row', gap: space.md, paddingLeft: space.lg }}>
              <Bone w={236} h={168} r={radius.card} />
              <Bone w={236} h={168} r={radius.card} />
            </View>
          </>
        );
      case 'chats':
        return (
          <>
            <TabTitle subtitle={false} />
            <Bone w="auto" h={46} r={23} style={{ marginHorizontal: space.lg, marginBottom: space.xl }} />
            <Switch />
            <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Row key={i} avatar={58} round={false} />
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
      case 'hero': {
        // A circle's page: the cover fills a bit over half the screen, the page slides up over it.
        const cover = Math.max(380, Math.round(height * 0.56));
        return (
          <>
            <Bone h={cover} r={0} />
            <View style={{ position: 'absolute', left: space.xl, top: cover - 28 - 110, gap: 10 }}>
              <Bone w={240} h={36} r={10} />
              <Bone w={150} h={28} r={14} />
            </View>
            <View style={{ marginTop: -28, paddingTop: space.xl, paddingHorizontal: space.lg, gap: space.md, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, backgroundColor: c.background }}>
              <Bone w="50%" h={20} r={8} />
              <Bone h={54} r={27} />
              <Card>
                <Bone w="70%" h={14} />
                <Bone w="45%" h={12} />
              </Card>
            </View>
          </>
        );
      }
      case 'friend':
        // A friend's page: a short cover, their round photo over its edge, name, then cards.
        return (
          <>
            <Bone h={230 + insets.top} r={0} />
            <View style={{ alignItems: 'center', marginTop: -54, gap: space.sm }}>
              <View style={{ borderRadius: 56, borderWidth: 4, borderColor: c.background }}>
                <Bone w={104} h={104} r={52} />
              </View>
              <Bone w={170} h={26} r={9} />
              <Bone w={130} h={26} r={13} />
            </View>
            <View style={{ paddingHorizontal: space.lg, marginTop: space.xl, gap: space.md }}>
              <Bone h={120} r={radius.card} />
              <Bone h={120} r={radius.card} />
            </View>
          </>
        );
      case 'profile':
        // A full profile: the photo takes most of the screen, then name and details.
        return (
          <>
            <Bone h={Math.round(height * 0.62)} r={0} />
            <View style={{ paddingHorizontal: space.xl, paddingTop: space.xl, gap: space.md }}>
              <Bone w={200} h={30} r={10} />
              <Bone w={140} h={13} />
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
                {[90, 110, 80].map((w, i) => (
                  <Bone key={i} w={w} h={32} r={16} />
                ))}
              </View>
            </View>
          </>
        );
      case 'people':
        // Add a Friend: heading, the two-way switch, then friend rows.
        return (
          <View style={{ paddingTop: space.sm }}>
            <PageTitle w={230} />
            <Switch />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.xl, marginBottom: space.md }}>
              <Bone w={120} h={20} r={8} />
              <Bone w={100} h={30} r={15} />
            </View>
            <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
              {[0, 1, 2, 3, 4].map((i) => (
                <Card key={i} style={{ padding: space.md }}>
                  <Row avatar={52} />
                </Card>
              ))}
            </View>
          </View>
        );
      case 'members':
        // A circle's members: heading with buttons, search, then portrait cards two by two.
        return (
          <View style={{ paddingTop: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, marginBottom: space.lg, gap: space.sm }}>
              <View style={{ flex: 1, gap: 8 }}>
                <Bone w={170} h={30} r={10} />
                <Bone w={110} h={12} />
              </View>
              <Bone w={74} h={36} r={18} />
            </View>
            <Bone w="auto" h={44} r={22} style={{ marginHorizontal: space.lg, marginBottom: space.lg }} />
            <PhotoGrid ratio={0.78} />
          </View>
        );
      case 'grid':
        // People you skipped: heading, then photo cards two by two with a button under each.
        return (
          <View style={{ paddingTop: space.sm }}>
            <PageTitle w={200} />
            <PhotoGrid ratio={0.8} button />
          </View>
        );
      case 'circle':
        // Your circle: the cover card, the members row, then requests.
        return (
          <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
            <Bone h={210} r={radius.card} />
            <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row' }}>
                {[0, 1, 2].map((i) => (
                  <View key={i} style={{ marginLeft: i ? -12 : 0, borderRadius: 24, borderWidth: 3, borderColor: c.surface }}>
                    <Bone w={42} h={42} r={21} />
                  </View>
                ))}
              </View>
              <View style={{ flex: 1, gap: 8 }}>
                <Bone w="60%" h={14} />
                <Bone w="40%" h={11} />
              </View>
            </Card>
            <Bone w={150} h={20} r={8} style={{ marginTop: space.sm }} />
            <Card>
              <Row avatar={52} />
              <Bone h={44} r={22} />
            </Card>
          </View>
        );
      case 'ask':
        // Ask Around: the summary card with its three slots, then the first step's three tiles.
        return (
          <View style={{ paddingHorizontal: space.lg, gap: space.xl, paddingTop: space.sm }}>
            <Card style={{ borderRadius: radius.hero, paddingVertical: space.lg }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' }}>
                {[0, 1, 2].map((i) => (
                  <View key={i} style={{ alignItems: 'center', gap: 8 }}>
                    <Bone w={56} h={56} r={28} />
                    <Bone w={48} h={10} />
                  </View>
                ))}
              </View>
              <Bone w="70%" h={10} style={{ alignSelf: 'center' }} />
            </Card>
            <View style={{ gap: space.md }}>
              <Bone w={190} h={22} r={8} />
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {[0, 1, 2].map((i) => (
                  <Bone key={i} w="auto" h={104} r={24} style={{ flex: 1 }} />
                ))}
              </View>
            </View>
          </View>
        );
      case 'pair':
        // Match Two: the pair card with two round slots, then members to pick from.
        return (
          <View style={{ paddingHorizontal: space.lg, gap: space.lg, paddingTop: space.sm }}>
            <Card style={{ padding: space.lg, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
                <Bone w={84} h={84} r={42} />
                <Bone w={22} h={22} r={11} />
                <Bone w={84} h={84} r={42} />
              </View>
              <Bone w="60%" h={13} />
            </Card>
            <Bone w={160} h={20} r={8} />
            {[0, 1, 2, 3].map((i) => (
              <Row key={i} avatar={52} />
            ))}
          </View>
        );
      case 'photos':
        // Your photos: the main one wide, the rest three to a row.
        return (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
            <Bone w="100%" h="auto" r={radius.card} style={{ aspectRatio: 1.3 }} />
            {[0, 1, 2, 3, 4].map((i) => (
              <Bone key={i} w="31.6%" h="auto" r={radius.lg} style={{ aspectRatio: 0.78 }} />
            ))}
          </View>
        );
      case 'thread':
        // A conversation with the team: bubbles, theirs on the left, yours on the right.
        return (
          <View style={{ paddingHorizontal: space.md, gap: space.sm, paddingTop: space.lg }}>
            {[
              [true, '70%', 58],
              [false, '62%', 76],
              [true, '45%', 40],
              [false, '55%', 40],
            ].map(([mine, w, h], i) => (
              <Bone key={i} w={w as DimensionValue} h={h as number} r={18} style={{ alignSelf: mine ? 'flex-end' : 'flex-start' }} />
            ))}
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
  // Full-screen ones draw their own top (a tab title, or a photo running under the status bar).
  const tab = kind === 'circles' || kind === 'discover' || kind === 'helper' || kind === 'chats' || kind === 'chat' || kind === 'hero' || kind === 'friend' || kind === 'profile';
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
