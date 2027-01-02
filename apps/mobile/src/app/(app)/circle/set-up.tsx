import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Redirect, Stack, router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  LinearTransition,
  ZoomIn,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { OwnedCircleSummary, ProfileDraftStatus, ProfileDraftView } from '@alarina/shared';
import { api, errorMessage, uploadJpeg } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { minePath, getActiveCircle } from '@/features/active-circle';
import { toUploadJpeg } from '@/features/upload-jpeg';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm, showActionSheet } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Banner, Button, haptic, Text } from '@/ui/primitives';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STATUS: Record<ProfileDraftStatus, { label: string; icon: IconName }> = {
  WAITING: { label: 'Waiting', icon: 'hourglass' },
  SHOWN: { label: 'Shown', icon: 'eye' },
  JOINED: { label: 'Joined', icon: 'check' },
};

/**
 * Set up a friend's profile (ADR 0055): one face photo, their name and email. They get an email
 * from you and decide; nothing is shown before they say yes. You never see a "no".
 */
/**
 * Not on iPhone (owner, 2026-12-21): App Store guideline 5.1.1(viii) forbids collecting someone's
 * details (here a friend's photo, name and email) that don't come from them. It stays on the web
 * and Android; an iPhone opening it by a link goes back to Add a Friend.
 */
export default function SetUpFriendScreen() {
  if (Platform.OS === 'ios') return <Redirect href="/friends/add" />;
  return <SetUpFriend />;
}

function SetUpFriend() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  // Which of your circles shows them: picked at the end, before sending (ADR 0056).
  const [circles, setCircles] = useState<OwnedCircleSummary[]>([]);
  const [circle, setCircle] = useState<string | undefined>(getActiveCircle() ?? undefined);
  useEffect(() => {
    void api<OwnedCircleSummary[]>('/circles/owned')
      .then((list) => {
        setCircles(list);
        setCircle((k) => (k && list.some((x) => x.id === k) ? k : list[0]?.id));
      })
      .catch(() => undefined);
  }, []);
  const { data, setData, refreshing, refresh } = useLoad(() =>
    api<ProfileDraftView[]>(minePath('/set-ups', circle)),
  );
  const [photo, setPhoto] = useState<string>();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState<string>();
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const noteRef = useRef<ComponentRef<typeof TextInput>>(null);

  const first = name.trim().split(/\s+/)[0] ?? '';
  const ready = !!photo && first.length > 0 && EMAIL.test(email.trim());

  async function pick(source: 'library' | 'camera') {
    setError(undefined);
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 5],
      quality: 1,
      exif: false,
    };
    if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
    const res =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    haptic.tap();
    setPhoto(await toUploadJpeg(res.assets[0]));
  }

  function choosePhoto() {
    haptic.tap();
    showActionSheet('Their photo', 'One clear photo of their face.', [
      { label: 'Choose from Photos', icon: 'photo', system: true, onPress: () => void pick('library') },
      { label: 'Take a Photo', icon: 'camera', system: true, onPress: () => void pick('camera') },
    ]);
  }

  async function send() {
    if (!ready || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const { id } = await uploadJpeg<{ id: string }>(minePath('/set-ups/photo', circle), photo!);
      const list = await api<ProfileDraftView[]>(`/circles/mine/set-ups/${id}/send`, {
        method: 'POST',
        body: {
          name: name.trim(),
          email: email.trim(),
          ...(note.trim() ? { message: note.trim() } : {}),
        },
      });
      haptic.success();
      setData(list);
      setSent(first);
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  function again() {
    setSent(undefined);
    setPhoto(undefined);
    setName('');
    setEmail('');
    setNote('');
  }

  function takeBack(d: ProfileDraftView) {
    const who = d.name?.split(' ')[0] ?? 'this';
    confirm(
      `Take back ${who === 'this' ? 'this profile' : `${who}’s profile`}?`,
      d.status === 'JOINED'
        ? 'They’ve joined, so their account stays theirs. This only clears it from your list.'
        : 'The link stops working, and anything shown is removed now.',
      'Take Back',
      () =>
        void api<ProfileDraftView[]>(`/circles/mine/set-ups/${d.id}`, { method: 'DELETE' })
          .then((next) => {
            haptic.success();
            setData(next);
          })
          .catch((e: unknown) => setError(errorMessage(e))),
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen options={{ title: 'Set Up a Friend' }} />
      <RefreshScroll
        onRefresh={refresh}
        refreshing={refreshing}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          padding: space.lg,
          paddingBottom: insets.bottom + 80,
          gap: space.xl,
        }}
      >
        {sent ? (
          <Animated.View
            entering={reduce ? undefined : FadeIn.duration(250)}
            style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxxl }}
          >
            <Animated.View
              entering={reduce ? undefined : ZoomIn.springify().damping(12)}
              style={{ width: 88, height: 88, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="checkCircle" size={72} color={c.green} />
            </Animated.View>
            <Text
              weight="800"
              align="center"
              style={{ fontSize: 28, lineHeight: 33, letterSpacing: -0.4, fontFamily: rounded }}
            >
              Sent to {sent}
            </Text>
            <Text
              variant="subheadline"
              color="secondaryLabel"
              align="center"
              style={{ maxWidth: 290 }}
            >
              {sent} gets an email from you. Nothing is shown until they say yes — you’ll see it
              here when they do.
            </Text>
            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
              <Button title="Set Up Another" kind="gray" onPress={again} />
              <Button title="Done" onPress={() => router.back()} />
            </View>
          </Animated.View>
        ) : (
          <>
            <Animated.View
              entering={reduce ? undefined : FadeInDown.duration(260)}
              style={{ gap: 6 }}
            >
              <Text
                weight="800"
                style={{ fontSize: 30, lineHeight: 35, letterSpacing: -0.5, fontFamily: rounded }}
              >
                Set them up.{'\n'}They say yes.
              </Text>
              <Text variant="subheadline" color="secondaryLabel">
                For the friend who’d never sign up alone.
              </Text>
            </Animated.View>

            <Pressable
              onPress={choosePhoto}
              accessibilityRole="button"
              accessibilityLabel={photo ? 'Change their photo' : 'Add their photo'}
              style={({ pressed }) => ({
                alignSelf: 'center',
                width: 220,
                aspectRatio: 4 / 5,
                borderRadius: radius.hero,
                borderCurve: 'continuous',
                overflow: 'hidden',
                transform: [{ scale: pressed ? 0.97 : 1 }],
                backgroundColor: photo ? c.fillStrong : c.surface,
                borderWidth: photo ? 0 : 2,
                borderStyle: 'dashed',
                borderColor: `${c.tint}80`,
              })}
            >
              {photo ? (
                <>
                  <Image
                    source={{ uri: photo }}
                    style={{ flex: 1 }}
                    contentFit="cover"
                    transition={200}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      right: 12,
                      bottom: 12,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: radius.capsule,
                      backgroundColor: 'rgba(0,0,0,0.55)',
                    }}
                  >
                    <Icon name="camera" size={13} color="#fff" />
                    <Text variant="footnote" weight="700" style={{ color: '#fff' }}>
                      Change
                    </Text>
                  </View>
                </>
              ) : (
                <View
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: space.sm,
                    padding: space.lg,
                  }}
                >
                  <Icon name="camera" size={34} color={c.tint} weight="regular" />
                  <Text variant="headline" weight="700" align="center">
                    Add their photo
                  </Text>
                  <Text variant="footnote" color="secondaryLabel" align="center">
                    One where we can see their face
                  </Text>
                </View>
              )}
            </Pressable>

            <View
              style={{
                borderRadius: radius.card - 6,
                borderCurve: 'continuous',
                backgroundColor: c.surface,
                overflow: 'hidden',
              }}
            >
              <Input
                icon="person"
                placeholder="Their first name"
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                textContentType="givenName"
                returnKeyType="next"
                onSubmitEditing={() => emailRef.current?.focus()}
              />
              <Divider />
              <Input
                ref={emailRef}
                icon="envelope"
                placeholder="Their email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                returnKeyType="next"
                onSubmitEditing={() => noteRef.current?.focus()}
              />
              <Divider />
              <Input
                ref={noteRef}
                icon="quote"
                placeholder="A note from you (optional)"
                value={note}
                onChangeText={setNote}
                maxLength={200}
                returnKeyType="done"
              />
            </View>

            {error ? <Banner message={error} /> : null}

            <View style={{ gap: space.sm }}>
              {[
                { icon: 'lock' as const, text: 'Nobody sees it until they say yes by email. Without a yes, their details are deleted' },
                { icon: 'eye' as const, text: 'Then only your circle, for 30 days' },
                { icon: 'hand' as const, text: 'You’re never told if they say no' },
              ].map((p) => (
                <View
                  key={p.text}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.sm,
                    paddingHorizontal: space.xs,
                  }}
                >
                  <Icon name={p.icon} size={14} color={c.secondaryLabel} />
                  <Text variant="footnote" color="secondaryLabel" style={{ flex: 1 }}>
                    {p.text}
                  </Text>
                </View>
              ))}
            </View>

            {circles.length > 1 ? (
              <View style={{ gap: space.sm }}>
                <Text variant="footnote" weight="700" color="secondaryLabel" style={{ marginHorizontal: space.xs }}>
                  SHOW THEM IN
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {circles.map((k) => {
                    const on = k.id === circle;
                    return (
                      <Pressable
                        key={k.id}
                        onPress={() => {
                          haptic.tap();
                          setCircle(k.id);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        style={({ pressed }) => ({
                          height: 40,
                          paddingHorizontal: 16,
                          borderRadius: 20,
                          justifyContent: 'center',
                          borderWidth: 1.5,
                          borderColor: on ? c.tint : c.separator,
                          backgroundColor: c.surface,
                          opacity: pressed ? 0.7 : 1,
                        })}
                      >
                        <Text variant="subheadline" weight="700" style={{ color: on ? c.tint : c.label }}>
                          {k.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <Button
              title={first ? `Send to ${first}` : 'Send'}
              onPress={() => void send()}
              disabled={!ready}
              busy={busy}
            />
          </>
        )}

        {data?.length ? (
          <Animated.View layout={reduce ? undefined : LinearTransition} style={{ gap: space.sm }}>
            <Text
              variant="title3"
              weight="800"
              style={{ fontFamily: rounded, marginHorizontal: space.xs }}
            >
              You’ve set up
            </Text>
            <View
              style={{
                borderRadius: radius.card - 6,
                borderCurve: 'continuous',
                backgroundColor: c.surface,
                overflow: 'hidden',
              }}
            >
              {data.map((d, i) => {
                const s = STATUS[d.status];
                const tone =
                  d.status === 'JOINED'
                    ? c.green
                    : d.status === 'SHOWN'
                      ? c.tint
                      : c.secondaryLabel;
                return (
                  <Pressable
                    key={d.id}
                    onPress={() => {
                      haptic.tap();
                      takeBack(d);
                    }}
                    accessibilityRole="button"
                    accessibilityHint="Take back"
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.md,
                      padding: space.md,
                      backgroundColor: pressed ? c.surfacePressed : 'transparent',
                      borderTopWidth: i ? 0.5 : 0,
                      borderTopColor: c.separator,
                    })}
                  >
                    <View style={{ flex: 1, minHeight: 40, justifyContent: 'center', gap: 1 }}>
                      <Text variant="headline" weight="600" numberOfLines={1}>
                        {d.name ?? 'Your friend'}
                      </Text>
                      <Text variant="footnote" color="secondaryLabel">
                        Sent {new Date(d.createdAt).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}
                      </Text>
                    </View>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: radius.capsule,
                        backgroundColor: d.status === 'WAITING' ? c.fill : `${tone}1F`,
                      }}
                    >
                      <Icon name={s.icon} size={11} color={tone} />
                      <Text variant="caption1" weight="700" style={{ color: tone }}>
                        {s.label}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>
        ) : null}
      </RefreshScroll>
    </KeyboardAvoidingView>
  );
}

function Divider() {
  const c = useColors();
  return <View style={{ height: 0.5, marginLeft: 52, backgroundColor: c.separator }} />;
}

type InputProps = React.ComponentProps<typeof TextInput> & { icon: IconName };
function Input({
  ref,
  icon,
  ...rest
}: InputProps & { ref?: React.Ref<ComponentRef<typeof TextInput>> }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingHorizontal: space.lg,
        minHeight: 54,
      }}
    >
      <Icon name={icon} size={17} color={c.tint} />
      <TextInput
        ref={ref}
        placeholderTextColor={c.placeholder}
        style={{ flex: 1, fontSize: 17, color: c.label, paddingVertical: 14 }}
        {...rest}
      />
    </View>
  );
}
