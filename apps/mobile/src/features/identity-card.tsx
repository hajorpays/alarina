import * as Sharing from 'expo-sharing';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform, View } from 'react-native';
import { myInviteLink } from '@/lib/invite';
import { shareMessage } from '@/lib/share';
import { useSession } from '@/lib/session';
import { rounded, space } from '@/theme/tokens';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Button, haptic, Text } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';

/** Something to share (ADR 0072): your own level or badge, never anyone else. */
export interface Brag {
  icon: IconName;
  /** "Trusted Alárinà" */
  title: string;
  /** "Vouched for 5 friends" */
  line: string;
  since: string;
}

const CORAL = '#F2454B';
const W = 270;
const H = 480; // 9:16, a story

/** The card itself: flat coral, your first name, the badge, and where to find MyAlárinà. */
function Card({ brag, first }: { brag: Brag; first: string }) {
  return (
    <View style={{ width: W, height: H, borderRadius: 28, borderCurve: 'continuous', backgroundColor: CORAL, padding: 26, justifyContent: 'space-between', overflow: 'hidden' }}>
      {/* Two soft rings, the brand's "two people meeting through a friend", as quiet artwork. */}
      <View style={{ position: 'absolute', width: 340, height: 340, borderRadius: 170, borderWidth: 34, borderColor: 'rgba(255,255,255,0.08)', top: -120, right: -150 }} />
      <View style={{ position: 'absolute', width: 260, height: 260, borderRadius: 130, borderWidth: 26, borderColor: 'rgba(255,255,255,0.07)', bottom: -90, left: -120 }} />
      <Text weight="800" style={{ color: '#FFFFFF', fontSize: 17, letterSpacing: -0.4, fontFamily: rounded }}>
        MyAlárinà
      </Text>
      <View style={{ gap: 12 }}>
        <Icon name={brag.icon} size={54} color="#FFFFFF" />
        <Text weight="700" style={{ color: 'rgba(255,255,255,0.85)', fontSize: 15 }}>
          {/^the /i.test(brag.title) ? `${first} is` : `${first} is a`}
        </Text>
        <Text weight="800" style={{ color: '#FFFFFF', fontSize: 38, lineHeight: 42, letterSpacing: -1, fontFamily: rounded }}>
          {brag.title}
        </Text>
        <Text weight="600" style={{ color: 'rgba(255,255,255,0.9)', fontSize: 16, lineHeight: 22 }}>
          {brag.line}
        </Text>
      </View>
      <View style={{ gap: 4 }}>
        {brag.since ? (
          <Text weight="700" style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' }}>
            {`On MyAlárinà since ${brag.since}`}
          </Text>
        ) : null}
        <Text weight="600" style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>
          Love finds you through your people · myalarina.com
        </Text>
      </View>
    </View>
  );
}

/** A preview of the card with one button to share it as an image (or as text on the web). */
export function ShareBragSheet({ brag, onClose }: { brag: Brag | null; onClose: () => void }) {
  const { me } = useSession();
  const card = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const first = me?.preferredName?.trim().split(/\s+/)[0] || 'I';

  async function share() {
    if (!brag) return;
    haptic.tap();
    setBusy(true);
    try {
      if (Platform.OS !== 'web' && card.current && (await Sharing.isAvailableAsync())) {
        const { captureRef } = await import('react-native-view-shot');
        const uri = await captureRef(card.current as unknown as Parameters<typeof captureRef>[0], { format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: 1920 });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: brag.title, UTI: 'public.png' });
      } else {
        const link = await myInviteLink().catch(() => 'https://myalarina.com');
        const r = await shareMessage(`I’m a ${brag.title} on MyAlárinà 🎉 ${brag.line}.\n${link}`);
        if (r === 'copied') toast.success('Copied. Paste it anywhere.');
      }
    } catch {
      toast.error('Couldn’t share just now. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet visible={!!brag} onClose={onClose}>
      {brag ? (
        <View style={{ alignItems: 'center', gap: space.lg, paddingTop: space.md }}>
          <View ref={card} collapsable={false}>
            <Card brag={brag} first={first} />
          </View>
          <Text variant="footnote" color="secondaryLabel" align="center">
            Only your first name and this badge. Nothing about anyone else.
          </Text>
          <View style={{ alignSelf: 'stretch' }}>
            <Button title="Share" icon="share" busy={busy} onPress={() => void share()} />
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}
