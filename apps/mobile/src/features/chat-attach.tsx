import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { mediaLibrary } from '@/lib/native';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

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

const RECENT = 24;

/** The newest photos and videos, once the person allows it. Nothing is read or sent until they tap one. */
function useRecent(visible: boolean): RecentItem[] {
  const [items, setItems] = useState<RecentItem[]>([]);
  useEffect(() => {
    const lib = mediaLibrary;
    if (!visible || !lib) return;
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
  }, [visible]);
  return items;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * What the + in a chat opens, on glass: your latest photos and videos in one row (tap to send),
 * then what else you can send. Only what the app really supports (photos and videos, the camera,
 * our stickers); no location, contacts or files (ADR 0052, 0057). Bare icons, no coloured discs.
 */
export function AttachSheet({ visible, options, onClose, onRecent }: { visible: boolean; options: AttachOption[]; onClose: () => void; onRecent?: (item: RecentItem) => void }) {
  const c = useColors();
  const recent = useRecent(visible && !!onRecent);
  // Let the sheet finish closing first: iOS won't present a picker over a closing sheet.
  const after = (fn: () => void) => {
    haptic.tap();
    onClose();
    setTimeout(fn, 350);
  };
  return (
    <BottomSheet visible={visible} onClose={onClose} glass>
      {recent.length && onRecent ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }} contentContainerStyle={{ paddingHorizontal: space.lg, gap: 6 }}>
          {recent.map((r) => (
            <Pressable
              key={r.id}
              onPress={() => after(() => onRecent(r))}
              accessibilityRole="button"
              accessibilityLabel={r.video ? `Send this video, ${clock(r.duration)}` : 'Send this photo'}
              style={({ pressed }) => ({ width: 92, height: 122, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
            >
              <Image source={{ uri: r.uri }} style={{ flex: 1 }} contentFit="cover" recyclingKey={r.id} />
              {r.video ? (
                <View style={{ position: 'absolute', left: 6, bottom: 5, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Icon name="play" size={11} color="#FFFFFF" />
                  <Text variant="caption2" weight="700" style={{ color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>
                    {clock(r.duration)}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg, paddingVertical: space.sm }}>
        {options.map((o) => (
          <Pressable
            key={o.key}
            onPress={() => after(o.onPress)}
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
    </BottomSheet>
  );
}
