import { Pressable, View } from 'react-native';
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

/**
 * What the + in a chat opens: a short grid of what you can send. Only what the app really
 * supports (photos and videos, the camera, our stickers); no location, contacts or files
 * (ADR 0052, 0057). Bare icons, no coloured discs (docs/brand.md › Icons).
 */
export function AttachSheet({ visible, options, onClose }: { visible: boolean; options: AttachOption[]; onClose: () => void }) {
  const c = useColors();
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg, paddingVertical: space.md }}>
        {options.map((o) => (
          <Pressable
            key={o.key}
            onPress={() => {
              haptic.tap();
              onClose();
              // Let the sheet finish closing first: iOS won't open the photo picker over a closing sheet.
              setTimeout(o.onPress, 350);
            }}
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
