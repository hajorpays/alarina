import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { mediaLibrary } from '@/lib/native';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Glass, GlassButton } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import type { RecentItem } from './chat-attach';

const PAGE = 60;
const GAP = 2;
const OPEN = { duration: 340, easing: Easing.out(Easing.cubic) };
const CLOSE = { duration: 240, easing: Easing.in(Easing.cubic) };

/** An album as the Albums tab lists it, with its newest photo as the cover. */
interface AlbumRow {
  id: string;
  title: string;
  count: number;
  cover?: string;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * The phone's own photos and videos, in a glass sheet that rises from the chat's + panel (drag the
 * panel up, or tap Photos). Only the person sees their library here: nothing is read or sent until
 * they tap one, which goes to the send preview like any picked photo. Drag the top down to close.
 * With limited access on iOS, "Manage" lets them choose which photos the app can see.
 *
 * As WhatsApp: a Photos | Albums switch at the top, and HD on the right, which sends photos at
 * a larger size (still under the upload limit; videos are sent as they are).
 */
export function PhotoGallery({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (item: RecentItem, hd: boolean) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [items, setItems] = useState<RecentItem[]>([]);
  const [limited, setLimited] = useState(false);
  const [tab, setTab] = useState<'photos' | 'albums'>('photos');
  const [albums, setAlbums] = useState<AlbumRow[] | null>(null);
  const [album, setAlbum] = useState<AlbumRow | null>(null);
  const [hd, setHd] = useState(false);
  const cursor = useRef<{ after?: string; more: boolean; busy: boolean; album?: string }>({ more: true, busy: false });
  const top = insets.top + 10;
  const y = useSharedValue(height);

  /** A page of photos and videos: all of them, or one album's (`albumId` given on a reset). */
  const load = useCallback(async (reset: boolean, albumId?: string) => {
    const lib = mediaLibrary;
    if (!lib || (!reset && (cursor.current.busy || !cursor.current.more))) return;
    if (reset) {
      cursor.current = { more: true, busy: false, album: albumId };
      setItems([]);
    }
    const forAlbum = cursor.current.album;
    cursor.current.busy = true;
    try {
      const perm = await lib.getPermissionsAsync(false, ['photo', 'video']);
      setLimited(perm.accessPrivileges === 'limited');
      const page = await lib.getAssetsAsync({
        first: PAGE,
        after: reset ? undefined : cursor.current.after,
        album: forAlbum,
        sortBy: [[lib.SortBy.creationTime, false]],
        mediaType: [lib.MediaType.photo, lib.MediaType.video],
      });
      const next = page.assets.map((a) => ({ id: a.id, uri: a.uri, video: a.mediaType === lib.MediaType.video, duration: a.duration, width: a.width, height: a.height }));
      // A tab or album changed while this page loaded: drop it.
      if (cursor.current.album !== forAlbum) return;
      setItems((prev) => (reset ? next : [...prev, ...next]));
      cursor.current.after = page.endCursor;
      cursor.current.more = page.hasNextPage;
    } catch {
      // The Photos button still opens the system picker.
    } finally {
      cursor.current.busy = false;
    }
  }, []);

  /** The albums, with smart ones (Favourites, Videos, Screenshots…) and a cover each. */
  const loadAlbums = useCallback(async () => {
    const lib = mediaLibrary;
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
  }, []);

  function showTab(next: 'photos' | 'albums') {
    if (next === tab && !album) return;
    haptic.tap();
    setTab(next);
    if (album) {
      setAlbum(null);
      void load(true);
    }
    if (next === 'albums' && !albums) void loadAlbums();
  }

  function openAlbum(a: AlbumRow) {
    haptic.tap();
    setAlbum(a);
    void load(true, a.id);
  }

  useEffect(() => {
    if (!visible) return;
    y.set(reduce ? top : withTiming(top, OPEN));
  }, [visible, reduce, top, y]);

  const close = useCallback(
    (then?: () => void) => {
      const done = () => {
        onClose();
        setTab('photos');
        setAlbum(null);
        setHd(false);
        then?.();
      };
      if (reduce) return done();
      y.set(withTiming(height, CLOSE, (fin) => fin && scheduleOnRN(done)));
    },
    [height, onClose, reduce, y],
  );

  // Drag the top of the sheet down to close it.
  const drag = usePanGesture({
    activeOffsetY: 8,
    onUpdate: (e) => {
      'worklet';
      y.set(top + Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 120 || e.velocityY > 900) scheduleOnRN(close);
      else y.set(withTiming(top, { duration: 200 }));
    },
  });

  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const dim = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - (y.get() - top) / (height - top)) }));
  const size = (width - GAP * 2) / 3;

  return (
    <Modal visible={visible} transparent animationType="none" onShow={() => void load(true)} onRequestClose={() => close()} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }, dim]}>
        <Pressable style={{ flex: 1 }} onPress={() => close()} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: height - top, borderTopLeftRadius: 30, borderTopRightRadius: 30, borderCurve: 'continuous', overflow: 'hidden' }, sheet]}>
        <Glass style={[StyleSheet.absoluteFill, { borderRadius: 30 }]} />
        <GestureDetector gesture={drag}>
          <View style={{ paddingTop: 8, paddingBottom: space.sm, paddingHorizontal: space.md }}>
            <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: c.fillStrong, marginBottom: space.sm }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              {album ? (
                <GlassButton icon="back" label="Albums" size={40} onPress={() => showTab('albums')} />
              ) : (
                <GlassButton icon="close" label="Close" size={40} onPress={() => close()} />
              )}
              <View style={{ flex: 1, alignItems: 'center' }}>
                {album ? (
                  <Text variant="headline" weight="700" numberOfLines={1}>
                    {album.title}
                  </Text>
                ) : (
                  <Segmented value={tab} onChange={showTab} />
                )}
              </View>
              <Pressable
                onPress={() => {
                  haptic.tap();
                  setHd((v) => !v);
                }}
                accessibilityRole="switch"
                accessibilityState={{ checked: hd }}
                accessibilityLabel="HD photos"
                accessibilityHint="Sends photos at a larger size"
                hitSlop={6}
              >
                <View style={{ width: 52, height: 40, borderRadius: 20, overflow: 'hidden' }}>
                  {hd ? <View style={[StyleSheet.absoluteFill, { backgroundColor: c.tint }]} /> : <Glass style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} />}
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                    <Text variant="subheadline" weight="800" style={{ color: hd ? '#FFFFFF' : c.label, letterSpacing: 0.5 }}>
                      HD
                    </Text>
                  </View>
                </View>
              </Pressable>
            </View>
            {limited && mediaLibrary ? (
              <Pressable
                onPress={() => {
                  haptic.tap();
                  void mediaLibrary?.presentPermissionsPickerAsync(['photo', 'video']).then(() => (album ? load(true, album.id) : load(true)));
                }}
                accessibilityRole="button"
                hitSlop={6}
                style={{ alignSelf: 'center', marginTop: space.sm }}
              >
                <Text variant="footnote" weight="600" color="secondaryLabel">
                  You chose some photos. <Text variant="footnote" weight="700" style={{ color: c.tint }}>Manage</Text>
                </Text>
              </Pressable>
            ) : null}
          </View>
        </GestureDetector>
        {tab === 'albums' && !album ? (
          <FlatList
            data={albums ?? []}
            keyExtractor={(a) => a.id}
            contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: insets.bottom + space.lg }}
            renderItem={({ item: a }) => (
              <Pressable
                onPress={() => openAlbum(a)}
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
        ) : (
        <FlatList
          key={album?.id ?? 'all'}
          data={items}
          keyExtractor={(r) => r.id}
          numColumns={3}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={{ gap: GAP, paddingBottom: insets.bottom + space.lg }}
          onEndReached={() => void load(false)}
          onEndReachedThreshold={0.6}
          initialNumToRender={24}
          windowSize={7}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                haptic.tap();
                close(() => onPick(item, hd));
              }}
              accessibilityRole="button"
              accessibilityLabel={item.video ? `Send this video, ${clock(item.duration)}` : 'Send this photo'}
              style={({ pressed }) => ({ width: size, height: size, opacity: pressed ? 0.7 : 1, backgroundColor: c.fill })}
            >
              <Image source={{ uri: item.uri }} style={{ flex: 1 }} contentFit="cover" recyclingKey={item.id} transition={120} />
              {item.video ? (
                <View style={{ position: 'absolute', left: 6, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Icon name="play" size={10} color="#FFFFFF" />
                  <Text variant="caption2" weight="700" style={{ color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>
                    {clock(item.duration)}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          )}
        />
        )}
      </Animated.View>
    </Modal>
  );
}

/** Photos | Albums, as a glass capsule with the chosen side lit (as WhatsApp). */
function Segmented({ value, onChange }: { value: 'photos' | 'albums'; onChange: (v: 'photos' | 'albums') => void }) {
  const c = useColors();
  const options = [
    { key: 'photos' as const, label: 'Photos' },
    { key: 'albums' as const, label: 'Albums' },
  ];
  return (
    <Glass style={{ flexDirection: 'row', padding: 3, borderRadius: 20 }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row' }}>
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable
              key={o.key}
              onPress={() => onChange(o.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={{ height: 34, paddingHorizontal: 18, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.surface : 'transparent' }}
            >
              <Text variant="subheadline" weight={on ? '700' : '600'} style={{ color: on ? c.label : c.secondaryLabel }}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Glass>
  );
}
