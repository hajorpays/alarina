import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { TextInput, View } from 'react-native';
import {
  MAX_PRIVACY_DETAILS,
  normalizeEmail,
  normalizeNigerianPhone,
  PRIVACY_REQUEST_STATUS_LABELS,
  PRIVACY_REQUEST_TYPES,
  SIGN_OUT_REASONS,
  type PrivacyRequestAdminView,
  type SignOutReason,
} from '@alarina/shared';
import { Choice, ErrorLine, Hint, StaffButton, StaffCard, Tabs, useStaffAction, when } from '@/features/staff-ui';
import { api, errorMessage } from '@/lib/api';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Text } from '@/ui/primitives';

type Scope = 'OPEN' | 'CLOSED' | 'SIGN_OUT';
type Next = 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';

/** Support (SUPPORT_AGENT): correction and objection requests, and signing a member out everywhere. */
export default function Support() {
  const c = useColors();
  const [scope, setScope] = useState<Scope>('OPEN');
  const [items, setItems] = useState<PrivacyRequestAdminView[]>();
  const [reply, setReply] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);
  const { busy, error, setError, run, sheet } = useStaffAction();

  const load = useCallback(async () => {
    if (scope === 'SIGN_OUT') return;
    try {
      setItems(await api<PrivacyRequestAdminView[]>(`/admin/privacy-requests?status=${scope}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [scope, setError]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const update = (id: string, status: Next) =>
    run(`${id}-${status}`, async () => {
      await api(`/admin/privacy-requests/${id}`, { method: 'PATCH', body: { status, response: reply[id]?.trim() || undefined } });
      await load();
    });

  const inputStyle = { minHeight: 64, padding: space.md, borderRadius: radius.lg, backgroundColor: c.fill, color: c.label, fontSize: 16, textAlignVertical: 'top' as const };

  return (
    <RefreshScroll
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      refreshing={refreshing}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}
    >
      <Stack.Screen options={{ title: 'Support' }} />
      <Tabs
        value={scope}
        options={[
          { key: 'OPEN', label: 'Open' },
          { key: 'CLOSED', label: 'Closed' },
          { key: 'SIGN_OUT', label: 'Sign-out' },
        ]}
        onChange={(s) => {
          setError(undefined);
          setItems(undefined);
          setScope(s);
        }}
      />
      <ErrorLine message={error} />

      {scope === 'SIGN_OUT' ? (
        <SignOutEverywhere />
      ) : (
        <>
          <Hint>Corrections and objections from members. Copies of data and deletions are self-serve. Every view and change is logged.</Hint>
          {!items ? null : items.length === 0 ? (
            <Hint>Nothing here.</Hint>
          ) : (
            items.map((r) => (
              <StaffCard key={r.id}>
                <Text variant="headline" weight="700">
                  {PRIVACY_REQUEST_TYPES[r.type]} · {PRIVACY_REQUEST_STATUS_LABELS[r.status]}
                </Text>
                <Text variant="footnote" color="secondaryLabel">
                  {r.requesterName ?? 'Member'} · {r.requesterPhoneMasked} · {when(r.createdAt)}
                </Text>
                {r.details ? <Text variant="body">{r.details}</Text> : null}
                {r.response ? <Text variant="footnote" color="secondaryLabel">Reply: {r.response}</Text> : null}
                {scope === 'OPEN' ? (
                  <>
                    <TextInput
                      value={reply[r.id] ?? ''}
                      onChangeText={(t) => setReply((s) => ({ ...s, [r.id]: t }))}
                      placeholder="Reply to the member"
                      placeholderTextColor={c.placeholder}
                      multiline
                      maxLength={MAX_PRIVACY_DETAILS}
                      style={inputStyle}
                    />
                    <View style={{ flexDirection: 'row', gap: space.sm }}>
                      {r.status === 'RECEIVED' ? <StaffButton title="In progress" busy={busy === `${r.id}-IN_PROGRESS`} onPress={() => void update(r.id, 'IN_PROGRESS')} /> : null}
                      <StaffButton title="Close" busy={busy === `${r.id}-REJECTED`} disabled={!reply[r.id]?.trim()} onPress={() => void update(r.id, 'REJECTED')} />
                      <StaffButton primary title="Complete" busy={busy === `${r.id}-COMPLETED`} onPress={() => void update(r.id, 'COMPLETED')} />
                    </View>
                  </>
                ) : null}
              </StaffCard>
            ))
          )}
          <Hint>You can’t handle your own request. Never ask members to send identity documents here.</Hint>
        </>
      )}
      {sheet}
    </RefreshScroll>
  );
}

/** Same answer whether or not an account uses the number or address, so it can't look anyone up. */
function SignOutEverywhere() {
  const c = useColors();
  const [contact, setContact] = useState('');
  const [reason, setReason] = useState<SignOutReason | ''>('');
  const [done, setDone] = useState<string>();
  const { busy, error, setError, run, sheet } = useStaffAction();
  const valid = !!normalizeNigerianPhone(contact) || !!normalizeEmail(contact);

  const submit = () =>
    run('signout', async () => {
      setDone(undefined);
      const res = await api<{ message: string }>('/admin/support/sign-out-everywhere', { method: 'POST', body: { phone: contact, reason } });
      setDone(res.message);
      setContact('');
      setReason('');
    });

  return (
    <StaffCard>
      <Text variant="headline" weight="700">Sign a member out everywhere</Text>
      <Text variant="footnote" color="secondaryLabel">
        For a lost phone or a suspected takeover, once you’ve confirmed you’re speaking to the member. They can sign in again with a code.
      </Text>
      <TextInput
        value={contact}
        onChangeText={(t) => {
          setContact(t);
          setError(undefined);
        }}
        placeholder="Mobile number or email"
        placeholderTextColor={c.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        style={{ height: 50, paddingHorizontal: space.md, borderRadius: radius.lg, backgroundColor: c.fill, color: c.label, fontSize: 16 }}
      />
      <Choice label="Reason" value={reason} options={SIGN_OUT_REASONS} onChange={setReason} />
      <ErrorLine message={error} />
      {done ? <Text variant="footnote" weight="600" style={{ color: c.green }}>{done}</Text> : null}
      <View style={{ flexDirection: 'row' }}>
        <StaffButton primary title="Sign out everywhere" busy={busy === 'signout' || busy === 'retry'} disabled={!valid || !reason} onPress={() => void submit()} />
      </View>
      {sheet}
    </StaffCard>
  );
}
