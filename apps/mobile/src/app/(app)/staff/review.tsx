import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { REVIEW_DECISION_REASONS, REVIEW_REASONS, type ReviewDecisionReason, type VerificationCase } from '@alarina/shared';
import { Choice, ErrorLine, Hint, StaffButton, StaffCard, Tabs, useStaffAction, when } from '@/features/staff-ui';
import { api, errorMessage } from '@/lib/api';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Text } from '@/ui/primitives';

const DECISIONS = Object.fromEntries(
  (Object.keys(REVIEW_DECISION_REASONS) as ReviewDecisionReason[]).map((k) => [k, `${REVIEW_DECISION_REASONS[k].decision === 'APPROVED' ? 'Approve' : 'Reject'}: ${REVIEW_DECISION_REASONS[k].label}`]),
) as Record<ReviewDecisionReason, string>;

/** Verification review (VERIFICATION_REVIEWER, ADR 0014): provider results only, never documents. */
export default function VerificationReview() {
  const c = useColors();
  const [scope, setScope] = useState<'OPEN' | 'DECIDED'>('OPEN');
  const [cases, setCases] = useState<VerificationCase[]>();
  const [choice, setChoice] = useState<Record<string, ReviewDecisionReason>>({});
  const [refreshing, setRefreshing] = useState(false);
  const { busy, error, setError, run, sheet } = useStaffAction();

  const load = useCallback(async () => {
    try {
      setCases(await api<VerificationCase[]>(`/admin/verifications?scope=${scope}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [scope, setError]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const decide = (id: string) =>
    run(id, async () => {
      const reason = choice[id];
      if (!reason) return;
      await api(`/admin/verifications/${id}/decision`, { method: 'POST', body: { reason } });
      await load();
    });

  return (
    <RefreshScroll
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      refreshing={refreshing}
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}
    >
      <Stack.Screen options={{ title: 'Verification Review' }} />
      <Tabs
        value={scope}
        options={[
          { key: 'OPEN', label: 'Awaiting review' },
          { key: 'DECIDED', label: 'Decided' },
        ]}
        onChange={(s) => {
          setCases(undefined);
          setScope(s);
        }}
      />
      <Hint>Check the result in the provider’s portal. Nothing here identifies the person. Every view and decision is logged.</Hint>
      <ErrorLine message={error} />
      {!cases ? null : cases.length === 0 ? (
        <Hint>Nothing here.</Hint>
      ) : (
        cases.map((k) => (
          <StaffCard key={k.id}>
            <Text variant="headline" weight="700">{k.reason ? REVIEW_REASONS[k.reason] : 'Provider result'}</Text>
            <Text variant="footnote" color="secondaryLabel">
              {k.provider} · {k.providerRef} · started {when(k.startedAt)}
            </Text>
            <Text variant="footnote" color="secondaryLabel">
              Result {k.resultCode ?? '—'} · date of birth matches: {k.dobMatches === null ? 'not returned' : k.dobMatches ? 'yes' : 'no'} · selfie: {k.selfieVerified ? 'yes' : 'no'}
              {k.duplicateOf.length ? ` · same document as ${k.duplicateOf.join(', ')}` : ''}
            </Text>
            {k.decision ? (
              <Text variant="subheadline" weight="600">
                {k.decision === 'APPROVED' ? 'Approved' : 'Rejected'}
                {k.decisionReason ? `: ${REVIEW_DECISION_REASONS[k.decisionReason].label}` : ''}
                {k.reviewedAt ? ` (${when(k.reviewedAt)})` : ''}
              </Text>
            ) : null}
            {scope === 'OPEN' ? (
              <View style={{ gap: space.sm, marginTop: space.xs }}>
                <Choice label="Decision" value={choice[k.id] ?? ''} options={DECISIONS} onChange={(v) => setChoice((s) => ({ ...s, [k.id]: v }))} />
                <View style={{ flexDirection: 'row' }}>
                  <StaffButton primary title="Record decision" busy={busy === k.id} disabled={!choice[k.id]} onPress={() => void decide(k.id)} />
                </View>
              </View>
            ) : null}
          </StaffCard>
        ))
      )}
      {sheet}
    </RefreshScroll>
  );
}
