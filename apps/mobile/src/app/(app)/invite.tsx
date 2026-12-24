import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { asMoment, inviteMessage, myInviteLink, shareInvite, useInvite } from '@/lib/invite';
import { usePlus } from '@/lib/plus';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { toast } from '@/ui/toast-store';
import { rowIn } from '@/ui/motion';
import { Button, haptic, Text } from '@/ui/primitives';
import { Display, PHOTOS } from '@/ui/vibe';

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

  const reduce = useReducedMotion();
  const steps = showPerk
    ? [
        { icon: 'share' as const, label: 'Send your link', sub: 'To a friend you’d vouch for' },
        { icon: 'camera' as const, label: 'They join and add a photo', sub: 'It takes a minute' },
        { icon: 'heart' as const, label: `You both get +${bonus} Interested`, sub: 'Saved for whenever you need them' },
      ]
    : [];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingTop: space.xl, paddingBottom: space.xxxl, gap: space.xl }}>
      {/* A real photo of friends, with you and the place your friend fills on top of it. */}
      <Animated.View entering={rowIn(0, reduce)} style={{ height: 248, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fill }}>
        <Image source={PHOTOS[moment === 'matchmaker' ? 'coupleSeated' : 'friendsGreen']} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.62)']} style={StyleSheet.absoluteFill} />
        <View style={{ flex: 1, justifyContent: 'flex-end', padding: space.lg, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <PersonPhoto own position={0} style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 3, borderColor: '#FFFFFF' }} />
            <View style={{ width: 64, height: 64, borderRadius: 32, marginLeft: -14, borderWidth: 2, borderStyle: 'dashed', borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' }}>
              <Icon name="plus" size={24} color="#FFFFFF" weight="bold" />
            </View>
            <View style={{ flex: 1 }} />
            {showPerk ? (
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, paddingHorizontal: 14, height: 34, alignSelf: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: c.tint }}>
                <Text variant="headline" weight="800" style={{ color: c.onTint, lineHeight: 34 }}>{`+${bonus}`}</Text>
                <Text variant="footnote" weight="700" style={{ color: c.onTint, opacity: 0.9 }}>each</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Animated.View>

      <Animated.View entering={rowIn(1, reduce)} style={{ gap: space.xs, paddingHorizontal: space.xs }}>
        <Display variant="title">{title}</Display>
        <Text variant="body" color="secondaryLabel">
          {line}
        </Text>
      </Animated.View>

      {steps.length ? (
        <Animated.View entering={rowIn(2, reduce)} style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, paddingVertical: space.sm }}>
          {steps.map((st, i) => (
            <View key={st.label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
              <View style={{ width: 28, alignItems: 'center' }}>
                <Icon name={st.icon} size={20} color={c.tint} />
              </View>
              <View style={{ flex: 1, paddingVertical: 2 }}>
                <Text variant="headline" weight="700">
                  {st.label}
                </Text>
                <Text variant="footnote" color="secondaryLabel">
                  {st.sub}
                </Text>
              </View>
              <Text variant="title3" weight="800" style={{ color: c.tertiaryLabel }}>
                {i + 1}
              </Text>
            </View>
          ))}
        </Animated.View>
      ) : null}

      {/* The message as it will look in their chat, so nothing is a surprise. */}
      {link ? (
        <Animated.View entering={rowIn(3, reduce)} style={{ gap: space.sm }}>
          <Text variant="footnote" weight="700" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.6, marginLeft: space.xs }}>
            Your message
          </Text>
          <View style={{ alignSelf: 'flex-end', maxWidth: '92%', padding: space.lg, borderRadius: 22, borderBottomRightRadius: 6, borderCurve: 'continuous', backgroundColor: c.tint }}>
            <Text variant="subheadline" style={{ color: c.onTint }}>{inviteMessage(moment, link, bonus)}</Text>
          </View>
          <Text variant="footnote" color="tertiaryLabel" align="right">
            You can change it before you send it.
          </Text>
        </Animated.View>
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

