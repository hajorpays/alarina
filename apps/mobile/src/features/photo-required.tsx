import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ApiError, errorMessage, IS_WEB, PHOTO_UNREADABLE, uploadJpeg } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Banner, Button, haptic, Text } from '@/ui/primitives';
import { toUploadJpeg } from './upload-jpeg';
import { track } from '@/lib/telemetry';

/**
 * Everyone on MyAlárinà has a photo (ADR 0069). Signed in without one, this covers the whole app
 * until a photo is added: one clear step, with a way to sign out, never a dead end. The screens
 * underneath stay put, so a link you opened is waiting once the photo is in.
 */
export function PhotoRequired() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { refreshMe, signOut } = useSession();
  const [busy, setBusy] = useState<'library' | 'camera'>();
  const [error, setError] = useState<string>();

  async function add(from: 'library' | 'camera') {
    setError(undefined);
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [3, 4], quality: 1, exif: false };
    if (from === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError('Allow the camera in Settings, or choose a photo instead.');
    }
    try {
      // In a browser the picker itself refuses a file it can't recognise (some HEIC photos).
      const picked = await (from === 'camera' ? ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.front }) : ImagePicker.launchImageLibraryAsync(options)).catch(() => {
        throw new ApiError(0, 'PHOTO_UNREADABLE', PHOTO_UNREADABLE);
      });
      if (picked.canceled || !picked.assets[0]) return;
      setBusy(from);
      const jpeg = await toUploadJpeg(picked.assets[0]);
      try {
        await uploadJpeg(`/participants/me/photos/0`, jpeg);
      } finally {
        if (jpeg.startsWith('blob:')) URL.revokeObjectURL(jpeg);
      }
      haptic.success();
      track('photo_added', { main: true });
      await refreshMe();
    } catch (e) {
      // Why a photo was refused, as a code (no face, a group, too small, screening), for the funnel.
      if (e instanceof ApiError && e.code) track('photo_refused', { reason: e.code });
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Animated.View entering={FadeIn.duration(200)} style={[StyleSheet.absoluteFill, { backgroundColor: c.background, zIndex: 100, paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.lg, paddingHorizontal: space.xl }]}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <View style={{ width: 132, height: 132, borderRadius: 66, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderStyle: 'dashed', borderColor: c.tint }}>
          <Icon name="person" size={56} color={c.tint} weight="regular" />
        </View>
        <Text variant="title1" weight="800" align="center">
          Add your photo
        </Text>
        <Text variant="body" color="secondaryLabel" align="center" style={{ maxWidth: 320 }}>
          Everyone here shows a clear photo of their face, so people always know who they’re talking to. It shows wherever your name does.
        </Text>
        {/* Stays on the page: there's nowhere else to go until this is sorted. */}
        {error ? <Banner message={error} inline /> : null}
      </View>
      <View style={{ gap: space.md }}>
        <Button title="Choose a Photo" icon="photo" busy={busy === 'library'} disabled={!!busy} onPress={() => void add('library')} />
        {IS_WEB ? null : <Button title="Take a Photo" kind="tinted" icon="camera" busy={busy === 'camera'} disabled={!!busy} onPress={() => void add('camera')} />}
        <Button title="Sign Out" kind="plain" size="medium" disabled={!!busy} onPress={() => void signOut()} />
      </View>
    </Animated.View>
  );
}
