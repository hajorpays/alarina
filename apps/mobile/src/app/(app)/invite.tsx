import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { asMoment, inviteMessage, myInviteLink, shareInvite, useInvite } from '@/lib/invite';
import { usePlus } from '@/lib/plus';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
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

  const showPerk = bonus > 0 && moment !== 'matchmaker';

  async function copy() {
    if (!link) return;
    haptic.tap();
    await Clipboard.setStringAsync(link).catch(() => undefined);
    toast.success('Link copied');
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.xl, paddingTop: space.xxxl, gap: space.xxl }}>
      {/* You, a dashed thread, and the empty place your friend fills. */}
      <View style={{ alignItems: 'center', gap: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <PersonPhoto own position={0} style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 3, borderColor: c.background }} />
          <View style={{ width: 54, borderTopWidth: 2, borderStyle: 'dashed', borderColor: c.tint, marginHorizontal: -2 }} />
          <View style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 2, borderStyle: 'dashed', borderColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="plus" size={30} color={c.tint} weight="bold" />
          </View>
        </View>
        {showPerk ? (
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs, paddingHorizontal: space.lg, paddingVertical: space.xs, borderRadius: radius.capsule, backgroundColor: c.tint }}>
            <Text variant="headline" weight="800" style={{ color: c.onTint }}>{`+${bonus} Interested`}</Text>
            <Text variant="subheadline" weight="600" style={{ color: c.onTint, opacity: 0.85 }}>each</Text>
          </View>
        ) : null}
        <View style={{ gap: space.xs }}>
          <Text variant="largeTitle" weight="800" align="center" accessibilityRole="header" style={{ letterSpacing: -0.6 }}>
            {title}
          </Text>
          <Text variant="body" color="secondaryLabel" align="center">
            {line}
          </Text>
        </View>
      </View>

      {showPerk ? (
        <View style={{ flexDirection: 'row', borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, paddingVertical: space.lg }}>
          <Step n="1" label="Send your link" />
          <Step n="2" label="They add a photo" />
          <Step n="3" label={`You both get +${bonus}`} last />
        </View>
      ) : null}

      {/* The message as it will look in their chat, so nothing is a surprise. */}
      {link ? (
        <View style={{ gap: space.sm }}>
          <Text variant="footnote" weight="700" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
            Your message
          </Text>
          <View style={{ alignSelf: 'flex-end', maxWidth: '92%', padding: space.lg, borderRadius: 22, borderBottomRightRadius: 6, borderCurve: 'continuous', backgroundColor: c.tint }}>
            <Text variant="subheadline" style={{ color: c.onTint }}>{inviteMessage(moment, link, bonus)}</Text>
          </View>
          <Text variant="footnote" color="tertiaryLabel" align="right">
            You can change it before you send it.
          </Text>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Button title="Send to a Friend" icon="share" busy={busy} disabled={!link} onPress={() => void send()} />
        <Button kind="gray" title="Copy Link" icon="link" disabled={!link} onPress={() => void copy()} />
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

/** One step of three: a coral numeral (no disc behind it) and a short line. */
function Step({ n, label, last }: { n: string; label: string; last?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: space.xxs, paddingHorizontal: space.xs, borderRightWidth: last ? 0 : 1, borderColor: c.separator }}>
      <Text variant="title2" weight="800" style={{ color: c.tint }}>
        {n}
      </Text>
      <Text variant="footnote" weight="600" align="center">
        {label}
      </Text>
    </View>
  );
}
