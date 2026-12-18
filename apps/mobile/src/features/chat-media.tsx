import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, useWindowDimensions, View } from 'react-native';
import { PhotoMarkup, type MarkupHandle } from './photo-markup';
import Animated, { Easing, FadeIn, Keyframe, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { screenCapture } from '@/lib/native';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { MessageView } from '@alarina/shared';
import { errorMessage } from '@/lib/api';
import { fetchMedia, finishViewing } from '@/lib/chat-media';
import { useAuthedImage } from '@/lib/use-authed-image';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

/** Screenshots and recording are blocked while media is open (when the app build has the module). */
const usePreventCapture: (key: string) => void = screenCapture?.usePreventScreenCapture ?? (() => undefined);

/** A view-once photo stays up this long (a video plays once). */
const PHOTO_SECONDS = 10;

export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const mediaPath = (conversationId: string, messageId: string) => `/conversations/${conversationId}/messages/${messageId}/media`;

// ─── In the chat ────────────────────────────────────────────────────────────

/**
 * A photo or video in the chat. View-once items show as a tile, never a preview (as Snapchat):
 * filled while there's something to open, outlined once opened. Kept items show the photo itself.
 */
export function MediaTile({ conversationId, m, onOpen }: { conversationId: string; m: MessageView; onOpen: () => void }) {
  const c = useColors();
  const media = m.media!;
  const video = m.kind === 'VIDEO';
  const what = video ? 'Video' : 'Photo';
  const gone = media.state === 'GONE';
  // A recipient can open it while READY, and once more while REPLAY (ADR 0057).
  const replay = !m.mine && media.state === 'REPLAY';
  const canOpen = !gone && (media.viewOnce ? !m.mine && (media.state === 'READY' || replay) : true);

  if (!media.viewOnce && !gone && !video) return <KeptPhoto conversationId={conversationId} m={m} onOpen={onOpen} />;

  const filled = canOpen && media.viewOnce && !replay;
  const status = gone
    ? media.viewOnce ? (m.mine && media.replayed ? 'Replayed' : 'Opened') : 'No longer available'
    : media.viewOnce
      ? m.mine
        ? media.replayed ? 'Replayed' : media.state === 'OPENED' ? 'Opened' : 'Delivered'
        : replay ? 'Tap to replay' : media.state === 'OPENED' ? 'Opened' : 'Tap to view'
      : `Tap to play · ${clock(media.durationMs ?? 0)}`;
  return (
    <Pressable
      onPress={() => {
        if (!canOpen) return;
        haptic.impact();
        onOpen();
      }}
      disabled={!canOpen}
      accessibilityRole="button"
      accessibilityLabel={`${media.viewOnce ? 'View once ' : ''}${what.toLowerCase()}. ${status}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4, opacity: pressed ? 0.7 : 1 })}
    >
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: 9,
          borderCurve: 'continuous',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: filled ? (m.mine ? '#FFFFFF' : c.tint) : 'transparent',
          borderWidth: filled ? 0 : 2,
          borderColor: m.mine ? '#FFFFFF' : gone ? c.tertiaryLabel : c.tint,
        }}
      >
        <Icon name={replay ? 'replay' : media.viewOnce ? 'viewOnce' : 'play'} size={15} color={m.mine ? (filled ? c.tint : '#FFFFFF') : filled ? '#FFFFFF' : gone ? c.tertiaryLabel : c.tint} weight="semibold" />
      </View>
      <View>
        <Text variant="subheadline" weight="700" style={{ color: m.mine ? '#FFFFFF' : c.label }}>
          {what}
        </Text>
        <Text variant="caption1" weight="600" style={{ color: m.mine ? 'rgba(255,255,255,0.8)' : c.secondaryLabel }}>
          {status}
        </Text>
      </View>
    </Pressable>
  );
}

function KeptPhoto({ conversationId, m, onOpen }: { conversationId: string; m: MessageView; onOpen: () => void }) {
  const c = useColors();
  const source = useAuthedImage(mediaPath(conversationId, m.id), m.id);
  const w = m.media?.width ?? 3;
  const h = m.media?.height ?? 4;
  const width = 220;
  const height = Math.min(300, Math.max(140, (width * h) / w));
  return (
    <Pressable onPress={onOpen} accessibilityRole="imagebutton" accessibilityLabel="Photo. Tap to open" style={{ margin: -11, marginHorizontal: -14 }}>
      {source ? (
        <Image source={source} style={{ width, height, borderRadius: 18, backgroundColor: c.fill }} contentFit="cover" cachePolicy="memory" transition={150} blurRadius={m.media?.sensitive ? 60 : 0} />
      ) : (
        <View style={{ width, height, borderRadius: 18, backgroundColor: c.fill }} />
      )}
    </Pressable>
  );
}

// ─── Full screen ────────────────────────────────────────────────────────────

/**
 * Opens a photo or video full screen, with screenshots and screen recording blocked while it's
 * up. A view-once photo stays for PHOTO_SECONDS (tap to close sooner); a view-once video plays
 * once. Closing ends the look for good.
 */
export function MediaViewer({
  conversationId,
  m,
  from,
  onClose,
  onReport,
}: {
  conversationId: string;
  m: MessageView;
  from: string;
  onClose: () => void;
  onReport?: () => void;
}) {
  usePreventCapture(`media:${m.id}`);
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [uri, setUri] = useState<string>();
  const [error, setError] = useState<string>();
  const viewOnce = !!m.media?.viewOnce;
  const video = m.kind === 'VIDEO';
  // Our photo check thought it may be sexual (ADR 0058): covered until you choose to look.
  const [revealed, setRevealed] = useState(!m.media?.sensitive);
  const done = useRef(false);
  const progress = useSharedValue(0);

  const close = () => {
    if (done.current) return;
    done.current = true;
    void finishViewing(conversationId, m.id, viewOnce);
    onClose();
  };

  useEffect(() => {
    let live = true;
    fetchMedia(conversationId, m.id, m.media?.mime ?? 'image/jpeg')
      .then((u) => live && setUri(u))
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [conversationId, m.id, m.media?.mime]);

  // A view-once photo closes itself (counting from when it's actually shown).
  useEffect(() => {
    if (!uri || video || !viewOnce || !revealed) return;
    progress.set(withTiming(1, { duration: PHOTO_SECONDS * 1000, easing: Easing.linear }));
    const t = setTimeout(close, PHOTO_SECONDS * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, video, viewOnce, revealed]);

  const bar = useAnimatedStyle(() => ({ width: `${(1 - progress.get()) * 100}%` }));

  return (
    <Modal visible animationType={reduce ? 'none' : 'fade'} presentationStyle="overFullScreen" transparent={false} onRequestClose={close} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        {uri && !revealed ? (
          <View style={{ flex: 1 }}>
            {video ? null : <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" cachePolicy="none" blurRadius={60} />}
            <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl, backgroundColor: 'rgba(0,0,0,0.45)' }}>
              <Icon name="eyeSlashLine" size={34} color="#FFFFFF" />
              <Text variant="title3" weight="800" align="center" style={{ color: '#FFFFFF' }}>
                This may be sensitive
              </Text>
              <Text variant="subheadline" align="center" style={{ color: '#FFFFFFCC' }}>
                {video ? 'Our check thinks this video may be sexual. You choose whether to watch.' : 'Our check thinks this photo may be sexual. You choose whether to look.'}
              </Text>
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
                <Pressable onPress={() => setRevealed(true)} accessibilityRole="button" style={({ pressed }) => ({ height: 44, paddingHorizontal: 22, borderRadius: 22, justifyContent: 'center', backgroundColor: '#FFFFFF', opacity: pressed ? 0.8 : 1 })}>
                  <Text variant="subheadline" weight="800" style={{ color: '#111114' }}>
                    View
                  </Text>
                </Pressable>
                {onReport ? (
                  <Pressable onPress={onReport} accessibilityRole="button" style={({ pressed }) => ({ height: 44, paddingHorizontal: 22, borderRadius: 22, justifyContent: 'center', borderWidth: 1.5, borderColor: '#FFFFFF', opacity: pressed ? 0.7 : 1 })}>
                    <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>
                      Report
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        ) : uri ? (
          video ? (
            <ViewerVideo uri={uri} once={viewOnce} onEnd={close} />
          ) : (
            <Pressable style={{ flex: 1 }} onPress={viewOnce ? close : undefined} accessibilityLabel="Photo" accessibilityHint={viewOnce ? 'Tap to close' : undefined}>
              <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" cachePolicy="none" />
            </Pressable>
          )
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl }}>
            {error ? (
              <>
                <Icon name="viewOnce" size={34} color="#FFFFFF99" />
                <Text variant="headline" weight="700" align="center" style={{ color: '#FFFFFF' }}>
                  {error}
                </Text>
              </>
            ) : (
              <ActivityIndicator color="#FFFFFF" />
            )}
          </View>
        )}

        {/* Top: a countdown for view-once photos, who sent it, report and close. */}
        <View style={{ position: 'absolute', top: insets.top + 6, left: space.md, right: space.md, gap: space.sm }}>
          {viewOnce && !video && uri ? (
            <View style={{ height: 3, borderRadius: 2, backgroundColor: '#FFFFFF33', overflow: 'hidden' }}>
              <Animated.View style={[{ height: 3, backgroundColor: '#FFFFFF' }, bar]} />
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Text variant="headline" weight="700" style={{ color: '#FFFFFF' }} numberOfLines={1}>
                {from}
              </Text>
              {viewOnce ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Icon name="viewOnce" size={11} color="#FFFFFFB3" />
                  <Text variant="caption1" weight="600" style={{ color: '#FFFFFFB3' }}>
                    View once · screenshots blocked
                  </Text>
                </View>
              ) : null}
            </View>
            {onReport && !m.mine ? (
              <ViewerButton icon="flag" label="Report" onPress={() => { close(); setTimeout(onReport, 450); }} />
            ) : null}
            <ViewerButton icon="close" label="Close" onPress={close} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function ViewerVideo({ uri, once, onEnd }: { uri: string; once: boolean; onEnd: () => void }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
    p.play();
  });
  useEffect(() => {
    const sub = player.addListener('playToEnd', () => {
      if (once) onEnd();
    });
    return () => sub.remove();
  }, [player, once, onEnd]);
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls={!once} allowsPictureInPicture={false} />;
}

function ViewerButton({ icon, label, onPress }: { icon: 'flag' | 'close'; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF26', opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={16} color="#FFFFFF" weight="bold" />
    </Pressable>
  );
}

// ─── Sending ────────────────────────────────────────────────────────────────

export interface Picked {
  uri: string;
  kind: 'PHOTO' | 'VIDEO';
  mime: string;
  width?: number;
  height?: number;
  durationMs?: number | null;
}

/**
 * The picked photo or video before it goes: view once (always, in a match chat) or kept in the
 * chat, then Send.
 */
/** A slight zoom with a fade: how a chosen photo settles into its preview. */
const SETTLE = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.94 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.out(Easing.cubic) },
}).duration(260);

export function SendPreview({
  item,
  name,
  lockedViewOnce,
  onCancel,
  onSend,
}: {
  item: Picked;
  name: string;
  lockedViewOnce: boolean;
  onCancel: () => void;
  /** `uri`: the photo with your drawing and text on it, when you added any (ADR 0057). */
  onSend: (viewOnce: boolean, uri?: string) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const markup = useRef<MarkupHandle>(null);
  const [once, setOnce] = useState(true);
  const player = useVideoPlayer(item.kind === 'VIDEO' ? { uri: item.uri } : null, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  const viewOnce = lockedViewOnce || once;
  const reduce = useReducedMotion();
  return (
    <Modal visible animationType="fade" presentationStyle="overFullScreen" transparent onRequestClose={onCancel}>
      <Animated.View entering={reduce ? undefined : FadeIn.duration(200)} style={{ flex: 1, backgroundColor: '#000000' }}>
        {/* The photo settles in with a slight zoom, rather than the screen sliding over the chat. */}
        <Animated.View entering={reduce ? undefined : SETTLE} style={{ flex: 1 }}>
          {item.kind === 'VIDEO' ? (
            <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls={false} />
          ) : (
            <View style={{ flex: 1, paddingTop: insets.top + 60, paddingBottom: 190 + insets.bottom }}>
              <PhotoMarkup ref={markup} uri={item.uri} width={item.width} height={item.height} maxWidth={width} maxHeight={height - insets.top - 60 - 190 - insets.bottom} />
            </View>
          )}
        </Animated.View>
        <View style={{ position: 'absolute', top: insets.top + 6, left: space.md }}>
          <ViewerButton icon="close" label="Cancel" onPress={onCancel} />
        </View>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: insets.bottom + space.md, gap: space.md, backgroundColor: '#000000B3' }}>
          <Pressable
            onPress={() => {
              if (lockedViewOnce) return;
              haptic.tap();
              setOnce((v) => !v);
            }}
            accessibilityRole="switch"
            accessibilityState={{ checked: viewOnce, disabled: lockedViewOnce }}
            accessibilityLabel="View once"
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
          >
            <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: viewOnce ? c.tint : '#FFFFFF26' }}>
              <Icon name="viewOnce" size={17} color="#FFFFFF" weight="semibold" />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
                {viewOnce ? 'View once' : 'Keep in chat'}
              </Text>
              <Text variant="caption1" style={{ color: '#FFFFFFB3' }}>
                {lockedViewOnce ? 'Photos and videos in a match chat open once.' : viewOnce ? `${name} can open it once. Screenshots are blocked.` : 'Stays in the chat for both of you.'}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => {
              haptic.impact();
              // With drawing or text, send the marked-up copy instead.
              void (markup.current?.capture() ?? Promise.resolve(null)).then((uri) => onSend(viewOnce, uri ?? undefined)).catch(() => onSend(viewOnce));
            }}
            accessibilityRole="button"
            accessibilityLabel={`Send to ${name}`}
            style={({ pressed }) => ({ height: 52, borderRadius: 26, flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, opacity: pressed ? 0.85 : 1 })}
          >
            <Text variant="headline" weight="700" style={{ color: '#FFFFFF' }}>
              Send to {name}
            </Text>
            <Icon name="send" size={15} color="#FFFFFF" weight="bold" />
          </Pressable>
        </View>
      </Animated.View>
    </Modal>
  );
}
