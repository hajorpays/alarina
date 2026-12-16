import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import {
  REMOVE_NOTE_MAX,
  REMOVE_REASONS,
  type OwnerMemberView,
  type RemoveReason,
} from '@alarina/shared';
import { radius, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

const ICONS: Record<RemoveReason, IconName> = {
  NO_LONGER_SINGLE: 'heart',
  ASKED_TO_LEAVE: 'exit',
  NOT_A_FIT: 'people',
  BEHAVIOUR: 'flag',
  INACTIVE: 'clock',
  OTHER: 'pencil',
};

/**
 * "Remove Tola?": their photo, a reason to pick (or type, for "Something else"), then one red
 * button. The reason stays on MyAlárinà's record only; they're never told it. No approval needed.
 * Mount it with a `key` per person so each opening starts fresh.
 */
export function RemoveSheet({
  member,
  onClose,
  onRemove,
}: {
  member: OwnerMemberView | null;
  onClose: () => void;
  onRemove: (m: OwnerMemberView, reason: RemoveReason, note?: string) => void;
}) {
  const c = useColors();
  const [reason, setReason] = useState<RemoveReason | null>(null);
  const [note, setNote] = useState('');
  const first = member?.name.split(' ')[0] ?? '';
  const typed = note.trim();
  const ok = !!reason && (reason !== 'OTHER' || typed.length >= 3);
  const typing = reason === 'OTHER';

  return (
    <BottomSheet visible={!!member} onClose={onClose}>
      {member ? (
        <View style={{ gap: space.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#F2454B',
              }}
            >
              <Text weight="800" style={{ color: '#FFFFFF', fontSize: 20 }}>
                {first.charAt(0).toUpperCase()}
              </Text>
              {member.photoCount ? (
                <PersonPhoto
                  userId={member.userId}
                  style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]}
                />
              ) : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text weight="800" style={{ fontSize: 22, lineHeight: 27 }}>
                {`Remove ${first}?`}
              </Text>
              <Text variant="subheadline" color="secondaryLabel">
                They stop showing in your circle.
              </Text>
            </View>
          </View>

          {typing ? (
            // "Something else": the text box takes the place of the reasons. Back returns to them.
            <Animated.View key="typing" entering={FadeIn.duration(160)} style={{ gap: space.sm }}>
              <Text
                variant="footnote"
                weight="700"
                color="secondaryLabel"
                style={{ letterSpacing: 0.4, paddingHorizontal: space.xs }}
              >
                WHY? · SOMETHING ELSE
              </Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                autoFocus
                multiline
                maxLength={REMOVE_NOTE_MAX}
                placeholder="Type the reason"
                placeholderTextColor={c.placeholder}
                style={[
                  typeRamp.body,
                  {
                    minHeight: 120,
                    padding: space.md,
                    borderRadius: radius.lg,
                    borderCurve: 'continuous',
                    backgroundColor: c.surface,
                    color: c.label,
                    textAlignVertical: 'top',
                  },
                ]}
              />
              <Text variant="caption2" color="tertiaryLabel" align="right">
                {`${note.length}/${REMOVE_NOTE_MAX}`}
              </Text>
            </Animated.View>
          ) : (
            <Animated.View key="reasons" entering={FadeIn.duration(160)} style={{ gap: space.sm }}>
              <Text
                variant="footnote"
                weight="700"
                color="secondaryLabel"
                style={{ letterSpacing: 0.4, paddingHorizontal: space.xs }}
              >
                WHY?
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {(Object.keys(REMOVE_REASONS) as RemoveReason[]).map((r) => {
                  const on = reason === r;
                  return (
                    <Pressable
                      key={r}
                      onPress={() => {
                        haptic.tap();
                        setReason(r);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      style={({ pressed }) => ({
                        width: '48.5%',
                        minHeight: 56,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        paddingHorizontal: 12,
                        borderRadius: radius.lg,
                        borderCurve: 'continuous',
                        borderWidth: 1.5,
                        borderColor: on ? c.red : 'transparent',
                        backgroundColor: on ? `${c.red}14` : c.surface,
                        opacity: pressed ? 0.75 : 1,
                      })}
                    >
                      <View
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 15,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: on ? c.red : c.fill,
                        }}
                      >
                        <Icon name={ICONS[r]} size={13} color={on ? '#FFFFFF' : c.secondaryLabel} />
                      </View>
                      <Text
                        variant="subheadline"
                        weight={on ? '700' : '600'}
                        numberOfLines={2}
                        style={{ flex: 1, color: on ? c.red : c.label }}
                      >
                        {REMOVE_REASONS[r]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Animated.View>
          )}

          <View style={{ gap: space.xs }}>
            <Pressable
              disabled={!ok}
              onPress={() => {
                haptic.warning();
                onRemove(member, reason!, reason === 'OTHER' ? typed : undefined);
              }}
              accessibilityRole="button"
              accessibilityState={{ disabled: !ok }}
              style={({ pressed }) => ({
                height: 54,
                borderRadius: 27,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: ok ? c.red : c.fillStrong,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <Text
                variant="headline"
                weight="700"
                style={{ color: ok ? '#FFFFFF' : c.secondaryLabel }}
              >
                {!reason
                  ? 'Choose a reason'
                  : reason === 'OTHER' && !ok
                    ? 'Type the reason'
                    : `Remove ${first}`}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => (typing ? setReason(null) : onClose())}
              accessibilityRole="button"
              style={({ pressed }) => ({
                height: 46,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text variant="headline" weight="600" color="secondaryLabel">
                {typing ? 'Back' : 'Cancel'}
              </Text>
            </Pressable>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              <Icon name="lock" size={10} color={c.tertiaryLabel} />
              <Text variant="caption1" color="tertiaryLabel">
                {`Only MyAlárinà sees the reason. ${first} isn’t told.`}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}
