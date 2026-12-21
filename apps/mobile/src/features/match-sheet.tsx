import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { PersonCard } from '@alarina/shared';
import { radius, space } from '@/theme/tokens';
import { BottomSheet } from '@/ui/bottom-sheet';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { Button, haptic, Text } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';
import { shareInvite, useInvite } from '@/lib/invite';

/** "It's a match": both said Interested, so a private chat is open. */
export function MatchSheet({
  match,
  myPhotoVersion,
  onClose,
}: {
  match: { person: PersonCard; conversationId: string | null } | null;
  myPhotoVersion: string | null;
  onClose: () => void;
}) {
  const c = useColors();
  const invite = useInvite();
  return (
    <BottomSheet visible={!!match} onClose={onClose}>
        {match ? (
          <View style={{ alignItems: 'center', paddingTop: space.lg }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.xxl }}>
              <Animated.View entering={FadeIn.delay(80).duration(180)} style={{ transform: [{ rotate: '-8deg' }] }}>
                <PersonPhoto own version={myPhotoVersion} style={{ width: 120, height: 160, borderRadius: radius.card, borderWidth: 4, borderColor: c.background }} />
              </Animated.View>
              <Animated.View entering={FadeIn.delay(200).duration(180)} style={{ marginLeft: -28, transform: [{ rotate: '8deg' }] }}>
                <PersonPhoto userId={match.person.userId} style={{ width: 120, height: 160, borderRadius: radius.card, borderWidth: 4, borderColor: c.background }} />
              </Animated.View>
              <View style={{ position: 'absolute', left: '50%', bottom: -22, marginLeft: -26, width: 52, height: 52, borderRadius: 26, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="heart" size={24} color="#FFFFFF" />
              </View>
            </View>
            <Text variant="title1" weight="800" align="center">
              It&apos;s a match
            </Text>
            <Text variant="body" color="secondaryLabel" align="center" style={{ marginTop: space.sm, marginBottom: space.xl }}>
              You and {match.person.firstName} both said yes. Say hello in your private chat.
            </Text>
            <View style={{ alignSelf: 'stretch', gap: space.sm }}>
              {match.conversationId ? (
                <Button
                  title="Say Hello"
                  icon="bubble"
                  onPress={() => {
                    const id = match.conversationId!;
                    onClose();
                    router.navigate(`/chats/${id}`);
                  }}
                />
              ) : null}
              <Button kind="plain" title="Keep Looking" onPress={onClose} />
            </View>
            {/* The happiest moment to tell a friend (ADR 0071). The message never says who. */}
            {invite?.bonus ? (
              <Pressable
                onPress={() => {
                  haptic.tap();
                  void shareInvite('match').then((r) => r === 'copied' && toast.success('Message copied. Paste it to a friend.'));
                }}
                accessibilityRole="button"
                accessibilityLabel={`Tell a friend. You both get ${invite.bonus} extra Interested`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg, paddingVertical: space.sm, opacity: pressed ? 0.5 : 1 })}
              >
                <Icon name="invite" size={16} color={c.tint} />
                <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
                  Tell a friend
                </Text>
                <Text variant="subheadline" color="secondaryLabel">
                  {`· you both get ${invite.bonus} Interested`}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
    </BottomSheet>
  );
}
