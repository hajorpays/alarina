import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { mediaLibrary } from '@/lib/native';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { scheduleOnRN } from 'react-native-worklets';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { Stickers } from './sticker-picker';
import type { StickerKey } from '@alarina/shared';

export interface AttachOption {
  key: string;
  icon: IconName;
  label: string;
  onPress: () => void;
}

/** A photo or video from the phone's library, as the strip shows it. */
export interface RecentItem {
  id: string;
  uri: string;
  video: boolean;
  /** Seconds, for videos. */
  duration: number;
  width: number;
  height: number;
}

export type PanelMode = 'attach' | 'stickers' | null;

const RECENT = 24;
/** The same feel as the keyboard sliding: quick, then settling. */
const SLIDE = { duration: 260, easing: Easing.out(Easing.cubic) };

/** The newest photos and videos, once the person allows it. Nothing is read or sent until they tap one. */
function useRecent(active: boolean): RecentItem[] {
  const [items, setItems] = useState<RecentItem[]>([]);
  useEffect(() => {
    const lib = mediaLibrary;
    if (!active || !lib) return;
    let live = true;
    void (async () => {
      try {
        let perm = await lib.getPermissionsAsync(false, ['photo', 'video']);
        if (!perm.granted && perm.canAskAgain) perm = await lib.requestPermissionsAsync(false, ['photo', 'video']);
        if (!perm.granted) return;
        const page = await lib.getAssetsAsync({ first: RECENT, sortBy: [[lib.SortBy.creationTime, false]], mediaType: [lib.MediaType.photo, lib.MediaType.video] });
        if (live) setItems(page.assets.map((a) => ({ id: a.id, uri: a.uri, video: a.mediaType === lib.MediaType.video, duration: a.duration, width: a.width, height: a.height })));
      } catch {
        // No strip; Photos below still opens the whole library.
      }
    })();
    return () => {
      live = false;
    };
  }, [active]);
  return items;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function RecentTile({ r, index, onPress }: { r: RecentItem; index: number; onPress: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const press = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View entering={reduce ? undefined : FadeIn.delay(Math.min(index, 8) * 30).duration(220)} style={press}>
      <Pressable
        onPress={onPress}
        onPressIn={() => scale.set(withTiming(0.95, { duration: 90 }))}
        onPressOut={() => scale.set(withTiming(1, { duration: 160 }))}
        accessibilityRole="button"
        accessibilityLabel={r.video ? `Send this video, ${clock(r.duration)}` : 'Send this photo'}
        style={{ width: 92, height: 122, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fill }}
      >
        <Image source={{ uri: r.uri }} style={{ flex: 1 }} contentFit="cover" recyclingKey={r.id} transition={160} />
        {r.video ? (
          <View style={{ position: 'absolute', left: 6, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Icon name="play" size={11} color="#FFFFFF" />
            <Text variant="caption2" weight="700" style={{ color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>
              {clock(r.duration)}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/**
 * What sits where the keyboard goes in a chat, as in any familiar messaging app: the + panel (your
 * latest photos and videos in one row, then Photos, Camera and Stickers) or our stickers. It slides
 * up at the keyboard's own height, so moving between keyboard, + and stickers never jumps, and no
 * dark layer covers the chat. Only what the app really supports; no location, contacts or files
 * (ADR 0052, 0057). Bare icons, no coloured discs.
 */
export function ChatPanel({
  mode,
  height,
  options,
  onRecent,
  onSticker,
  onExpand,
}: {
  mode: PanelMode;
  /** The keyboard's last height, so the swap is seamless. */
  height: number;
  options: AttachOption[];
  onRecent?: (item: RecentItem) => void;
  onSticker: (key: StickerKey) => void;
  /** Drag the + panel up for the whole photo library. */
  onExpand?: () => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  // Keep showing what was open while it slides away.
  const [shown, setShown] = useState<PanelMode>(mode);
  if (mode && mode !== shown) setShown(mode);
  const recent = useRecent(shown === 'attach' && !!onRecent);
  const h = useSharedValue(0);
  useEffect(() => {
    h.set(reduce ? (mode ? height : 0) : withTiming(mode ? height : 0, SLIDE));
  }, [mode, height, reduce, h]);
  const slide = useAnimatedStyle(() => ({ height: h.get() }));
  // An upward drag on the + panel opens the full gallery.
  const lift = usePanGesture({
    enabled: shown === 'attach' && !!onExpand,
    activeOffsetY: -12,
    failOffsetX: [-14, 14],
    onDeactivate: (e) => {
      'worklet';
      if (onExpand && (e.translationY < -40 || e.velocityY < -600)) scheduleOnRN(onExpand);
    },
  });

  return (
    <Animated.View style={[{ overflow: 'hidden' }, slide]}>
      <View style={{ height, paddingTop: space.md }}>
        {shown === 'stickers' ? (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: space.xl }} showsVerticalScrollIndicator={false}>
            <Stickers onPick={onSticker} />
          </ScrollView>
        ) : shown === 'attach' ? (
          <GestureDetector gesture={lift}>
          <View style={{ gap: space.lg, flex: 1 }}>
            {onExpand ? <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: c.fillStrong, marginTop: -6 }} /> : null}
            {recent.length && onRecent ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.md, gap: 6 }}>
                {recent.map((r, i) => (
                  <RecentTile key={r.id} r={r} index={i} onPress={() => onRecent(r)} />
                ))}
              </ScrollView>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg, paddingHorizontal: space.sm }}>
              {options.map((o) => (
                <Pressable
                  key={o.key}
                  onPress={() => {
                    haptic.tap();
                    o.onPress();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={o.label}
                  style={({ pressed }) => ({ width: '25%', alignItems: 'center', gap: 8, opacity: pressed ? 0.55 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] })}
                >
                  <View style={{ height: 34, justifyContent: 'center' }}>
                    <Icon name={o.icon} size={28} color={c.tint} />
                  </View>
                  <Text variant="footnote" weight="600" color="secondaryLabel">
                    {o.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          </GestureDetector>
        ) : null}
      </View>
    </Animated.View>
  );
}
