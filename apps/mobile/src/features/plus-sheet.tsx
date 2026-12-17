import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PlusFeature } from '@alarina/shared';
import { usePlus } from '@/lib/plus';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { ContinueButton } from '@/ui/onboard';
import { Text } from '@/ui/primitives';
import { Display, Em, PHOTOS, type PhotoName } from '@/ui/vibe';

/** What the sheet leads with, by the moment that opened it (ADR 0065 §5). */
const LEAD: Record<PlusFeature, { kicker: string; title: [string, string, string?] }> = {
  LIKES: { kicker: 'See who likes you', title: ['Answer the people who ', 'like you', ' first.'] },
  BEST_FIT: { kicker: 'Today’s Best Fit', title: ['Meet your ', 'best fit', ', every morning.'] },
  PRIVATE_MODE: { kicker: 'Private Mode', title: ['Be seen only by ', 'who you choose', '.'] },
  TRUST_FILTERS: { kicker: 'Trust filters', title: ['Meet people ', 'others vouch for', '.'] },
  TRAVEL: { kicker: 'Travel Mode', title: ['Meet singles ', 'before you land', '.'] },
  MORE_INTERESTED: { kicker: 'Keep going', title: ['Say Interested ', 'as often as you like', '.'] },
  UNDO: { kicker: 'Second thoughts', title: ['Take back a ', '“Not now”', '.'] },
  SECOND_LOOK: { kicker: 'A second look', title: ['See them ', 'one more time', '.'] },
  PASSES: { kicker: 'Circle passes', title: ['Browse circles ', 'for longer', '.'] },
  WEEK_NUMBERS: { kicker: 'Your week', title: ['See how your card ', 'is doing', '.'] },
};

const PHOTO: Partial<Record<PlusFeature, PhotoName>> = { LIKES: 'womanSmile', BEST_FIT: 'coupleStudio', PRIVATE_MODE: 'womanLocs', TRUST_FILTERS: 'friendsGreen', TRAVEL: 'coupleDenim' };

const PERKS: { icon: IconName; text: string }[] = [
  { icon: 'heartLine', text: 'See everyone who likes you' },
  { icon: 'sparklesLine', text: 'Today’s Best Fit, every morning' },
  { icon: 'privateEye', text: 'Private Mode and trust filters' },
  { icon: 'location', text: 'Travel Mode, unlimited Interested' },
];

/**
 * The one Plus offer (ADR 0065 §5): opened at the moment someone wants a Plus thing. One sheet,
 * one "Not now". Shows nothing while the paywall is off.
 */
export function PlusSheet({ feature, visible, onClose }: { feature: PlusFeature | null; visible: boolean; onClose: () => void }) {
  const c = useColors();
  const plus = usePlus();
  if (!plus?.paywall || plus.plus) return null;
  const lead = LEAD[feature ?? 'LIKES'];
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={{ gap: space.lg }}>
        <View style={{ height: 210, borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden' }}>
          <Image source={PHOTOS[PHOTO[feature ?? 'LIKES'] ?? 'coupleRedDress']} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} transition={200} />
          <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.85)']} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />
          <View style={{ position: 'absolute', top: space.lg, left: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="footnote" weight="800" style={{ color: '#FFFFFF', fontFamily: rounded }}>
              MyAlárinà
            </Text>
            <View style={{ paddingHorizontal: 8, height: 20, borderRadius: 10, justifyContent: 'center', backgroundColor: c.tint }}>
              <Text variant="caption2" weight="900" style={{ color: '#FFFFFF', letterSpacing: 1.3 }}>
                PLUS
              </Text>
            </View>
          </View>
          <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, gap: 2 }}>
            <Text variant="footnote" weight="800" style={{ color: 'rgba(255,255,255,0.8)', letterSpacing: 1.2, textTransform: 'uppercase' }}>
              {lead.kicker}
            </Text>
            <Display variant="title" style={{ color: '#FFFFFF' }}>
              {lead.title[0]}
              <Em>{lead.title[1]}</Em>
              {lead.title[2] ?? ''}
            </Display>
          </View>
        </View>
        <View style={{ gap: space.md }}>
          {PERKS.map((p) => (
            <View key={p.text} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Icon name={p.icon} size={22} color={c.tint} />
              <Text variant="body" weight="600">{p.text}</Text>
            </View>
          ))}
        </View>
        <View style={{ gap: space.sm }}>
          <ContinueButton
            title={plus.trialAvailable ? 'Try Plus free' : 'See Plus'}
            onPress={() => {
              onClose();
              router.push({ pathname: '/plus', params: { from: feature ?? 'LIKES' } });
            }}
          />
          <Pressable onPress={onClose} accessibilityRole="button" style={{ alignSelf: 'center', padding: space.md }}>
            <Text variant="body" weight="700" color="secondaryLabel">Not now</Text>
          </Pressable>
        </View>
      </View>
    </BottomSheet>
  );
}
