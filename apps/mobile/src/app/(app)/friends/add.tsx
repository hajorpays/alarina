import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { shareMessage } from '@/lib/share';
import { forgetInviteLink } from '@/lib/invite';
import type { FriendCodeView, OwnedCircleSummary } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { camera, clipboard } from '@/lib/native';
import { friendCodeFromLink } from '@/lib/pending-link';
import { useSession } from '@/lib/session';
import { FriendQr } from '@/features/friend-qr';
import { PersonPhoto } from '@/ui/kit';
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


type Tab = 'ON' | 'NEW';

/**
 * Add a friend (ADR 0032, 0056): the one place to bring anyone in. Friends come first, and a
 * circle is filled only from your friends.
 * - On MyAlárinà: scan each other's QR, or share your link. You're friends once you both agree.
 * - Not on it yet: send a private link (a coordinator can also invite them to a circle), set up
 *   their profile (coordinators, ADR 0055), or invite them by email.
 * There's no search, so nobody can find you without your QR or link.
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
  const { me } = useSession();
  // Opened from a friend's link (…/f/ABCD1234): one tap sends the request.
  const { code: linked } = useLocalSearchParams<{ code?: string }>();
  const [sendable, setSendable] = useState(() => !!linked && /^[0-9A-Za-z]{8}$/.test(linked));
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState<string>();

  async function send(code: string) {
    setBusy('send');
    setError(undefined);
    setNotice(undefined);
    try {
      const res = await api<{ status: 'SENT' | 'FRIENDS' }>('/friends/requests', { method: 'POST', body: { code } });
      haptic.success();
      setSendable(false);
      setNotice(res.status === 'FRIENDS' ? "You're friends now." : "Sent. You'll be friends once they accept.");
    } catch (e) {
      haptic.warning();
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  // A friend's link sends the request as soon as it opens: opening it was the yes. A slip
  // costs nothing, since they still have to accept, and the request can be withdrawn.
  const autoSent = useRef(false);
  useEffect(() => {
    if (!sendable || !linked || autoSent.current) return;
    autoSent.current = true;
    void send(linked.toUpperCase());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens from a link
  }, []);

  async function reset() {
    setBusy('reset');
    try {
      const fresh = await api<FriendCodeView>('/friends/code/reset', { method: 'POST' });
      forgetInviteLink();
      setData((d) => (d ? { ...d, ...fresh } : d));
      haptic.success();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  /** A friend's link copied from WhatsApp or anywhere: read it from the clipboard and send. */
  async function pasteLink() {
    haptic.tap();
    const text = (await clipboard?.getStringAsync().catch(() => '')) ?? '';
    const code = friendCodeFromLink(text);
    if (!code) {
      setNotice(undefined);
      setError('Copy your friend’s MyAlárinà link first, then tap Paste.');
      return;
    }
    await send(code);
  }

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="form" />;
  const link = `${WEB_URL}/f/${data.code}`;
  const owned = data.owned;

  /** Your friend link: they sign up, open it, and send you a friend request in one tap. */
  const shareFriendLink = () =>
    void shareMessage(`Add me as a friend on MyAlárinà
${link}`).then((r) => r === 'copied' && toast.success('Link copied. Paste it to a friend.'));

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
          {/* Not on iPhone: App Store guideline 5.1.1(viii) (see circle/set-up.tsx). */}
          {owned.length && Platform.OS !== 'ios' ? (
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
      {/* Opened from a friend's link: the request goes by itself; a retry only if it didn't. */}
      {linked && sendable ? (
        <View style={{ padding: space.lg, gap: space.md, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}>
          <Text variant="title3" weight="800">
            {busy === 'send' ? 'Sending your friend request…' : 'Add your friend'}
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            From the link you opened. You&apos;re friends once they accept.
          </Text>
          {busy === 'send' ? null : <Button title="Try Again" icon="personAdd" disabled={!!busy} onPress={() => void send(linked.toUpperCase())} />}
        </View>
      ) : null}

      {/* Your QR: your face in the middle, so a friend knows it's you. */}
      <View style={{ alignItems: 'center', paddingVertical: space.xl, paddingHorizontal: space.lg, gap: space.md, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: '#FFFFFF' }}>
        <FriendQr value={link} size={232}>
          <View style={{ width: 62, height: 62, borderRadius: 31, borderWidth: 4, borderColor: '#FFFFFF', overflow: 'hidden', backgroundColor: '#FFFFFF' }}>
            <PersonPhoto own position={0} style={{ width: '100%', height: '100%' }} />
          </View>
        </FriendQr>
        <View style={{ alignItems: 'center', gap: 2 }}>
          <Text variant="title3" weight="800" style={{ color: '#111114' }}>
            {me?.preferredName ?? 'You'}
          </Text>
          <Text variant="subheadline" style={{ color: '#6E6E73' }}>
            Scan to add me on MyAlárinà
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {camera ? (
          <View style={{ flex: 1 }}>
            <Button
              title="Scan"
              icon="camera"
              onPress={() => {
                haptic.tap();
                router.push('/friends/scan');
              }}
            />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Button title="Share Link" icon="share" kind={camera ? 'tinted' : 'filled'} onPress={shareFriendLink} />
        </View>
      </View>

      {error ? <Banner message={error} /> : null}
      {notice ? <Banner message={notice} tone="green" /> : null}

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.xl }}>
        {clipboard ? (
          <Pressable onPress={() => void pasteLink()} disabled={!!busy} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, padding: space.sm, opacity: pressed ? 0.6 : 1 })}>
            <Icon name="link" size={15} color={c.tint} />
            <Text variant="subheadline" weight="700" style={{ color: c.tint }}>
              Paste a Link
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => confirm('Make a new QR?', 'Your old QR and link stop working. Friends you have stay friends.', 'New QR', () => void reset())}
          disabled={!!busy}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, padding: space.sm, opacity: pressed ? 0.6 : 1 })}
        >
          <Icon name="undo" size={15} color={c.secondaryLabel} />
          <Text variant="subheadline" weight="700" color="secondaryLabel">
            New QR
          </Text>
        </Pressable>
      </View>
      </>
      )}
    </RefreshScroll>
  );
}
