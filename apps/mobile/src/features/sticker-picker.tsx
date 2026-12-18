import { Pressable, View } from 'react-native';
import { STICKER_KEYS, STICKERS, type StickerKey } from '@alarina/shared';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { haptic, Text } from '@/ui/primitives';

/** Our own stickers (ADR 0057): big emoji, sent without a bubble. */
export function StickerPicker({ visible, onClose, onSticker }: { visible: boolean; onClose: () => void; onSticker: (key: StickerKey) => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text variant="headline" weight="800" align="center">
        Stickers
      </Text>
      <Stickers onPick={onSticker} />
    </BottomSheet>
  );
}

export function Stickers({ onPick }: { onPick: (key: StickerKey) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.sm, paddingVertical: space.sm }}>
      {STICKER_KEYS.map((k) => (
        <Pressable
          key={k}
          onPress={() => {
            haptic.impact();
            onPick(k);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Send sticker ${STICKERS[k]}`}
          style={({ pressed }) => ({ width: '15.5%', aspectRatio: 1, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.fill : 'transparent', transform: [{ scale: pressed ? 0.9 : 1 }] })}
        >
          <Text style={{ fontSize: 36, lineHeight: 44 }}>{STICKERS[k]}</Text>
        </Pressable>
      ))}
    </View>
  );
}
