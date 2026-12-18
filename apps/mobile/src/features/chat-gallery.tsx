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

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * The phone's own photos and videos, in a glass sheet that rises from the chat's + panel (drag the
 * panel up, or tap Photos). Only the person sees their library here: nothing is read or sent until
 * they tap one, which goes to the send preview like any picked photo. Drag the top down to close.
 * With limited access on iOS, "Manage" lets them choose which photos the app can see.
 */
export function PhotoGallery({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (item: RecentItem) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [items, setItems] = useState<RecentItem[]>([]);
  const [limited, setLimited] = useState(false);
  const cursor = useRef<{ after?: string; more: boolean; busy: boolean }>({ more: true, busy: false });
  const top = insets.top + 10;
  const y = useSharedValue(height);

  const load = useCallback(async (reset: boolean) => {
    const lib = mediaLibrary;
    if (!lib || cursor.current.busy || (!reset && !cursor.current.more)) return;
    cursor.current.busy = true;
    try {
      const perm = await lib.getPermissionsAsync(false, ['photo', 'video']);
      setLimited(perm.accessPrivileges === 'limited');
      const page = await lib.getAssetsAsync({
        first: PAGE,
        after: reset ? undefined : cursor.current.after,
        sortBy: [[lib.SortBy.creationTime, false]],
        mediaType: [lib.MediaType.photo, lib.MediaType.video],
      });
      const next = page.assets.map((a) => ({ id: a.id, uri: a.uri, video: a.mediaType === lib.MediaType.video, duration: a.duration, width: a.width, height: a.height }));
      setItems((prev) => (reset ? next : [...prev, ...next]));
      cursor.current.after = page.endCursor;
      cursor.current.more = page.hasNextPage;
    } catch {
      // The Photos button still opens the system picker.
    } finally {
      cursor.current.busy = false;
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    y.set(reduce ? top : withTiming(top, OPEN));
  }, [visible, reduce, top, y]);

  const close = useCallback(
    (then?: () => void) => {
      const done = () => {
        onClose();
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
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <GlassButton icon="close" label="Close" size={36} onPress={() => close()} />
              <Text variant="headline" weight="700" align="center" style={{ flex: 1 }}>
                Recents
              </Text>
              {limited && mediaLibrary ? (
                <Pressable
                  onPress={() => {
                    haptic.tap();
                    void mediaLibrary?.presentPermissionsPickerAsync(['photo', 'video']).then(() => load(true));
                  }}
                  accessibilityRole="button"
                  hitSlop={8}
                  style={{ minWidth: 36, alignItems: 'flex-end' }}
                >
                  <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
                    Manage
                  </Text>
                </Pressable>
              ) : (
                <View style={{ width: 36 }} />
              )}
            </View>
          </View>
        </GestureDetector>
        <FlatList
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
                close(() => onPick(item));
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
      </Animated.View>
    </Modal>
  );
}
