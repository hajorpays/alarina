import { useState } from 'react';
import { View } from 'react-native';
import { DISCOVER_PHOTOS, type ParticipantView } from '@alarina/shared';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Banner, Loading, Screen, Text, ErrorState } from '@/ui/primitives';
import { PhotoGrid } from '@/features/photo-grid';

/** Your photos: add, reorder, choose your main one and which show in Discover. */
export default function Photos() {
  const c = useColors();
  const { data, setData, error, refresh, refreshing, reload } = useLoad(() => api<ParticipantView>('/participants/me'));
  const [photoError, setPhotoError] = useState<string>();
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="photos" />;
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      {photoError ? <Banner message={photoError} /> : null}
      <PhotoGrid photos={data.photos} onChange={setData} onError={setPhotoError} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: space.xl, marginTop: space.lg }}>
        <Icon name="sparkles" size={13} color={c.tint} />
        <Text variant="footnote" color="secondaryLabel" style={{ flex: 1 }}>
          Up to {DISCOVER_PHOTOS} show in Discover. Tap a photo to change it.
        </Text>
      </View>
    </Screen>
  );
}
