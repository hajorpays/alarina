import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { asMoment, inviteMessage, myInviteLink, shareInvite, useInvite } from '@/lib/invite';
import { usePlus } from '@/lib/plus';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { toast } from '@/ui/toast-store';
import { Button, haptic, Text } from '@/ui/primitives';

/**
 * Bring a friend (ADR 0071): what you both get, the message we wrote for you, and one button that
 * opens the share sheet. Opened when today's Interested run out (instead of asking for money),
 * from the companion after a milestone, and from You.
 */
export default function Invite() {
  const c = useColors();
  const moment = asMoment(useLocalSearchParams<{ moment?: string }>().moment);
  const offer = useInvite();
  const plus = usePlus();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    myInviteLink().then(setLink, () => undefined);
  }, []);

  const bonus = offer?.bonus ?? 0;
  const atCap = !!offer && offer.friendsThisWeek >= offer.friendsPerWeek;
  const title = moment === 'limit' ? 'You’ve used today’s Interested' : moment === 'matchmaker' ? 'Bring a matchmaker in' : 'Bring a friend in';
  const line =
    moment === 'matchmaker'
      ? 'Friends who know great single people can vouch for them and bring them in.'
      : bonus > 0
        ? `When a friend joins with your link and adds their photo, you both get ${bonus} extra Interested.`
        : 'Share MyAlárinà with a friend you’d vouch for.';

  async function send() {
    haptic.tap();
    setBusy(true);
    try {
      const r = await shareInvite(moment);
      if (r === 'copied') toast.success('Message copied. Paste it to a friend.');
      if (r === 'shared') haptic.success();
    } catch {
      toast.error('Couldn’t open sharing just now. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.xl, paddingTop: space.xxl, gap: space.xl }}>
      <View style={{ alignItems: 'center', gap: space.md }}>
        <Icon name="invite" size={40} color={c.tint} />
        <Text variant="title2" weight="800" align="center" accessibilityRole="header">
          {title}
        </Text>
        <Text variant="body" color="secondaryLabel" align="center">
          {line}
        </Text>
      </View>

      {bonus > 0 && moment !== 'matchmaker' ? (
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Perk label="You get" value={`+${bonus}`} />
          <Perk label="Your friend gets" value={`+${bonus}`} />
        </View>
      ) : null}

      {/* The message, so they see exactly what goes out. They can change it in WhatsApp or wherever. */}
      {link ? (
        <View style={{ gap: space.sm }}>
          <Text variant="footnote" weight="700" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
            We wrote it for you
          </Text>
          <View style={{ padding: space.lg, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface }}>
            <Text variant="subheadline">{inviteMessage(moment, link, bonus)}</Text>
          </View>
          <Text variant="footnote" color="tertiaryLabel">
            You can change it before you send it.
          </Text>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Button title="Send to a Friend" icon="share" busy={busy} disabled={!link} onPress={() => void send()} />
        {moment === 'limit' && plus?.paywall && !plus.plus ? <Button kind="plain" title="See Plus" onPress={() => router.replace('/plus')} /> : null}
        {moment === 'limit' ? <Button kind="plain" title="Wait Until Tomorrow" onPress={() => router.back()} /> : null}
      </View>

      {offer && offer.bonusLeft > 0 ? (
        <Text variant="footnote" color="secondaryLabel" align="center">
          {`You have ${offer.bonusLeft} extra Interested saved. They’re used after each day’s own.`}
        </Text>
      ) : null}
      {atCap && bonus > 0 ? (
        <Text variant="footnote" color="secondaryLabel" align="center">
          You’ve earned this week’s most. Friends who join still get theirs.
        </Text>
      ) : null}
    </ScrollView>
  );
}

function Perk({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: space.lg, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <Text variant="title1" weight="800" style={{ color: c.tint }}>
        {value}
      </Text>
      <Text variant="footnote" color="secondaryLabel">
        {label}
      </Text>
      <Text variant="caption1" color="tertiaryLabel">
        Interested
      </Text>
    </View>
  );
}
