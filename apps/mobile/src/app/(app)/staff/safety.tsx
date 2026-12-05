import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { TextInput, View } from 'react-native';
import {
  ACCESS_PURPOSES,
  REPORT_CATEGORIES,
  SAFETY_ACTIONS,
  SAFETY_REASON_CODES,
  type AccessPurpose,
  type AppealQueueItem,
  type SafetyAction,
  type SafetyCaseView,
  type SafetyQueueItem,
  type SafetyReasonCode,
} from '@alarina/shared';
import { Choice, ErrorLine, Hint, StaffButton, StaffCard, Tabs, useStaffAction, when } from '@/features/staff-ui';
import { api, errorMessage } from '@/lib/api';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Text } from '@/ui/primitives';

type Scope = 'OPEN' | 'RESOLVED' | 'APPEALS';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Safety review (SAFETY_REVIEWER, ADR 0016/0020): pseudonymous reports; a case opens only with a logged reason. */
export default function SafetyReview() {
  const c = useColors();
  const [scope, setScope] = useState<Scope>('OPEN');
  const [items, setItems] = useState<SafetyQueueItem[]>();
  const [appeals, setAppeals] = useState<AppealQueueItem[]>();
  const [opened, setOpened] = useState<SafetyCaseView>();
  const [purpose, setPurpose] = useState<AccessPurpose | ''>('');
  const [action, setAction] = useState<SafetyAction | ''>('');
  const [reason, setReason] = useState<SafetyReasonCode | ''>('');
  const [note, setNote] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const { busy, error, setError, run, sheet } = useStaffAction();

  const load = useCallback(async () => {
    try {
      if (scope === 'APPEALS') setAppeals(await api<AppealQueueItem[]>('/admin/appeals'));
      else setItems(await api<SafetyQueueItem[]>(`/admin/reports?status=${scope}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [scope, setError]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const open = (id: string) =>
    run(`open-${id}`, async () => {
      setOpened(await api<SafetyCaseView>(`/admin/reports/${id}/open`, { method: 'POST', body: { purpose } }));
      setAction('');
      setReason('');
      setNote('');
    });
  const resolve = () =>
    run('resolve', async () => {
      if (!opened || !action || !reason) return;
      setOpened(await api<SafetyCaseView>(`/admin/reports/${opened.id}/resolve`, { method: 'POST', body: { action, reasonCode: reason, note: note.trim() || undefined } }));
      await load();
    });
  const reinstate = () =>
    run('reinstate', async () => {
      if (!opened || !reason) return;
      await api('/admin/safety/reinstate', { method: 'POST', body: { subjectRef: opened.subjectRef, reasonCode: reason } });
      setOpened(undefined);
      await load();
    });
  const decide = (id: string, decision: 'KEEP' | 'REVERSE') =>
    run(`${id}-${decision}`, async () => {
      await api(`/admin/appeals/${id}/decide`, { method: 'POST', body: { decision } });
      await load();
    });

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (opened) {
    const k = opened;
    return (
      <RefreshScroll contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}>
        <Stack.Screen options={{ title: 'Case', headerBackVisible: false, headerLeft: () => <Text variant="body" weight="600" style={{ color: c.tint }} onPress={() => setOpened(undefined)}>Queue</Text> }} />
        <View style={{ gap: 4, paddingHorizontal: space.xs }}>
          <Text variant="title2" weight="800">
            {REPORT_CATEGORIES[k.category]}
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            Person {k.subjectRef} · reported {when(k.createdAt)} · {plural(k.reportsAgainstSubject, 'report')} in total
          </Text>
        </View>
        <ErrorLine message={error} />

        <StaffCard>
          <Text variant="headline" weight="700">What the reporter told us</Text>
          <Text variant="body">{k.details ?? 'No details given.'}</Text>
        </StaffCard>

        <StaffCard>
          <Text variant="headline" weight="700">Messages shared ({k.evidence.length})</Text>
          {k.evidence.length === 0 ? (
            <Text variant="subheadline" color="secondaryLabel">None. They had not messaged.</Text>
          ) : (
            k.evidence.map((m, i) => (
              <View key={i} style={{ padding: space.md, gap: 2, borderRadius: radius.lg, backgroundColor: m.from === 'REPORTED' ? `${c.red}14` : c.fill }}>
                <Text variant="caption1" weight="600" color="secondaryLabel">
                  {m.from === 'REPORTED' ? 'Reported person' : 'Reporter'} · {when(m.sentAt)}
                </Text>
                <Text variant="subheadline">{m.text}</Text>
              </View>
            ))
          )}
        </StaffCard>

        <StaffCard>
          <Text variant="headline" weight="700">About person {k.subjectRef}</Text>
          <Fact label="Account" value={`${k.subject.accountStatus}${k.subject.restrictedFromMatching ? ' · removed from matching' : ''}`} />
          <Fact label="Member since" value={when(k.subject.memberSince, false)} />
          <Fact label="Identity verified" value={k.subject.identityVerified ? 'Yes' : 'No'} />
          <Fact
            label="Earlier decisions"
            value={k.subject.previousActions.length ? k.subject.previousActions.map((a) => `${a.action === 'REINSTATED' ? 'Reinstated' : SAFETY_ACTIONS[a.action]} (${when(a.createdAt, false)})`).join('; ') : 'None'}
          />
        </StaffCard>

        <Text variant="title3" weight="800" style={{ paddingHorizontal: space.xs, marginTop: space.sm }}>Decision</Text>
        {k.resolution ? (
          <Hint>
            {SAFETY_ACTIONS[k.resolution.action]}: {SAFETY_REASON_CODES[k.resolution.reasonCode as SafetyReasonCode] ?? k.resolution.reasonCode} ({when(k.resolution.resolvedAt)})
          </Hint>
        ) : (
          <Choice label="Action" value={action} options={SAFETY_ACTIONS} onChange={setAction} />
        )}
        <Choice label="Reason" value={reason} options={SAFETY_REASON_CODES} onChange={setReason} />
        {!k.resolution ? (
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Private note (optional)"
            placeholderTextColor={c.placeholder}
            multiline
            maxLength={1000}
            style={{ minHeight: 88, padding: space.lg, borderRadius: radius.lg, backgroundColor: c.surface, color: c.label, fontSize: 16, textAlignVertical: 'top' }}
          />
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {!k.resolution ? <StaffButton primary title="Record decision" busy={busy === 'resolve'} disabled={!action || !reason} onPress={() => void resolve()} /> : null}
          {k.subject.accountStatus === 'SUSPENDED' || k.subject.restrictedFromMatching ? (
            <StaffButton title="Reinstate" busy={busy === 'reinstate'} disabled={!reason} onPress={() => void reinstate()} />
          ) : null}
        </View>
        <Hint>Suspending signs them out everywhere and closes their chats. Removing from matching keeps existing chats. Nobody is told who reported or what was decided.</Hint>
        {sheet}
      </RefreshScroll>
    );
  }

  return (
    <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}>
      <Stack.Screen options={{ title: 'Safety Review' }} />
      <Tabs
        value={scope}
        options={[
          { key: 'OPEN', label: 'Open' },
          { key: 'RESOLVED', label: 'Decided' },
          { key: 'APPEALS', label: 'Appeals' },
        ]}
        onChange={(s) => {
          setError(undefined);
          setScope(s);
        }}
      />
      {scope !== 'APPEALS' ? (
        <>
          <Choice label="Why you’re opening cases" value={purpose} options={ACCESS_PURPOSES} onChange={setPurpose} />
          <Hint>People appear only as a reference. Your reason is logged with every case you open.</Hint>
        </>
      ) : (
        <Hint>A different reviewer from the one who decided must answer. Reversing reinstates the account and sends one discreet message.</Hint>
      )}
      <ErrorLine message={error} />

      {scope === 'APPEALS' ? (
        !appeals ? null : appeals.length === 0 ? (
          <Hint>No appeals waiting.</Hint>
        ) : (
          appeals.map((a) => (
            <StaffCard key={a.id}>
              <Text variant="headline" weight="700">
                {a.subjectRef} · {SAFETY_ACTIONS[a.action as SafetyAction] ?? a.action}
              </Text>
              <Text variant="footnote" color="secondaryLabel">
                Decided {when(a.decidedAt)} · {SAFETY_REASON_CODES[a.reasonCode as SafetyReasonCode] ?? a.reasonCode} · appealed {when(a.appealedAt)}
              </Text>
              {a.details ? <Text variant="body">{a.details}</Text> : null}
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xs }}>
                <StaffButton title="Keep" busy={busy === `${a.id}-KEEP`} onPress={() => void decide(a.id, 'KEEP')} />
                <StaffButton primary title="Reverse" busy={busy === `${a.id}-REVERSE`} onPress={() => void decide(a.id, 'REVERSE')} />
              </View>
            </StaffCard>
          ))
        )
      ) : !items ? null : items.length === 0 ? (
        <Hint>Nothing here.</Hint>
      ) : (
        items.map((r) => (
          <StaffCard key={r.id}>
            <Text variant="headline" weight="700">{REPORT_CATEGORIES[r.category]}</Text>
            <Text variant="footnote" color="secondaryLabel">
              Person {r.subjectRef} · {plural(r.reportsAgainstSubject, 'report')} · {when(r.createdAt)}
            </Text>
            <Text variant="footnote" color="secondaryLabel">
              {[r.status === 'IN_REVIEW' ? 'In review' : null, r.hasDetails ? 'Has details' : null, `${plural(r.evidenceMessages, 'message')} shared`, r.legalHold ? 'Legal hold' : null].filter(Boolean).join(' · ')}
            </Text>
            <View style={{ flexDirection: 'row', marginTop: space.xs }}>
              <StaffButton title={purpose ? 'Open case' : 'Choose a reason first'} busy={busy === `open-${r.id}`} disabled={!purpose} onPress={() => void open(r.id)} />
            </View>
          </StaffCard>
        ))
      )}
      {sheet}
    </RefreshScroll>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      <Text variant="subheadline" color="secondaryLabel" style={{ width: 120 }}>
        {label}
      </Text>
      <Text variant="subheadline" style={{ flex: 1 }}>
        {value}
      </Text>
    </View>
  );
}
