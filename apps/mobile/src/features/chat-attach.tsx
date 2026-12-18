import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { STICKERS, type StickerKey } from '@alarina/shared';
import { mediaLibrary } from '@/lib/native';
import { prefs } from '@/lib/storage';
import { space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { Glass } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

export interface AttachOption {
  key: string;
  icon: IconName;
  label: string;
  onPress: () => void;
}

/** A photo or video from the phone's library, as the panel shows it. */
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

const RECENT = 40;
/** The same feel as the keyboard sliding: quick, then settling. */
const SLIDE = { duration: 260, easing: Easing.out(Easing.cubic) };
/** The card floats inside the panel, its corners following the phone's. */
const INSET = 8;
const CARD_RADIUS = 38;
const COLS = 4;
const GAP = 2;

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
        // No grid; Photos above still opens the whole library.
      }
    })();
    return () => {
      live = false;
    };
  }, [active]);
  return items;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function RecentTile({ r, size, index, onPress }: { r: RecentItem; size: number; index: number; onPress: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const press = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View entering={reduce ? undefined : FadeIn.delay(Math.min(index, 12) * 25).duration(220)} style={press}>
      <Pressable
        onPress={onPress}
        onPressIn={() => scale.set(withTiming(0.95, { duration: 90 }))}
        onPressOut={() => scale.set(withTiming(1, { duration: 160 }))}
        accessibilityRole="button"
        accessibilityLabel={r.video ? `Send this video, ${clock(r.duration)}` : 'Send this photo'}
        style={{ width: size, height: size, backgroundColor: c.fill }}
      >
        <Image source={{ uri: r.uri }} style={{ flex: 1 }} contentFit="cover" recyclingKey={r.id} transition={160} />
        {r.video ? (
          <Text variant="caption1" weight="700" style={{ position: 'absolute', left: 7, bottom: 5, color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>
            {clock(r.duration)}
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/**
 * One of the + options: its icon on a plain white (dark: soft grey) capsule, the name under it,
 * as WhatsApp. A neutral key shape, not a coloured disc (docs/brand.md › Icons).
 */
function OptionButton({ o }: { o: AttachOption }) {
  const c = useColors();
  const dark = useIsDark();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        o.onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={o.label}
      style={({ pressed }) => ({ width: `${100 / COLS}%`, alignItems: 'center', gap: 6, transform: [{ scale: pressed ? 0.92 : 1 }] })}
    >
      {({ pressed }) => (
        <>
          <View style={{ width: 68, height: 48, borderRadius: 24, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.fillStrong : dark ? c.fill : '#FFFFFF' }}>
            <Icon name={o.icon} size={25} color={c.tint} />
          </View>
          <Text variant="footnote" weight="500">
            {o.label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

// ─── Stickers ───────────────────────────────────────────────────────────────

/** Our own stickers in a few trays, with the ones you sent last first (as WhatsApp's bottom row). */
const TRAYS: { key: string; glyph: string; label: string; keys: StickerKey[] }[] = [
  { key: 'faces', glyph: '😊', label: 'Faces', keys: ['smitten', 'laugh', 'blush', 'wink', 'cool', 'hug', 'think', 'wow', 'shy'] },
  { key: 'hands', glyph: '👋', label: 'Hands', keys: ['wave', 'thumbs', 'clap', 'pray'] },
  { key: 'love', glyph: '❤️', label: 'Love', keys: ['heart', 'rose', 'fire', 'hundred'] },
  { key: 'things', glyph: '✨', label: 'Things', keys: ['sparkles', 'party', 'sun', 'moon', 'coffee', 'food', 'music'] },
];
const RECENT_STICKERS = 'chat.recentStickers';

function useRecentStickers(): [StickerKey[], (k: StickerKey) => void] {
  const [recent, setRecent] = useState<StickerKey[]>([]);
  useEffect(() => {
    void prefs
      .get(RECENT_STICKERS)
      .then((v) => setRecent((v ? (JSON.parse(v) as string[]) : []).filter((k): k is StickerKey => k in STICKERS)))
      .catch(() => undefined);
  }, []);
  const note = (k: StickerKey) => {
    setRecent((r) => {
      const next = [k, ...r.filter((x) => x !== k)].slice(0, 12);
      void prefs.set(RECENT_STICKERS, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  };
  return [recent, note];
}

function StickerTray({ onPick }: { onPick: (key: StickerKey) => void }) {
  const c = useColors();
  const [recent, note] = useRecentStickers();
  const [tray, setTray] = useState<string | null>(null);
  const current = tray ?? (recent.length ? 'recent' : 'faces');
  const keys = current === 'recent' ? recent : (TRAYS.find((t) => t.key === current)?.keys ?? []);
  const tabs: { key: string; glyph?: string; icon?: IconName; label: string }[] = [
    ...(recent.length ? [{ key: 'recent', icon: 'clockLine' as IconName, label: 'Recent' }] : []),
    ...TRAYS.map((t) => ({ key: t.key, glyph: t.glyph, label: t.label })),
  ];
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.sm, paddingBottom: space.md }} showsVerticalScrollIndicator={false}>
        {keys.map((k) => (
          <Pressable
            key={k}
            onPress={() => {
              haptic.impact();
              note(k);
              onPick(k);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Send sticker ${STICKERS[k]}`}
            style={({ pressed }) => ({ width: '20%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: pressed ? c.fill : 'transparent', transform: [{ scale: pressed ? 0.88 : 1 }] })}
          >
            <Text style={{ fontSize: 44, lineHeight: 54 }}>{STICKERS[k]}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {/* The trays, along the bottom. */}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.lg, paddingTop: 4, paddingBottom: space.md }}>
        {tabs.map((t) => {
          const on = t.key === current;
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                haptic.tap();
                setTray(t.key);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t.label}
              style={{ width: 42, height: 42, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.fillStrong : 'transparent' }}
            >
              {t.icon ? <Icon name={t.icon} size={22} color={on ? c.label : c.secondaryLabel} /> : <Text style={{ fontSize: 24, lineHeight: 30 }}>{t.glyph}</Text>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * What sits where the keyboard goes in a chat, as WhatsApp does it: a floating glass card with a
 * grabber. The + card shows the options in soft capsules, then your latest photos and videos in a
 * grid (drag the top up for the whole library). The sticker card shows our own stickers with their
 * trays along the bottom. It slides up at the keyboard's own height, so moving between keyboard,
 * + and stickers never jumps. Only what the app really supports (ADR 0052, 0067): no location,
 * contacts or files.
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
  /** Drag the + card up for the whole photo library. */
  onExpand?: () => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const { width } = useWindowDimensions();
  // Keep showing what was open while it slides away.
  const [shown, setShown] = useState<PanelMode>(mode);
  if (mode && mode !== shown) setShown(mode);
  const recent = useRecent(shown === 'attach' && !!onRecent);
  const h = useSharedValue(0);
  useEffect(() => {
    h.set(reduce ? (mode ? height : 0) : withTiming(mode ? height : 0, SLIDE));
  }, [mode, height, reduce, h]);
  const slide = useAnimatedStyle(() => ({ height: h.get() }));
  // An upward drag on the + card's top opens the full library.
  const lift = usePanGesture({
    enabled: shown === 'attach' && !!onExpand,
    activeOffsetY: -10,
    failOffsetX: [-14, 14],
    onDeactivate: (e) => {
      'worklet';
      if (onExpand && (e.translationY < -36 || e.velocityY < -600)) scheduleOnRN(onExpand);
    },
  });
  const tile = Math.floor((width - INSET * 2 - GAP * (COLS - 1)) / COLS);

  return (
    <Animated.View style={[{ overflow: 'hidden' }, slide]}>
      <View style={{ height, paddingHorizontal: INSET, paddingTop: 4, paddingBottom: INSET }}>
        <Glass style={{ flex: 1, borderRadius: CARD_RADIUS, overflow: 'hidden' }}>
          {shown ? (
            <GestureDetector gesture={lift}>
              <View style={{ alignItems: 'center', paddingTop: 8, paddingBottom: shown === 'attach' ? 12 : 6 }}>
                <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: c.fillStrong }} />
                {shown === 'attach' ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md, alignSelf: 'stretch', paddingTop: space.md, paddingHorizontal: space.xs }}>
                    {options.map((o) => (
                      <OptionButton key={o.key} o={o} />
                    ))}
                  </View>
                ) : null}
              </View>
            </GestureDetector>
          ) : null}
          {shown === 'stickers' ? (
            <StickerTray onPick={onSticker} />
          ) : shown === 'attach' && recent.length && onRecent ? (
            <FlatList
              data={recent}
              keyExtractor={(r) => r.id}
              numColumns={COLS}
              columnWrapperStyle={{ gap: GAP }}
              contentContainerStyle={{ gap: GAP, paddingBottom: CARD_RADIUS / 2 }}
              showsVerticalScrollIndicator={false}
              renderItem={({ item, index }) => <RecentTile r={item} size={tile} index={index} onPress={() => onRecent(item)} />}
            />
          ) : null}
        </Glass>
      </View>
    </Animated.View>
  );
}
