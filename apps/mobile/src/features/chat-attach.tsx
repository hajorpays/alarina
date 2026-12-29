import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Linking, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { STICKERS, type StickerKey } from '@alarina/shared';
import { mediaLibrary } from '@/lib/native';
import { prefs } from '@/lib/storage';
import { space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, GlassButton } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

export interface AttachOption {
  key: string;
  icon: IconName;
  label: string;
  /** The icon's own colour on its white capsule (as WhatsApp's options). */
  color?: string;
  onPress: () => void;
}

/** A photo or video from the phone's library, as the sheet shows it. */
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

/** An album as the Albums tab lists it, with its newest photo as the cover. */
interface AlbumRow {
  id: string;
  title: string;
  count: number;
  cover?: string;
}

const PAGE = 60;
/** The same feel as the keyboard sliding: quick, then settling. */
const SLIDE = { duration: 260, easing: Easing.out(Easing.cubic) };
const SNAP = { damping: 24, stiffness: 240, mass: 0.9 };
/** The card floats inside the panel's space, its corners following the phone's. */
const INSET = 8;
const CARD_RADIUS = 38;
const COLS = 4;
const GAP = 2;
/** The grabber, the options row and the open sheet's header, in points. */
const GRAB_H = 21;
const OPTIONS_H = 100;
const HEADER_H = 54;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const clamp = (v: number, lo: number, hi: number) => {
  'worklet';
  return Math.min(hi, Math.max(lo, v));
};

// ─── The phone's photos ─────────────────────────────────────────────────────

/**
 * The phone's photos and videos, newest first, a page at a time: all of them or one album's.
 * Only the person sees their library here; nothing is read or sent until they tap one.
 */
type Library = NonNullable<typeof mediaLibrary>;

function useLibrary(active: boolean, source: Library | null) {
  const [items, setItems] = useState<RecentItem[]>([]);
  const [granted, setGranted] = useState(false);
  /** The phone has been asked; until then nothing is said about access. */
  const [checked, setChecked] = useState(false);
  const [canAsk, setCanAsk] = useState(true);
  const [limited, setLimited] = useState(false);
  const [albums, setAlbums] = useState<AlbumRow[] | null>(null);
  const cursor = useRef<{ after?: string; more: boolean; busy: boolean; album?: string }>({ more: true, busy: false });

  const load = useCallback(async (reset: boolean, albumId?: string) => {
    const lib = source;
    if (!lib || (!reset && (cursor.current.busy || !cursor.current.more))) return;
    if (reset) cursor.current = { more: true, busy: false, album: albumId };
    const forAlbum = cursor.current.album;
    cursor.current.busy = true;
    try {
      let perm = await lib.getPermissionsAsync(false, ['photo', 'video']);
      if (!perm.granted && perm.canAskAgain) perm = await lib.requestPermissionsAsync(false, ['photo', 'video']);
      setGranted(perm.granted);
      setCanAsk(perm.canAskAgain);
      setLimited(perm.accessPrivileges === 'limited');
      setChecked(true);
      if (!perm.granted) return;
      const page = await lib.getAssetsAsync({
        first: PAGE,
        after: reset ? undefined : cursor.current.after,
        album: forAlbum,
        sortBy: [[lib.SortBy.creationTime, false]],
        mediaType: [lib.MediaType.photo, lib.MediaType.video],
      });
      // The album changed while this page loaded: drop it.
      if (cursor.current.album !== forAlbum) return;
      const next = page.assets.map((a) => ({ id: a.id, uri: a.uri, video: a.mediaType === lib.MediaType.video, duration: a.duration, width: a.width, height: a.height }));
      setItems((prev) => (reset ? next : [...prev, ...next]));
      cursor.current.after = page.endCursor;
      cursor.current.more = page.hasNextPage;
    } catch {
      // No grid; Photos still opens the system picker.
    } finally {
      if (cursor.current.album === forAlbum) cursor.current.busy = false;
    }
  }, [source]);

  /** The albums, with smart ones (Favourites, Videos, Screenshots…) and a cover each. */
  const loadAlbums = useCallback(async () => {
    const lib = source;
    if (!lib) return;
    try {
      const all = (await lib.getAlbumsAsync({ includeSmartAlbums: true })).filter((a) => a.assetCount > 0);
      const rows = await Promise.all(
        all.map(async (a) => {
          const first = await lib
            .getAssetsAsync({ first: 1, album: a.id, sortBy: [[lib.SortBy.creationTime, false]], mediaType: [lib.MediaType.photo, lib.MediaType.video] })
            .catch(() => null);
          return { id: a.id, title: a.title, count: a.assetCount, cover: first?.assets[0]?.uri };
        }),
      );
      setAlbums(rows.filter((r) => r.cover).sort((x, y) => y.count - x.count));
    } catch {
      setAlbums([]);
    }
  }, [source]);

  useEffect(() => {
    // Reads the library once the panel opens; its state updates land after the awaits.
    if (active) queueMicrotask(() => void load(true));
  }, [active, load]);

  return { items, granted, checked, canAsk, limited, albums, load, loadAlbums };
}

function Tile({ r, size, index, onPress }: { r: RecentItem; size: number; index: number; onPress: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce || index > 16 ? undefined : FadeIn.delay(index * 20).duration(200)}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={r.video ? `Send this video, ${clock(r.duration)}` : 'Send this photo'}
        style={({ pressed }) => ({ width: size, height: size, backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
      >
        <Image source={{ uri: r.uri }} style={{ flex: 1 }} contentFit="cover" recyclingKey={r.id} transition={120} />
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
      style={({ pressed }) => ({ width: `${100 / COLS}%`, alignItems: 'center', gap: 8, transform: [{ scale: pressed ? 0.94 : 1 }] })}
    >
      {({ pressed }) => (
        <>
          <View
            style={{
              width: 72,
              height: 50,
              borderRadius: 25,
              borderCurve: 'continuous',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? (dark ? '#3A3A3C' : '#ECECEF') : dark ? '#2C2C2E' : '#FFFFFF',
              // A whisper of depth so the white keys sit crisply on the grey card.
              shadowColor: '#000',
              shadowOpacity: dark ? 0 : 0.05,
              shadowRadius: 3,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <Icon name={o.icon} size={28} color={o.color ?? c.tint} weight="medium" />
          </View>
          <Text variant="subheadline" style={{ color: c.label, letterSpacing: -0.2 }}>
            {o.label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** How tab pills move everywhere: short and smooth, never springy. */
const TAB_GLIDE = { duration: 180, easing: Easing.out(Easing.cubic) };
/** Each side of the Photos | Albums switch, in points. */
const SEG_W = 92;

/**
 * Photos | Albums, as iOS's own switch: a solid grey track and a white pill with a soft shadow that
 * slides under the chosen side, whose label is dark and bold; the other is grey.
 */
function Segmented({ value, onChange }: { value: 'photos' | 'albums'; onChange: (v: 'photos' | 'albums') => void }) {
  const c = useColors();
  const dark = useIsDark();
  const reduce = useReducedMotion();
  const options = [
    { key: 'photos' as const, label: 'Photos' },
    { key: 'albums' as const, label: 'Albums' },
  ];
  const at = useSharedValue(value === 'photos' ? 0 : 1);
  useEffect(() => {
    const to = value === 'photos' ? 0 : 1;
    // Tabs move subtly: a short glide, no bounce (owner, 2026-12-18).
    at.set(reduce ? to : withTiming(to, TAB_GLIDE));
  }, [value, reduce, at]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() * SEG_W }] }));
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 3, borderRadius: 20, backgroundColor: dark ? '#2C2C2E' : 'rgba(118,118,128,0.16)' }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 3,
            left: 3,
            width: SEG_W,
            height: 34,
            borderRadius: 17,
            backgroundColor: dark ? '#636366' : '#FFFFFF',
            shadowColor: '#000',
            shadowOpacity: dark ? 0 : 0.14,
            shadowRadius: 6,
            shadowOffset: { width: 0, height: 2 },
            elevation: 2,
          },
          thumb,
        ]}
      />
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => !on && onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{ width: SEG_W, height: 34, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text variant="subheadline" weight={on ? '700' : '500'} style={{ color: on ? c.label : c.secondaryLabel }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** HD: send photos at a larger size (videos go as they are). */
function HdButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onToggle();
      }}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel="HD photos"
      accessibilityHint="Sends photos at a larger size"
      hitSlop={6}
    >
      <View style={{ width: 52, height: 40, borderRadius: 20, overflow: 'hidden' }}>
        {on ? <View style={[StyleSheet.absoluteFill, { backgroundColor: c.tint }]} /> : <Glass style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} />}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="subheadline" weight="800" style={{ color: on ? '#FFFFFF' : c.label, letterSpacing: 0.5 }}>
            HD
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

/**
 * Where the photos go when there are none to show yet: what's needed, and one tap to get it. An
 * app build without the photo library (it came after earlier builds) says to update.
 */
function PhotosHint({ state, onPress }: { state: 'update' | 'ask' | 'settings' | 'choose'; onPress: () => void }) {
  const c = useColors();
  const copy = {
    update: { line: 'Update MyAlárinà to see your photos here.', action: null },
    ask: { line: 'See your latest photos here.', action: 'Allow photos' },
    settings: { line: 'Allow photos in Settings to see them here.', action: 'Open Settings' },
    choose: { line: 'Choose which photos show here.', action: 'Choose photos' },
  }[state];
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, paddingHorizontal: space.xl, paddingBottom: space.lg }}>
      <Icon name="photoLine" size={30} color={c.secondaryLabel} />
      <Text variant="subheadline" color="secondaryLabel" align="center">
        {copy.line}
      </Text>
      {copy.action ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          style={({ pressed }) => ({ height: 40, paddingHorizontal: space.lg, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, transform: [{ scale: pressed ? 0.96 : 1 }] })}
        >
          <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
            {copy.action}
          </Text>
        </Pressable>
      ) : null}
    </View>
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

// ─── The panel ──────────────────────────────────────────────────────────────

/**
 * The room the panel takes under the message bar: it grows at the keyboard's own pace, so moving
 * between keyboard, + and stickers never jumps. The panel itself (ChatPanel) floats over it.
 */
export function PanelSpace({ mode, height }: { mode: PanelMode; height: number }) {
  const reduce = useReducedMotion();
  const h = useSharedValue(0);
  useEffect(() => {
    h.set(reduce ? (mode ? height : 0) : withTiming(mode ? height : 0, SLIDE));
  }, [mode, height, reduce, h]);
  const style = useAnimatedStyle(() => ({ height: h.get() }));
  return <Animated.View style={style} />;
}

/**
 * What sits where the keyboard goes in a chat, as WhatsApp does it: one floating glass card.
 *
 * The + card shows the options in soft capsules, then your photos and videos in a 4-column grid.
 * Drag it up and the same card grows over the chat under your finger: the options fade away, the
 * header (✕, Photos | Albums, HD) fades in, and the grid you were looking at simply carries on.
 * Let go and it settles open or drops back, by how far and how fast you went; drag the open sheet's
 * top (or pull its grid down) to bring it back; drag the small card down to put it away. Tapping
 * Photos opens it all the way. The sticker card shows our own stickers with trays along the bottom.
 *
 * Only what the app really supports (ADR 0052, 0067): no location, contacts or files.
 */
export function ChatPanel({
  mode,
  height,
  top,
  options,
  canPhotos,
  onLibrary,
  onRecent,
  onSticker,
  onClose,
  library = mediaLibrary,
}: {
  mode: PanelMode;
  /** The keyboard's last height: the small card fills the same room. */
  height: number;
  /** How high the open sheet may reach (just under the chat's header). */
  top: number;
  /** Camera, Stickers…; Photos comes first and is the sheet's own. */
  options: AttachOption[];
  /** Photos may still need both people's yes (match and circle chats). */
  canPhotos: () => boolean;
  /** No access to the library here: the system picker instead. */
  onLibrary: () => void;
  onRecent?: (item: RecentItem, hd: boolean) => void;
  onSticker: (key: StickerKey) => void;
  /** Dragged away. */
  onClose: () => void;
  /** The phone's photo library (a stand-in for previews and tests). */
  library?: Library | null;
}) {
  const c = useColors();
  const dark = useIsDark();
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height: screen } = useWindowDimensions();
  // Keep showing what was open while it slides away.
  const [shown, setShown] = useState<PanelMode>(mode);
  if (mode && mode !== shown) setShown(mode);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<'photos' | 'albums'>('photos');
  const [album, setAlbum] = useState<AlbumRow | null>(null);
  const [hd, setHd] = useState(false);
  const lib = useLibrary(shown === 'attach' && !!onRecent, library);

  const small = Math.max(200, height - INSET - 4);
  const big = Math.max(small, screen - INSET - top);
  const range = big - small;
  const attach = shown === 'attach';

  /** 0 → 1 as it slides in with the panel's room. */
  const slide = useSharedValue(0);
  /** How far it's been dragged up past the small card (negative: down, to put it away). */
  const lift = useSharedValue(0);
  const from = useSharedValue(0);

  /**
   * Fully put away: hidden, not just moved below the screen. Otherwise a browser can scroll to it
   * (closing a sheet hands focus back to "Plan a Date" inside it) and it peeks under the tab bar.
   */
  const [away, setAway] = useState(!mode);
  if (mode && away) setAway(false);
  // Without motion there's no slide to wait for.
  const hidden = reduce ? !mode : away;
  useEffect(() => {
    if (reduce) slide.set(mode ? 1 : 0);
    else slide.set(withTiming(mode ? 1 : 0, SLIDE, (done) => done && !mode && scheduleOnRN(setAway, true)));
    if (!mode) lift.set(0);
  }, [mode, reduce, slide, lift]);
  // Closed: next time it opens small, on Photos, with HD off.
  const [wasOpen, setWasOpen] = useState(!!mode);
  if (wasOpen !== !!mode) {
    setWasOpen(!!mode);
    if (!mode) {
      setExpanded(false);
      setTab('photos');
      setAlbum(null);
      setHd(false);
    }
  }

  const settle = useCallback(
    (open: boolean) => {
      setExpanded(open);
      if (!open && album) {
        setAlbum(null);
        setTab('photos');
        void lib.load(true);
      }
    },
    [album, lib],
  );

  function open() {
    lift.set(reduce ? range : withSpring(range, SNAP));
    setExpanded(true);
  }
  function collapse() {
    lift.set(reduce ? 0 : withSpring(0, SNAP));
    settle(false);
  }

  const drag = (enabled: boolean) => ({
    enabled,
    activeOffsetY: [-8, 8] as [number, number],
    failOffsetX: [-24, 24] as [number, number],
    onActivate: () => {
      'worklet';
      from.set(lift.get());
    },
    onUpdate: (e: { translationY: number }) => {
      'worklet';
      lift.set(clamp(from.get() - e.translationY, -small - INSET, range));
    },
    onDeactivate: (e: { velocityY: number }) => {
      'worklet';
      const at = lift.get();
      const v = e.velocityY;
      const wasOpen = from.get() > range / 2;
      let target: number;
      if (at < 0 && (v > 500 || at < -small * 0.3)) target = -small - INSET - 30;
      else if (wasOpen) target = v > 500 || at < range * 0.75 ? 0 : range;
      else target = v < -500 || at > range * 0.25 ? range : 0;
      if (target < 0) {
        lift.set(withTiming(target, { duration: 200 }, (done) => done && scheduleOnRN(onClose)));
        return;
      }
      lift.set(withSpring(target, { ...SNAP, velocity: -v }));
      scheduleOnRN(settle, target === range);
    },
  });
  // The small card moves from anywhere on it; the open sheet from its top, so its grid scrolls.
  const dragCard = usePanGesture(drag(attach && !expanded && range > 0));
  const dragTop = usePanGesture(drag(attach && expanded));

  const card = useAnimatedStyle(() => {
    const up = Math.max(0, lift.get());
    const down = Math.max(0, -lift.get());
    return {
      height: small + up,
      transform: [{ translateY: (1 - slide.get()) * (small + INSET + 40) + down }],
    };
  });
  const head = useAnimatedStyle(() => {
    const p = range > 0 ? clamp(lift.get() / range, 0, 1) : 0;
    return { height: interpolate(p, [0, 1], [attach ? OPTIONS_H : 0, HEADER_H]) };
  });
  const optionsFade = useAnimatedStyle(() => {
    const p = range > 0 ? clamp(lift.get() / range, 0, 1) : 0;
    return { opacity: clamp(1 - p * 2.5, 0, 1), transform: [{ scale: 1 - clamp(p * 2, 0, 1) * 0.12 }, { translateY: -p * 24 }] };
  });
  const headerFade = useAnimatedStyle(() => {
    const p = range > 0 ? clamp(lift.get() / range, 0, 1) : 0;
    return { opacity: clamp((p - 0.45) / 0.45, 0, 1) };
  });

  const tile = Math.floor((width - INSET * 2 - GAP * (COLS - 1)) / COLS);
  const photos: AttachOption = {
    key: 'photos',
    icon: 'photoStack',
    label: 'Photos',
    color: c.tint,
    onPress: () => {
      if (!canPhotos()) return;
      if (library && lib.granted && onRecent) open();
      else onLibrary();
    },
  };

  function showTab(next: 'photos' | 'albums') {
    haptic.tap();
    setTab(next);
    if (album) {
      setAlbum(null);
      void lib.load(true);
    }
    if (next === 'albums' && !lib.albums) void lib.loadAlbums();
  }

  if (!shown) return null;

  return (
    <Animated.View
      pointerEvents={mode ? 'box-none' : 'none'}
      aria-hidden={hidden}
      style={[{ position: 'absolute', left: INSET, right: INSET, bottom: INSET }, hidden ? { display: 'none' } : null, card]}
    >
      <GestureDetector gesture={dragCard}>
        <View
          style={{
            flex: 1,
            borderRadius: CARD_RADIUS,
            borderCurve: 'continuous',
            overflow: 'hidden',
            backgroundColor: dark ? '#1C1C1E' : '#F3F3F5',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.1)',
            shadowColor: '#000',
            shadowOpacity: dark ? 0 : 0.08,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: -2 },
          }}
        >
          <GestureDetector gesture={dragTop}>
            <View>
              <View style={{ height: GRAB_H, alignItems: 'center', justifyContent: 'center' }}>
                {attach ? <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: dark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.2)' }} /> : null}
              </View>
              {attach ? (
                <Animated.View style={[{ overflow: 'hidden' }, head]}>
                  {/* The options, fading away as it rises. */}
                  <Animated.View pointerEvents={expanded ? 'none' : 'auto'} style={[{ position: 'absolute', left: 0, right: 0, top: 6, flexDirection: 'row', justifyContent: 'center', paddingHorizontal: space.xs }, optionsFade]}>
                    {[photos, ...options].map((o) => (
                      <OptionButton key={o.key} o={o} />
                    ))}
                  </Animated.View>
                  {/* The open sheet's header, fading in. */}
                  <Animated.View pointerEvents={expanded ? 'box-none' : 'none'} style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: HEADER_H - 8, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md }, headerFade]}>
                    {album ? <GlassButton icon="back" label="Albums" size={40} onPress={() => showTab('albums')} /> : <GlassButton icon="close" label="Close" size={40} onPress={collapse} />}
                    <View style={{ flex: 1, alignItems: 'center' }}>
                      {album ? (
                        <Text variant="headline" weight="700" numberOfLines={1}>
                          {album.title}
                        </Text>
                      ) : (
                        <Segmented value={tab} onChange={showTab} />
                      )}
                    </View>
                    <HdButton on={hd} onToggle={() => setHd((v) => !v)} />
                  </Animated.View>
                </Animated.View>
              ) : null}
            </View>
          </GestureDetector>

          {shown === 'stickers' ? (
            <StickerTray onPick={onSticker} />
          ) : expanded && tab === 'albums' && !album ? (
            <FlatList
              data={lib.albums ?? []}
              keyExtractor={(a) => a.id}
              contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: insets.bottom + space.lg }}
              renderItem={({ item: a }) => (
                <Pressable
                  onPress={() => {
                    haptic.tap();
                    setAlbum(a);
                    void lib.load(true, a.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${a.title}, ${a.count}`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}
                >
                  <Image source={{ uri: a.cover }} style={{ width: 62, height: 62, borderRadius: 12, backgroundColor: c.fill }} contentFit="cover" recyclingKey={a.id} transition={120} />
                  <View style={{ flex: 1, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.separator }}>
                    <Text variant="body" weight="600" numberOfLines={1}>
                      {a.title}
                    </Text>
                    <Text variant="footnote" color="secondaryLabel">
                      {a.count.toLocaleString()}
                    </Text>
                  </View>
                  <Icon name="chevron" size={14} color={c.tertiaryLabel} />
                </Pressable>
              )}
            />
          ) : onRecent && lib.items.length ? (
            <FlatList
              key={album?.id ?? 'all'}
              data={lib.items}
              keyExtractor={(r) => r.id}
              numColumns={COLS}
              scrollEnabled={expanded}
              columnWrapperStyle={{ gap: GAP }}
              contentContainerStyle={{ gap: GAP, paddingBottom: insets.bottom + space.lg }}
              showsVerticalScrollIndicator={false}
              onEndReached={() => void lib.load(false)}
              onEndReachedThreshold={0.6}
              initialNumToRender={24}
              windowSize={7}
              // Pull the open grid down past its top to bring the small card back.
              onScrollEndDrag={(e) => {
                if (expanded && e.nativeEvent.contentOffset.y < -60) collapse();
              }}
              ListHeaderComponent={
                expanded && lib.limited && library ? (
                  <Pressable
                    onPress={() => {
                      haptic.tap();
                      void library?.presentPermissionsPickerAsync(['photo', 'video']).then(() => lib.load(true, album?.id));
                    }}
                    accessibilityRole="button"
                    hitSlop={6}
                    style={{ alignSelf: 'center', paddingVertical: space.sm }}
                  >
                    <Text variant="footnote" weight="600" color="secondaryLabel">
                      You chose some photos. <Text variant="footnote" weight="700" style={{ color: c.tint }}>Manage</Text>
                    </Text>
                  </Pressable>
                ) : undefined
              }
              renderItem={({ item, index }) => <Tile r={item} size={tile} index={index} onPress={() => onRecent(item, hd)} />}
            />
          ) : onRecent && !expanded && (!library || (lib.checked && (!lib.granted || lib.limited))) ? (
            <PhotosHint
              state={!library ? 'update' : !lib.granted ? (lib.canAsk ? 'ask' : 'settings') : 'choose'}
              onPress={() => {
                haptic.tap();
                if (!library) return;
                if (!lib.granted && lib.canAsk) void lib.load(true);
                else if (!lib.granted) void Linking.openSettings();
                else void library.presentPermissionsPickerAsync(['photo', 'video']).then(() => lib.load(true));
              }}
            />
          ) : null}
        </View>
      </GestureDetector>
    </Animated.View>
  );
}
