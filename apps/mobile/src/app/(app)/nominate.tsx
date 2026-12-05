import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import {
  ACQUAINTANCE_DURATIONS,
  ANONYMOUS_SENDER,
  NOMINEE_RELATIONSHIPS,
  normalizeEmail,
  type AcquaintanceDuration,
  type CreateNominationResponse,
  type NomineeRelationship,
  type ShareDetails,
} from '@alarina/shared';
import { shareMessage } from '@/lib/share';
import { api, errorMessage } from '@/lib/api';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { ToggleRow } from '@/ui/forms';
import { Icon } from '@/ui/icon';
import { Banner, Button, ChoiceRow, Field, haptic, Screen, Section, Text } from '@/ui/primitives';

const NAME = /^\p{L}[\p{L}\p{M}' .-]{0,39}$/u;

export default function Nominate() {
  const c = useColors();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState<NomineeRelationship>();
  const [acquaintance, setAcquaintance] = useState<AcquaintanceDuration>();
  const [message, setMessage] = useState('');
  const [hideMyName, setHideMyName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sentTo, setSentTo] = useState<string>();
  // A link you share yourself (WhatsApp, anywhere) is the default; email is the fallback,
  // and the only way to stay unnamed (ADR 0045).
  const [byEmail, setByEmail] = useState(false);
  const [link, setLink] = useState<{ name: string; share: ShareDetails }>();

  const valid = NAME.test(name.trim()) && (!byEmail || !!normalizeEmail(email)) && !!relationship;

  async function send() {
    setError(undefined);
    if (!NAME.test(name.trim())) return fail("Enter your friend's first name (letters only).");
    if (byEmail && !normalizeEmail(email)) return fail('Enter a valid email address, like tolu@example.com.');
    if (!relationship) return fail('Choose how you know them.');
    setBusy(true);
    try {
      const res = await api<CreateNominationResponse>('/nominations', {
        method: 'POST',
        body: {
          nomineeName: name.trim(),
          relationship,
          ...(byEmail ? { email: email.trim(), channel: 'EMAIL' } : { channel: 'LINK' }),
          ...(acquaintance ? { acquaintance } : {}),
          ...(message.trim() ? { message: message.trim() } : {}),
          ...(byEmail && hideMyName ? { hideMyName: true } : {}),
        },
      });
      haptic.success();
      if (res.share) setLink({ name: name.trim(), share: res.share });
      else setSentTo(name.trim());
    } catch (e) {
      fail(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function fail(msg: string) {
    setError(msg);
    haptic.warning();
  }

  if (link) return <LinkReady name={link.name} share={link.share} />;

  if (sentTo) {
    return (
      <>
        <Stack.Screen options={{ title: '', headerLeft: () => null, headerRight: () => null }} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxxl, gap: space.md, backgroundColor: c.background }}>
          <Icon name="checkCircle" size={64} color={c.green} weight="regular" />
          <Text variant="title1" align="center" style={{ marginTop: space.md }}>
            Invitation sent
          </Text>
          <Text variant="body" color="secondaryLabel" align="center">
            We emailed {sentTo} a private invitation from you. Only they can accept it, and nobody else is told either way.
          </Text>
          <View style={{ alignSelf: 'stretch', marginTop: space.xxl }}>
            <Button title="Done" onPress={() => router.back()} />
          </View>
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerLeft: () => <Button kind="plain" size="small" title="Cancel" onPress={() => router.back()} />,
          headerRight: () => (
            <Button kind="plain" size="small" title={byEmail ? 'Send' : 'Create'} onPress={() => void send()} busy={busy} disabled={!valid} />
          ),
        }}
      />
      <Screen contentStyle={{ paddingTop: space.lg }}>
        <Text variant="subheadline" color="secondaryLabel" style={{ marginHorizontal: space.xl, marginBottom: space.xl }}>
          {byEmail
            ? 'They’ll get a discreet email invitation from you. They choose whether to join.'
            : 'You’ll get a private link to send on WhatsApp or anywhere. They choose whether to join.'}
        </Text>

        {error ? <Banner message={error} /> : null}

        <Section header="Your friend">
          <Field label="First name" placeholder="Tolu" value={name} onChangeText={setName} autoCapitalize="words" textContentType="givenName" maxLength={40} />
          {byEmail ? (
          <Field
            label="Email"
            placeholder="tolu@example.com"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          ) : null}
        </Section>
        <Pressable
          onPress={() => {
            haptic.tap();
            setByEmail((v) => !v);
          }}
          hitSlop={8}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginHorizontal: space.xl, marginTop: -space.md, marginBottom: space.xl, opacity: pressed ? 0.6 : 1 })}
        >
          <Icon name={byEmail ? 'link' : 'envelope'} size={13} color={c.tint} />
          <Text variant="subheadline" weight="600" style={{ color: c.tint }}>
            {byEmail ? 'Share a link instead' : 'Send by email instead'}
          </Text>
        </Pressable>

        <Section header="How you know them">
          {(Object.keys(NOMINEE_RELATIONSHIPS) as NomineeRelationship[]).map((k) => (
            <ChoiceRow key={k} title={NOMINEE_RELATIONSHIPS[k]} selected={relationship === k} onSelect={() => setRelationship(k)} />
          ))}
        </Section>

        <Section header="For how long (optional)">
          {(Object.keys(ACQUAINTANCE_DURATIONS) as AcquaintanceDuration[]).map((k) => (
            <ChoiceRow
              key={k}
              title={ACQUAINTANCE_DURATIONS[k]}
              selected={acquaintance === k}
              onSelect={() => setAcquaintance(acquaintance === k ? undefined : k)}
            />
          ))}
        </Section>

        <Section header="A note from you (optional)" footer={`${message.length}/500 · Included in the invitation.`}>
          <Field
            placeholder="I thought of you because…"
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={500}
          />
        </Section>

        {byEmail ? (
        <Section
          footer={
            hideMyName
              ? `The invitation will say "${ANONYMOUS_SENDER[relationship ?? 'FRIEND']} has sent you a private invitation". Leave your name out of the note too. Alárinà still keeps a private record that it was you, to prevent misuse.`
              : 'Your first name is shown so they know it is from someone they trust.'
          }
        >
          <ToggleRow label="Don't tell them it was me" value={hideMyName} onChange={setHideMyName} />
        </Section>
        ) : null}

        <View style={{ paddingHorizontal: space.lg }}>
          <Button title={byEmail ? 'Send Invitation' : 'Create Invite Link'} icon={byEmail ? 'invite' : 'link'} onPress={() => void send()} busy={busy} disabled={!valid} />
        </View>
      </Screen>
    </>
  );
}

/** The link is ready: send it on WhatsApp, or anywhere else. It's shown once. */
function LinkReady({ name, share }: { name: string; share: ShareDetails }) {
  const c = useColors();
  const [shared, setShared] = useState(false);
  const whatsapp = async () => {
    haptic.tap();
    try {
      await Linking.openURL(share.whatsappUrl);
      setShared(true);
    } catch {
      if ((await shareMessage(share.message)) === 'shared') setShared(true);
    }
  };
  const more = async () => {
    haptic.tap();
    if ((await shareMessage(share.message)) === 'shared') setShared(true);
  };
  return (
    <>
      <Stack.Screen options={{ title: '', headerLeft: () => null, headerRight: () => null }} />
      <View style={{ flex: 1, justifyContent: 'center', padding: space.xl, gap: space.lg, backgroundColor: c.background }}>
        <View style={{ alignItems: 'center', gap: space.md }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tintedFill }}>
            <Icon name="link" size={26} color={c.tint} />
          </View>
          <Text variant="title1" align="center">
            {`${name}’s invite is ready`}
          </Text>
          <Text variant="body" color="secondaryLabel" align="center">
            Send it to them yourself. It can be used once.
          </Text>
        </View>
        <View style={{ padding: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface }}>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={4}>
            {share.message}
          </Text>
        </View>
        <View style={{ gap: space.sm }}>
          <Pressable
            onPress={() => void whatsapp()}
            accessibilityRole="button"
            style={({ pressed }) => ({ height: 54, borderRadius: 27, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#25D366', opacity: pressed ? 0.88 : 1 })}
          >
            <Icon name="send" size={16} color="#FFFFFF" />
            <Text variant="headline" weight="700" style={{ color: '#FFFFFF' }}>
              Send on WhatsApp
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void more()}
            accessibilityRole="button"
            style={({ pressed }) => ({ height: 50, borderRadius: 25, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, opacity: pressed ? 0.8 : 1 })}
          >
            <Icon name="share" size={15} color={c.label} />
            <Text variant="headline" weight="600">
              More ways to share
            </Text>
          </Pressable>
          <Button kind="plain" title={shared ? 'Done' : 'I’ll send it later'} onPress={() => router.back()} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
          <Icon name="lock" size={10} color={c.tertiaryLabel} />
          <Text variant="caption1" color="tertiaryLabel">
            {`Send it only to ${name}. It's shown once.`}
          </Text>
        </View>
      </View>
    </>
  );
}
