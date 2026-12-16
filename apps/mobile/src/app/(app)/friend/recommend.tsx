import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ACQUAINTANCE_DURATIONS, MAX_RECOMMENDATION_NOTE, NOMINEE_RELATIONSHIPS, type AcquaintanceDuration, type NomineeRelationship } from '@alarina/shared';
import { BigInput, LockLine, PhotoPage, Pick, PickGroup } from '@/features/vouch-ui';
import { api, errorMessage } from '@/lib/api';
import { space } from '@/theme/tokens';
import { ContinueButton, OnboardFrame } from '@/ui/onboard';
import { haptic } from '@/ui/primitives';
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
      await api('/recommendations/friend', { method: 'POST', body: { friendId: id, relationship, acquaintance, note: note.trim() || undefined } });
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
        footer={<ContinueButton title="Send recommendation" arrow={false} disabled={!relationship} busy={busy} onPress={() => void send()} />}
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
        <BigInput value={note} onChange={setNote} max={MAX_RECOMMENDATION_NOTE} multiline placeholder={`What makes ${first} special? (optional)`} label={`A few words about ${first} (optional)`} />
        <LockLine>{`Only ${first} sees this`}</LockLine>
      </OnboardFrame>
    </>
  );
}
