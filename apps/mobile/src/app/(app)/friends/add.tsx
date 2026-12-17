import { router, useLocalSearchParams } from 'expo-router';
import { useState, Fragment } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { shareMessage } from '@/lib/share';
import type { FriendCodeView, OwnedCircleSummary } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { useLoad } from '@/lib/use-load';
import { usePlus } from '@/lib/plus';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm, showActionSheet } from '@/ui/action-sheet';
import { shareCircleLink } from '@/features/circle-link';
import { Segmented } from '@/features/circle-ui';
import { InviteOption } from '@/features/invite-option';
import { toast } from '@/ui/toast-store';
import { Icon } from '@/ui/icon';
import { Banner, Button, haptic, Loading, Text, ErrorState } from '@/ui/primitives';

/** "AB3K9XQ2" → "AB3K-9XQ2": easier to read out. */
const pretty = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

type Tab = 'ON' | 'NEW';

/**
 * Add a friend (ADR 0032, 0056): the one place to bring anyone in. Friends come first, and a
 * circle is filled only from your friends.
 * - On MyAlárinà: share your private code, or enter theirs. You're friends once you both agree.
 * - Not on it yet: send a private link (a coordinator can also invite them to a circle), set up
 *   their profile (coordinators, ADR 0055), or invite them by email.
 * There's no search, so nobody can find you without your code.
 */
export default function AddFriends() {
  const c = useColors();
  const plus = usePlus();
  const { data, setData, error, setError, refreshing, refresh, reload } = useLoad(async () => {
    const [code, owned] = await Promise.all([api<FriendCodeView>('/friends/code'), api<OwnedCircleSummary[]>('/circles/owned').catch(() => [])]);
    return { ...code, owned };
  });
  const [tab, setTab] = useState<Tab>('ON');
  const [sharing, setSharing] = useState(false);
  // Opened from a friend's link (…/f/ABCD1234): their code is filled in, ready to send.
  const { code: linked } = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(() => (linked && /^[0-9A-Za-z]{8}$/.test(linked) ? pretty(linked.toUpperCase()) : ''));
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState<string>();

  async function send() {
    setBusy('send');
    setError(undefined);
    setNotice(undefined);
    try {
      const res = await api<{ status: 'SENT' | 'FRIENDS' }>('/friends/requests', { method: 'POST', body: { code } });
      haptic.success();
      setCode('');
      setNotice(res.status === 'FRIENDS' ? "You're friends now." : "Sent. You'll be friends once they accept.");
    } catch (e) {
      haptic.warning();
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  async function reset() {
    setBusy('reset');
    try {
      const fresh = await api<FriendCodeView>('/friends/code/reset', { method: 'POST' });
      setData((d) => (d ? { ...d, ...fresh } : d));
      haptic.success();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="form" />;
  const mine = pretty(data.code);
  const typed = code.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const owned = data.owned;

  /** Your friend link: they sign up, open it, and send you a friend request in one tap. */
  const shareFriendLink = () =>
    void shareMessage(`Add me as a friend on MyAlárinà. My code is ${mine}
${WEB_URL}/f/${data.code}`).then((r) => r === 'copied' && toast.success('Link copied. Paste it to a friend.'));

  /** A coordinator can also invite them to a circle; opening it makes you friends first. */
  function sendLink() {
    haptic.tap();
    if (!owned.length) return shareFriendLink();
    showActionSheet('Invite them to a circle too?', 'Either way, you become friends first. A circle invite waits for their yes.', [
      ...owned.map((k) => ({
        label: k.name,
        icon: 'people' as const,
        system: true,
        onPress: () => {
          setSharing(true);
          void shareCircleLink(k.id).finally(() => setSharing(false));
        },
      })),
      { label: 'Just as a Friend', icon: 'personAdd' as const, system: true, onPress: shareFriendLink },
    ]);
  }

  const referralDays = plus?.referralDays ?? 0;
  return (
    <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingTop: space.xl, paddingBottom: 80, gap: space.xl }} keyboardShouldPersistTaps="handled">
      <View style={{ marginHorizontal: -space.lg }}>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { key: 'ON', label: 'On MyAlárinà' },
            { key: 'NEW', label: 'Not on it yet' },
          ]}
        />
      </View>

      {tab === 'NEW' ? (
        <View style={{ gap: space.md }}>
          <InviteOption
            icon="link"
            title="Send a private link"
            body={owned.length ? 'Share it on WhatsApp or anywhere. You can invite them to a circle too.' : 'Share it on WhatsApp or anywhere. They sign up and you’re friends.'}
            // Bring a friend, both get a few days of Plus (ADR 0066), only while referrals are on.
            tag={referralDays ? `You both get ${referralDays} days of Plus` : undefined}
            busy={sharing}
            onPress={sendLink}
          />
          {owned.length ? (
            <InviteOption
              icon="camera"
              title="Set up their profile"
              body="Add their photo, name and email, and pick a circle. They say yes by email — no app needed."
              tag="Easiest for shy friends"
              onPress={() => {
                haptic.tap();
                router.push('/circle/set-up');
              }}
            />
          ) : null}
          <Pressable
            onPress={() => {
              haptic.tap();
              router.push('/nominate');
            }}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: space.md, opacity: pressed ? 0.6 : 1 })}
          >
            <Icon name="envelope" size={15} color={c.tint} />
            <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
              Invite by email instead
            </Text>
          </Pressable>
        </View>
      ) : (
      <>
      {/* Your code */}
      <View style={{ borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden' }}>
        <View style={{ position: 'absolute', inset: 0, backgroundColor: '#1C1C1E' }} />
        <View style={{ position: 'absolute', right: -50, top: -50, width: 180, height: 180, borderRadius: 90, borderWidth: 20, borderColor: 'rgba(242,69,75,0.55)' }} />
        <View style={{ position: 'absolute', left: -30, bottom: -60, width: 140, height: 140, borderRadius: 70, borderWidth: 16, borderColor: 'rgba(255,255,255,0.1)' }} />
        <View style={{ padding: space.xl, gap: space.lg }}>
          <Text variant="subheadline" weight="700" style={{ color: 'rgba(255,255,255,0.75)' }}>
            Your friend code
          </Text>
          <View accessible accessibilityLabel={`Your code: ${data.code.split('').join(' ')}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {data.code.split('').map((ch, i) => (
              <Fragment key={i}>
                {i === 4 ? <View style={{ width: 8, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.45)' }} /> : null}
                <View style={{ flex: 1, maxWidth: 42, aspectRatio: 0.78, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)' }}>
                  <Text weight="800" allowFontScaling={false} adjustsFontSizeToFit numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 24 }}>
                    {ch}
                  </Text>
                </View>
              </Fragment>
            ))}
          </View>
          <Text variant="footnote" style={{ color: 'rgba(255,255,255,0.7)' }}>
            Share it only with people you know. Nobody can find you without it.
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Pressable
              onPress={() => void shareMessage(`Add me as a friend on MyAlárinà. My code is ${mine}
${WEB_URL}/f/${data.code}`).then((r) => r === 'copied' && setNotice('Copied. Paste it to a friend.'))}
              accessibilityRole="button"
              accessibilityLabel="Share your code"
              style={({ pressed }) => ({ flex: 1, height: 46, borderRadius: 23, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.85 : 1 })}
            >
              <Icon name="share" size={15} color="#111114" />
              <Text variant="headline" weight="800" style={{ color: '#111114' }}>
                Share Code
              </Text>
            </Pressable>
            <Pressable
              onPress={() => confirm('Make a new code?', 'Your old code stops working. Friends you have stay friends.', 'New Code', () => void reset())}
              disabled={!!busy}
              accessibilityRole="button"
              accessibilityLabel="Make a new code"
              style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}
            >
              <Icon name="undo" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Their code */}
      <View style={{ gap: space.md }}>
        <View style={{ gap: 2, paddingHorizontal: space.xs }}>
          <Text variant="title3" weight="800">
            Got a friend&apos;s code?
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            Enter it and they&apos;ll get a request.
          </Text>
        </View>
        <TextInput
          value={code}
          onChangeText={(v) => setCode(v.toUpperCase())}
          placeholder="ABCD-1234"
          placeholderTextColor={c.tertiaryLabel}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={12}
          accessibilityLabel="Friend code"
          style={{ height: 64, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface, color: c.label, textAlign: 'center', fontSize: 26, fontWeight: '800', letterSpacing: 3 }}
        />
        {error ? <Banner message={error} /> : null}
        {notice ? <Banner message={notice} tone="green" /> : null}
        <Button title={busy === 'send' ? 'Sending…' : 'Send Friend Request'} icon="personAdd" disabled={typed.length !== 8 || !!busy} onPress={() => void send()} />
      </View>
      </>
      )}
    </RefreshScroll>
  );
}
