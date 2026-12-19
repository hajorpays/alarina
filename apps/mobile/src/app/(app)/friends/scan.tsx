import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorMessage } from '@/lib/api';
import { camera } from '@/lib/native';
import { circleLinkToken, friendCodeFromLink, rememberCircleLink } from '@/lib/pending-link';
import { toast } from '@/ui/toast-store';
import { GlassButton } from '@/ui/kit';
import { Button, haptic, Text } from '@/ui/primitives';

/**
 * Scan a friend's QR (or a circle's): point the camera, and the request goes the moment it reads.
 * Nothing about who you scanned is stored on the phone.
 */
export default function ScanFriend() {
  const insets = useSafeAreaInsets();
  const cam = camera!;
  const [perm, ask] = cam.useCameraPermissions();
  const [status, setStatus] = useState<string>();
  const doneRef = useRef(false);

  async function read(data: string) {
    if (doneRef.current) return;
    const code = friendCodeFromLink(data);
    const circle = circleLinkToken(data);
    if (!code && !circle) {
      setStatus('That isn’t a MyAlárinà code. Try your friend’s.');
      return;
    }
    doneRef.current = true;
    haptic.success();
    if (circle) {
      rememberCircleLink(circle);
      router.replace(`/c/${circle}`);
      return;
    }
    try {
      const res = await api<{ status: 'SENT' | 'FRIENDS' }>('/friends/requests', { method: 'POST', body: { code } });
      toast.success(res.status === 'FRIENDS' ? 'You’re friends now.' : 'Request sent. You’ll be friends once they accept.');
      router.back();
    } catch (e) {
      haptic.warning();
      setStatus(errorMessage(e));
      // Let them try again in a moment.
      setTimeout(() => (doneRef.current = false), 1500);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Stack.Screen options={{ headerShown: false }} />
      {perm?.granted ? (
        <cam.CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => void read(data)} />
      ) : null}

      {/* The frame to aim with. */}
      <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 250, height: 250, borderRadius: 36, borderCurve: 'continuous', borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' }} />
        <Text variant="headline" weight="700" align="center" style={{ color: '#FFFFFF', marginTop: 28, paddingHorizontal: 40 }}>
          {perm?.granted ? 'Point at your friend’s QR' : ' '}
        </Text>
        {status ? (
          <Text variant="subheadline" align="center" style={{ color: 'rgba(255,255,255,0.8)', marginTop: 8, paddingHorizontal: 40 }}>
            {status}
          </Text>
        ) : null}
      </View>

      {perm && !perm.granted ? (
        <View style={{ position: 'absolute', left: 24, right: 24, bottom: insets.bottom + 32, gap: 12 }}>
          <Text variant="headline" weight="700" align="center" style={{ color: '#FFFFFF' }}>
            Allow the camera to scan a friend’s QR
          </Text>
          <Button title="Allow Camera" icon="camera" onPress={() => void ask()} />
        </View>
      ) : null}

      <View style={{ position: 'absolute', top: insets.top + 8, left: 16 }}>
        <GlassButton icon="close" label="Close" onPhoto onPress={() => router.back()} />
      </View>
    </View>
  );
}
