import { useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { LIKE_COMMENT_MAX, likeTargetKey, PROFILE_PROMPTS, type LikeTarget, type PersonCard } from '@alarina/shared';
import { radius, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Text } from '@/ui/primitives';

/**
 * A like on one photo or answer (ADR 0046), with an optional comment so it can start the
 * conversation. Only the person sees the comment.
 */
export function LikeSheet({
  person,
  target,
  busy,
  onSend,
  onClose,
}: {
  person: PersonCard;
  target: LikeTarget | null;
  busy: boolean;
  onSend: (liked: string, comment: string) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const [comment, setComment] = useState('');
  const answer = target?.kind === 'PROMPT' ? person.prompts.find((p) => p.prompt === target.prompt)?.answer : null;
  return (
    <BottomSheet
      visible={!!target}
      onClose={() => {
        setComment('');
        onClose();
      }}
    >
      {target ? (
        <View style={{ gap: space.md }}>
          {target.kind === 'PHOTO' ? (
            <PersonPhoto userId={person.userId} position={target.position} style={{ alignSelf: 'center', width: 150, height: 200, borderRadius: radius.card }} />
          ) : (
            <View style={{ padding: space.lg, gap: 6, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}>
              <Text variant="footnote" weight="800" color="secondaryLabel">{PROFILE_PROMPTS[target.prompt]}</Text>
              <Text variant="title3" weight="700">{answer}</Text>
            </View>
          )}
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder={`Add a comment for ${person.firstName} (optional)`}
            placeholderTextColor={c.placeholder}
            selectionColor={c.tint}
            maxLength={LIKE_COMMENT_MAX}
            multiline
            style={[typeRamp.body, { minHeight: 52, maxHeight: 110, paddingHorizontal: space.lg, paddingVertical: 14, borderRadius: 22, color: c.label, backgroundColor: c.surface }]}
          />
          <Pressable
            onPress={() => onSend(likeTargetKey(target), comment.trim())}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => ({ height: 54, borderRadius: 27, flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, opacity: pressed || busy ? 0.85 : 1 })}
          >
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Icon name="heart" size={16} color="#FFFFFF" />
                <Text variant="headline" weight="700" style={{ color: '#FFFFFF' }}>
                  {comment.trim() ? 'Send like and comment' : 'Send like'}
                </Text>
              </>
            )}
          </Pressable>
        </View>
      ) : null}
    </BottomSheet>
  );
}
