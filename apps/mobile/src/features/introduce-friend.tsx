import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated';
import type { FriendIntroductionView, IntroduceCandidate } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { messageFriend } from '@/lib/friend-chat';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import { DUR, EASE_IN, exitMs, stagger } from '@/ui/motion';
import { Banner, Button, haptic, Text } from '@/ui/primitives';
import { SearchField } from '@/ui/search-field';
import { Display, Em } from '@/ui/vibe';

const first = (n: string) => n.trim().split(/\s+/)[0] || n;

/* ─────────────────────────── The card in the chat ─────────────────────────── */

function Pill({ label, tone }: { label: string; tone: 'coral' | 'quiet' | 'sage' }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const bg = tone === 'coral' ? c.tintedFill : tone === 'sage' ? 'rgba(34, 181, 115, 0.14)' : c.fill;
  const fg = tone === 'coral' ? c.tint : tone === 'sage' ? c.green : c.secondaryLabel;
  return (
    <Animated.View
      key={label}
      entering={reduce ? undefined : FadeIn.duration(DUR.fast)}
      exiting={reduce ? undefined : FadeOut.duration(exitMs(DUR.fast))}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: bg }}
    >
      {tone === 'sage' ? <Icon name="check" size={11} color={fg} weight="bold" /> : null}
      <Text variant="caption1" weight="700" style={{ color: fg }}>
        {label}
      </Text>
    </Animated.View>
  );
}

/** A face in a ring, or a quiet outline while the friend isn't named yet. */
function Face({ userId }: { userId: string | null }) {
  const c = useColors();
  const size = 44;
  if (!userId) {
    return (
      <View
        accessible={false}
        style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.tertiaryLabel, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="personLine" size={20} color={c.secondaryLabel} />
      </View>
    );
  }
  return <PersonPhoto userId={userId} style={{ width: size, height: size, borderRadius: size / 2 }} />;
}

/**
 * An Introduce a Friend card (ADR 0080). The person introduced to says Sure before the friend is
 * named or asked. The introducer sees "waiting" until they're friends or it ends: never a no.
 */
export function IntroductionCard({
  intro,
  canAct,
  onChanged,
}: {
  intro: FriendIntroductionView | undefined;
  /** The chat is open and you may send here. */
  canAct: boolean;
  onChanged: (next?: FriendIntroductionView) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState<'sure' | 'no' | null>(null);
  const [error, setError] = useState<string>();

  if (!intro || intro.state === 'ENDED') {
    return (
      <View style={{ alignItems: 'center', paddingVertical: space.sm }}>
        <Text variant="footnote" color="tertiaryLabel">
          This introduction has ended
        </Text>
      </View>
    );
  }

  async function answer(sure: boolean) {
    if (!intro) return;
    setBusy(sure ? 'sure' : 'no');
    setError(undefined);
    try {
      const next = await api<FriendIntroductionView>(`/friend-introductions/${intro.id}/respond`, { method: 'POST', body: { sure } });
      if (sure) haptic.success();
      onChanged(next);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const friendName = intro.friend ? first(intro.friend.name) : null;
  const friends = intro.state === 'FRIENDS';
  const title = intro.mine
    ? friends
      ? `${friendName} and ${intro.to} are friends now`
      : `You introduced ${friendName} to ${intro.to}`
    : friends
      ? `You and ${friendName} are friends now`
      : `${intro.introducer} wants to introduce you to a friend`;
  const line = intro.mine
    ? friends
      ? null
      : 'You’ll see here when they’re friends.'
    : intro.state === 'ASKED'
      ? 'Say sure and they get a friend request from you. You’ll see who it is when they accept.'
      : intro.state === 'SENT'
        ? 'Request sent. You’ll see who it is when they accept.'
        : null;
  const pill = friends ? { label: 'Friends', tone: 'sage' as const } : intro.state === 'ASKED' && !intro.mine ? { label: 'For you', tone: 'coral' as const } : { label: 'Waiting', tone: 'quiet' as const };

  return (
    <Animated.View
      entering={reduce ? undefined : FadeInDown.duration(DUR.base).easing(EASE_IN)}
      style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, alignItems: 'center' }}
    >
      <Glass style={{ width: '100%', maxWidth: 380, borderRadius: 24, borderCurve: 'continuous', padding: space.lg, gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="introductions" size={15} color={c.secondaryLabel} />
            <Text variant="footnote" weight="600" color="secondaryLabel">
              Introduction
            </Text>
          </View>
          <Pill {...pill} />
        </View>

        <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.base).delay(stagger(1))} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Face userId={intro.friend?.userId ?? null} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline">{title}</Text>
            {line ? (
              <Text variant="footnote" color="secondaryLabel">
                {line}
              </Text>
            ) : null}
          </View>
        </Animated.View>

        {error ? <Banner message={error} inline /> : null}

        {intro.canAnswer && canAct ? (
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title="Sure" size="medium" busy={busy === 'sure'} disabled={!!busy} onPress={() => void answer(true)} style={{ flex: 1 }} />
            <Button title="No Thanks" kind="plain" size="medium" busy={busy === 'no'} disabled={!!busy} onPress={() => void answer(false)} />
          </View>
        ) : null}
        {friends && !intro.mine && intro.friend ? (
          <Button title={`Message ${friendName}`} size="medium" kind="tinted" icon="bubbleLine" onPress={() => void messageFriend(intro.friend!.userId)} />
        ) : null}
      </Glass>
    </Animated.View>
  );
}

/* ─────────────────────────── The picker ─────────────────────────── */

/** Pick one of your friends to introduce to the person you're chatting with. */
export function IntroduceSheet({
  visible,
  conversationId,
  otherName,
  onClose,
  onSent,
}: {
  visible: boolean;
  conversationId: string;
  otherName: string;
  onClose: () => void;
  onSent: (intro: FriendIntroductionView) => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} glass>
      {visible ? <Picker conversationId={conversationId} otherName={otherName} onSent={onSent} onClose={onClose} /> : null}
    </BottomSheet>
  );
}

function Picker({
  conversationId,
  otherName,
  onSent,
  onClose,
}: {
  conversationId: string;
  otherName: string;
  onSent: (intro: FriendIntroductionView) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [people, setPeople] = useState<IntroduceCandidate[] | null>(null);
  const [query, setQuery] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api<IntroduceCandidate[]>(`/conversations/${conversationId}/introductions/candidates`)
      .then(setPeople)
      .catch((e) => setError(errorMessage(e)));
  }, [conversationId]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (people ?? []).filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [people, query]);
  const chosen = people?.find((p) => p.userId === pick) ?? null;

  async function send() {
    if (!pick) return;
    setBusy(true);
    setError(undefined);
    try {
      const intro = await api<FriendIntroductionView>(`/conversations/${conversationId}/introductions`, { method: 'POST', body: { friendId: pick } });
      haptic.success();
      onSent(intro);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  // Never a dead end: nobody to introduce yet, so one tap to add a friend.
  if (people && !people.length) {
    return (
      <View style={{ gap: space.lg }}>
        <View style={{ gap: space.xs }}>
          <Display variant="title">
            {'Introduce a '}
            <Em>friend</Em>
          </Display>
          <Text variant="subheadline" color="secondaryLabel">
            {`Friends of yours who don’t know ${otherName} yet show up here.`}
          </Text>
        </View>
        <Button
          title="Add a Friend"
          icon="personAdd"
          onPress={() => {
            onClose();
            router.push('/friends/add');
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.xs }}>
        <Display variant="title">
          {'Introduce a '}
          <Em>friend</Em>
        </Display>
        <Text variant="subheadline" color="secondaryLabel">
          {`${otherName} says yes first. Then your friend gets a request from them.`}
        </Text>
      </View>
      {(people?.length ?? 0) > 6 ? <SearchField value={query} onChange={setQuery} placeholder="Search friends" /> : null}
      <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 2 }}>
          {list.map((p, i) => {
            const on = p.userId === pick;
            return (
              <Animated.View key={p.userId} entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(stagger(i)).easing(EASE_IN)}>
                <Pressable
                  onPress={() => {
                    haptic.tap();
                    setPick(on ? null : p.userId);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.md,
                    minHeight: 60,
                    paddingHorizontal: space.sm,
                    borderRadius: 16,
                    backgroundColor: on ? c.tintedFill : pressed ? c.fill : 'transparent',
                  })}
                >
                  <PersonPhoto userId={p.userId} style={{ width: 44, height: 44, borderRadius: 22 }} />
                  <Text variant="headline" style={{ flex: 1 }} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 12,
                      borderWidth: on ? 0 : 1.5,
                      borderColor: c.tertiaryLabel,
                      backgroundColor: on ? c.tint : 'transparent',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {on ? <Icon name="check" size={13} color={c.onTint} weight="bold" /> : null}
                  </View>
                </Pressable>
              </Animated.View>
            );
          })}
          {people && !list.length ? (
            <Text variant="subheadline" color="secondaryLabel" style={{ padding: space.sm }}>
              Try another name.
            </Text>
          ) : null}
        </View>
      </ScrollView>
      {chosen ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(DUR.fast)}>
          <Text variant="footnote" color="secondaryLabel">
            {`${otherName} won’t see who it is unless ${first(chosen.name)} accepts.`}
          </Text>
        </Animated.View>
      ) : null}
      {error ? <Banner message={error} inline /> : null}
      <Button title={chosen ? `Introduce ${first(chosen.name)}` : 'Choose a friend'} disabled={!chosen} busy={busy} onPress={() => void send()} />
    </View>
  );
}
