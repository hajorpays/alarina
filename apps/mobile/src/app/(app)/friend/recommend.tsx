import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { confirmsComplete, type VouchConfirm, ACQUAINTANCE_DURATIONS, MAX_RECOMMENDATION_NOTE, NOMINEE_RELATIONSHIPS, type AcquaintanceDuration, type NomineeRelationship } from '@alarina/shared';
import { ConfirmList } from '@/features/vouch-confirms';
import { BigInput, LockLine, PhotoPage, Pick, PickGroup } from '@/features/vouch-ui';
import { api, errorMessage } from '@/lib/api';
import { rounded, space } from '@/theme/tokens';
import { ContinueButton, OnboardFrame } from '@/ui/onboard';
import { haptic, Text } from '@/ui/primitives';
import { Em } from '@/ui/vibe';

/**
 * Recommend a friend (ADR 0064): an approved recommender vouches for a friend. They decide
 * whether to accept; once they do, they can start meeting people. Full screen.
 */
export default function RecommendFriend() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const first = (name ?? 'your friend').split(' ')[0];
  const [relationship, setRelationship] = useState<NomineeRelationship>();
  const [acquaintance, setAcquaintance] = useState<AcquaintanceDuration>();
  const [confirms, setConfirms] = useState<VouchConfirm[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);
  const header = <Stack.Screen options={{ headerShown: false }} />;

  async function send() {
    if (!relationship || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api('/recommendations/friend', { method: 'POST', body: { friendId: id, relationship, acquaintance, confirms, note: note.trim() || undefined } });
      haptic.success();
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <>
        {header}
        <PhotoPage
          photo="coupleTeal"
          kicker="Sent"
          title={
            <>
              You vouched for <Em>{first}</Em>.
            </>
          }
          line={`Once ${first} accepts, they’re in.`}
        >
          <View style={{ paddingHorizontal: space.lg }}>
            <ContinueButton title="Done" arrow={false} onPress={() => router.back()} />
          </View>
        </PhotoPage>
      </>
    );
  }

  return (
    <>
      {header}
      <OnboardFrame
        title={
          <>
            Vouch for <Em>{first}</Em>
          </>
        }
        intro="Your name stands behind them."
        error={error}
        footer={<ContinueButton title="Send recommendation" arrow={false} disabled={!relationship || !confirmsComplete(confirms)} busy={busy} onPress={() => void send()} />}
      >
        <PickGroup title={`How do you know ${first}?`}>
          {(Object.keys(NOMINEE_RELATIONSHIPS) as NomineeRelationship[]).map((k) => (
            <Pick key={k} label={NOMINEE_RELATIONSHIPS[k]} on={relationship === k} onPress={() => setRelationship(k)} />
          ))}
        </PickGroup>
        <PickGroup title="For how long?">
          {(Object.keys(ACQUAINTANCE_DURATIONS) as AcquaintanceDuration[]).map((k) => (
            <Pick key={k} label={ACQUAINTANCE_DURATIONS[k]} on={acquaintance === k} onPress={() => setAcquaintance(acquaintance === k ? undefined : k)} />
          ))}
        </PickGroup>
        <View style={{ marginHorizontal: space.xl, marginBottom: space.xxl, gap: space.md }}>
          <Text variant="headline" weight="700" style={{ fontFamily: rounded }}>
            What can you vouch for?
          </Text>
          <ConfirmList value={confirms} onChange={setConfirms} />
        </View>
        <BigInput value={note} onChange={setNote} max={MAX_RECOMMENDATION_NOTE} multiline placeholder={`What makes ${first} special? (optional)`} label={`A few words about ${first} (optional)`} />
        <LockLine>{`Your ticks show without your name, once ${first} accepts. Only ${first} sees your words.`}</LockLine>
      </OnboardFrame>
    </>
  );
}
