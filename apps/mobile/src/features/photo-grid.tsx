import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { DISCOVER_PHOTOS, type ParticipantView } from '@alarina/shared';
import { api, ApiError, errorMessage, uploadJpeg } from '@/lib/api';
import { toUploadJpeg } from './upload-jpeg';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm, showActionSheet } from '@/ui/action-sheet';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { track } from '@/lib/telemetry';

export const MAX_PHOTOS = 6;

/**
 * Up to six photos, the first is your main one. Photos are private: only people in your circles
 * who were let in, and your matches, can see them (ADR 0031).
 */
export function PhotoGrid({
  photos,
  onChange,
  onError,
}: {
  photos: ParticipantView['photos'];
  onChange: (v: ParticipantView) => void;
  onError: (message: string | undefined) => void;
}) {
  const c = useColors();
  const [busy, setBusy] = useState<number>();

  async function add(position: number) {
    onError(undefined);
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [3, 4], quality: 1, exif: false });
    if (picked.canceled || !picked.assets[0]) return;
    setBusy(position);
    try {
      const jpeg = await toUploadJpeg(picked.assets[0]);
      try {
        onChange(await uploadJpeg<ParticipantView>(`/participants/me/photos/${position}`, jpeg));
      } finally {
        if (jpeg.startsWith('blob:')) URL.revokeObjectURL(jpeg); // the web build's in-memory copy
      }
      haptic.success();
      track('photo_added', { main: position === 0 });
    } catch (e) {
      // Why a photo was refused, as a code (no face, a group, too small, screening), for the funnel.
      if (e instanceof ApiError && e.code) track('photo_refused', { reason: e.code });
      onError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(undefined);
    }
  }

  function manage(position: number) {
    const shown = photos.find((p) => p.position === position)?.discover ?? false;
    const room = photos.filter((p) => p.discover).length < DISCOVER_PHOTOS;
    showActionSheet('Photo', position === 0 ? 'Your main photo always shows in Discover.' : `Up to ${DISCOVER_PHOTOS} photos show in Discover.`, [
      ...(position > 0
        ? [
            shown
              ? { label: 'Hide from Discover', onPress: () => void act(position, () => api<ParticipantView>(`/participants/me/photos/${position}/discover`, { method: 'PUT', body: { on: false } })) }
              : {
                  label: room ? 'Show in Discover' : `Show in Discover (${DISCOVER_PHOTOS} max)`,
                  onPress: () => void act(position, () => api<ParticipantView>(`/participants/me/photos/${position}/discover`, { method: 'PUT', body: { on: true } })),
                },
            { label: 'Make Main Photo', onPress: () => void act(position, () => api<ParticipantView>(`/participants/me/photos/${position}/main`, { method: 'POST' })) },
          ]
        : []),
      { label: 'Replace', onPress: () => void add(position) },
      {
        label: 'Remove',
        destructive: true,
        onPress: () =>
          confirm('Remove this photo?', 'It’s deleted for good.', 'Remove', () => void act(position, () => api<ParticipantView>(`/participants/me/photos/${position}`, { method: 'DELETE' }))),
      },
    ]);
  }

  async function act(position: number, fn: () => Promise<ParticipantView>) {
    setBusy(position);
    onError(undefined);
    try {
      onChange(await fn());
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg }}>
      {Array.from({ length: MAX_PHOTOS }).map((_, i) => {
        const photo = photos.find((p) => p.position === i);
        const next = i === photos.length;
        const big = i === 0;
        return (
          <Pressable
            key={i}
            disabled={busy !== undefined || (!photo && !next)}
            onPress={() => (photo ? manage(i) : void add(i))}
            accessibilityRole="button"
            accessibilityLabel={photo ? `Photo ${i + 1}` : 'Add a photo'}
            style={({ pressed }) => ({
              width: big ? '100%' : '31.6%',
              aspectRatio: big ? 1.3 : 0.78,
              borderRadius: big ? radius.card : radius.lg,
              borderCurve: 'continuous',
              overflow: 'hidden',
              opacity: !photo && !next ? 0.45 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}
          >
            {photo ? (
              <PersonPhoto own position={i} version={photo.updatedAt} style={{ flex: 1 }} />
            ) : (
              <View
                style={{
                  flex: 1,
                  backgroundColor: next ? c.tintedFill : c.surface,
                  borderWidth: 1.5,
                  borderStyle: 'dashed',
                  borderColor: next ? `${c.tint}88` : c.separator,
                  borderRadius: big ? radius.card : radius.lg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                }}
              >
                <View
                  style={{
                    width: big ? 60 : 36,
                    height: big ? 60 : 36,
                    borderRadius: big ? 30 : 18,
                    backgroundColor: next ? c.tint : c.fillStrong,
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: next ? `0 10px 24px ${c.tint}55` : undefined,
                  }}
                >
                  <Icon name={big ? 'camera' : 'plus'} size={big ? 24 : 16} color={next ? '#FFFFFF' : c.secondaryLabel} weight="bold" />
                </View>
                {big ? (
                  <Text variant="headline" weight="800">
                    Add your main photo
                  </Text>
                ) : null}
              </View>
            )}
            {busy === i ? (
              <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.3)' }}>
                <ActivityIndicator color="#FFFFFF" />
              </View>
            ) : null}
            {big && photo ? (
              <View style={{ position: 'absolute', left: 12, top: 12, paddingHorizontal: 10, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center' }}>
                <Text variant="caption1" weight="700" style={{ color: '#FFFFFF' }}>
                  Main
                </Text>
              </View>
            ) : null}
            {photo?.discover ? (
              <View style={{ position: 'absolute', right: 8, top: 8, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: big ? 10 : 6, height: 22, borderRadius: 11, backgroundColor: c.tint }}>
                <Icon name="sparkles" size={10} color="#FFFFFF" />
                {big ? (
                  <Text variant="caption2" weight="800" style={{ color: '#FFFFFF' }}>
                    In Discover
                  </Text>
                ) : null}
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
