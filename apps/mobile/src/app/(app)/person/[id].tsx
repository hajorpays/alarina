import { router, useLocalSearchParams } from 'expo-router';
import { ID_CHECK } from '@/lib/config';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PROFILE_PROMPTS, type InterestResult, type LikeTarget, type PersonCard } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { likeById, personById } from '@/lib/people';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm, showActionSheet } from '@/ui/action-sheet';
import { memberEntry } from '@/lib/circle-people';
import { messageMember } from '@/lib/friend-chat';
import { reportPerson } from '@/features/report-person';
import { Icon, type IconName } from '@/ui/icon';
import { Banner, Button, haptic, Text } from '@/ui/primitives';
import { Chips, Detail, ImmersiveProfile } from '@/features/immersive-profile';
import { ConfirmedLines } from '@/features/vouch-confirms';
import { LikeSheet } from '@/features/like-sheet';
import { MatchSheet } from '@/features/match-sheet';
import { PersonPhoto } from '@/ui/kit';
import { track } from '@/lib/telemetry';

/**
 * A person's profile, opened from Discover (Not now / Interested) or Likes (Match / Decline).
 * Opens full screen; photos are the ones they chose for Discover, served through the protected
 * route (ADR 0031).
 */
export default function Person() {
  const c = useColors();
  const { id, from, interestId } = useLocalSearchParams<{ id: string; from?: 'discover' | 'likes' | 'circle'; interestId?: string }>();
  const person = personById(id);
  // Opened from a circle's member list (ADR 0053): you can message them, whatever you said before.
  // A profile shown before its owner joined (ADR 0055) can't be messaged yet.
  const entry = memberEntry(id);
  const member = entry?.card.setUpBy ? undefined : entry;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [match, setMatch] = useState<{ person: PersonCard; conversationId: string | null } | null>(null);
  const [likeTarget, setLikeTarget] = useState<LikeTarget | null>(null);
  const theirLike = from === 'likes' ? likeById(interestId) : undefined;

  if (!person) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, paddingTop: 120 }}>
        <Banner message="This profile isn't available any more." />
        <Button kind="plain" title="Back" onPress={() => router.back()} />
      </View>
    );
  }
  const p = person;

  async function run(fn: () => Promise<InterestResult>) {
    setBusy(true);
    setError(undefined);
    try {
      const res = await fn();
      if (res.matched) {
        haptic.success();
        setMatch({ person: p, conversationId: res.conversationId });
      } else router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const discover = (action: 'INTERESTED' | 'NOT_NOW', like?: { liked: string; comment: string }) =>
    run(async () => {
      const res = await api<InterestResult>(`/discover/${p.userId}`, {
        method: 'POST',
        body: { circleId: p.circleId, action, ...(like ? { liked: like.liked, ...(like.comment ? { comment: like.comment } : {}) } : {}) },
      });
      if (action === 'INTERESTED') track('interested_sent', { matched: !!res.matched, from: 'profile', withLike: !!like });
      return res;
    });
  const canLike = from === 'discover';
  const likePrompt = (prompt: LikeTarget) => {
    haptic.tap();
    setLikeTarget(prompt);
  };
  const message = async () => {
    if (!member || !p.circleId) return;
    haptic.tap();
    if (member.conversationId) return router.push(`/chats/${member.conversationId}`);
    setBusy(true);
    try {
      await messageMember(p.circleId, p.userId);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const more = () =>
    showActionSheet(p.firstName, undefined, [
      ...(member ? [{ label: member.conversationId ? `Open Chat with ${p.firstName}` : `Message ${p.firstName}`, icon: 'bubble' as const, onPress: () => void message() }] : []),
      { label: `Report ${p.firstName}`, destructive: true, onPress: () => reportPerson(p.firstName, p.userId, (blocked) => blocked && router.back()) },
    ]);
  const respond = (accept: boolean) => run(() => api<InterestResult>(`/interests/${interestId}/respond`, { method: 'POST', body: { accept } }));

  const actions =
    from === 'discover' ? (
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xxl }}>
        <Round icon="close" label="Not now" size={64} disabled={busy} onPress={() => void discover('NOT_NOW')} />
        <Round icon="heart" label="Interested" size={76} solid disabled={busy} onPress={() => void discover('INTERESTED')} />
      </View>
    ) : from === 'likes' && interestId ? (
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xxl }}>
        <Round icon="close" label="Decline" size={64} disabled={busy} onPress={() => confirm('Decline quietly?', `${p.firstName} won't be told.`, 'Decline', () => void respond(false))} />
        <Round icon="heart" label="Match" size={76} solid disabled={busy} onPress={() => void respond(true)} />
      </View>
    ) : from === 'circle' && member ? (
      <View style={{ paddingHorizontal: space.lg }}>
        <Button title={member.conversationId ? 'Open Chat' : `Message ${p.firstName}`} icon="bubble" busy={busy} onPress={() => void message()} />
      </View>
    ) : undefined;

  return (
    <>
      <ImmersiveProfile
        userId={p.userId}
        photos={p.photos?.length ? p.photos : [0]}
        name={p.firstName}
        age={p.age}
        work={p.work}
        location={p.location}
        badge={p.vouch}
        chips={
          p.intention || (ID_CHECK && p.verified) ? (
            <>
              {ID_CHECK && p.verified ? <Pill icon="shield" label="ID verified" /> : null}
              {p.intention ? <Pill label={p.intention} /> : null}
            </>
          ) : null
        }
        onLikePhoto={canLike ? (position) => likePrompt({ kind: 'PHOTO', position }) : undefined}
        actions={
          actions ? (
            <View style={{ gap: space.md }}>
              {theirLike?.liked || theirLike?.comment ? <TheirLike like={theirLike} person={p} /> : null}
              {error ? <View style={{ paddingHorizontal: space.lg }}><Banner message={error} /></View> : null}
              {actions}
            </View>
          ) : undefined
        }
        onClose={() => router.back()}
        onMore={member || from === 'circle' ? more : undefined}
      >
        {error && !actions ? <Banner message={error} /> : null}
        {p.confirms.length ? (
          <Detail title="Someone who knows them">
            <ConfirmedLines items={p.confirms} />
          </Detail>
        ) : null}
        {p.bio ? (
          <Detail title="About">
            <Text variant="body" style={{ fontSize: 18, lineHeight: 26 }}>
              {p.bio}
            </Text>
          </Detail>
        ) : null}
        {p.prompts.map((q) => (
          <View key={q.prompt} style={{ padding: space.lg, gap: 6, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}>
            <Text variant="footnote" weight="800" color="secondaryLabel" style={{ paddingRight: canLike ? 44 : 0 }}>
              {PROFILE_PROMPTS[q.prompt]}
            </Text>
            <Text weight="700" style={{ fontSize: 22, lineHeight: 28, paddingRight: canLike ? 44 : 0 }}>
              {q.answer}
            </Text>
            {canLike ? (
              <Pressable
                onPress={() => likePrompt({ kind: 'PROMPT', prompt: q.prompt })}
                accessibilityRole="button"
                hitSlop={8}
                accessibilityLabel={`Interested: like ${p.firstName}’s answer`}
                style={({ pressed }) => ({ position: 'absolute', right: space.md, bottom: space.md, width: 42, height: 42, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.88 : 1 }] })}
              >
                <Icon name="heartOutline" size={24} color={c.tint} />
              </Pressable>
            ) : null}
          </View>
        ))}
        {p.intention ? (
          <Detail title="Looking for">
            <Chips items={[p.intention]} tint />
          </Detail>
        ) : null}
        {p.interests.length ? (
          <Detail title="Interests">
            <Chips items={p.interests} />
          </Detail>
        ) : null}
        {p.vouch?.trim() ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: c.surface }}>
            <Icon name="shield" size={16} color={c.tint} />
            <Text variant="subheadline" weight="600" style={{ flex: 1 }}>
              {p.vouch}
            </Text>
          </View>
        ) : null}
        <Text variant="footnote" color="tertiaryLabel">
          Photos are private to this circle. Please don&apos;t screenshot or share them.
        </Text>
      </ImmersiveProfile>

      <LikeSheet
        person={p}
        target={likeTarget}
        busy={busy}
        onClose={() => setLikeTarget(null)}
        onSend={(liked, comment) => {
          setLikeTarget(null);
          void discover('INTERESTED', { liked, comment });
        }}
      />

      <MatchSheet
        match={match}
        myPhotoVersion={null}
        onClose={() => {
          setMatch(null);
          router.back();
        }}
      />
    </>
  );
}

/** What they liked of yours, and what they said (ADR 0046). */
function TheirLike({ like, person }: { like: NonNullable<ReturnType<typeof likeById>>; person: PersonCard }) {
  const c = useColors();
  const t = like.liked?.target;
  return (
    <View style={{ marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}>
      {t?.kind === 'PHOTO' ? (
        <PersonPhoto own position={t.position} style={{ width: 44, height: 56, borderRadius: 10 }} />
      ) : (
        <View style={{ width: 28, alignItems: 'center' }}>
          <Icon name="heart" size={20} color={c.label} weight="regular" />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="footnote" weight="700" color="secondaryLabel" numberOfLines={2}>
          {t?.kind === 'PHOTO' ? `${person.firstName} liked your photo` : t?.kind === 'PROMPT' ? `${person.firstName} liked your answer: “${like.liked?.answer}”` : `${person.firstName} said`}
        </Text>
        {like.comment ? (
          <Text variant="body" weight="600" numberOfLines={3}>
            {like.comment}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Pill({ label, icon }: { label: string; icon?: IconName }) {
  return (
    <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(18,18,22,0.5)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' }}>
      {icon ? <Icon name={icon} size={12} color="#FFFFFF" /> : null}
      <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
        {label}
      </Text>
    </View>
  );
}

/** Readable on any photo: dark frosted for Not now, solid coral for Interested. */
function Round({ icon, label, size, solid, disabled, onPress }: { icon: IconName; label: string; size: number; solid?: boolean; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: solid ? c.tint : 'rgba(18,18,22,0.6)',
        borderWidth: solid ? 0 : StyleSheet.hairlineWidth,
        borderColor: 'rgba(255,255,255,0.4)',
        shadowColor: solid ? c.tint : '#000',
        shadowOpacity: 0.4,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        elevation: 6,
        opacity: disabled ? 0.5 : 1,
        transform: [{ scale: pressed ? 0.9 : 1 }],
      })}
    >
      <Icon name={icon} size={size * 0.4} color="#FFFFFF" />
    </Pressable>
  );
}
