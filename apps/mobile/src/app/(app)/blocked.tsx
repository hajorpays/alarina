import { useState } from 'react';
import type { BlockView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { shortDate } from '@/lib/format';
import { useLoad } from '@/lib/use-load';
import { confirm } from '@/ui/action-sheet';
import { UsageNote } from '@/ui/forms';
import { Banner, Button, EmptyState, haptic, Loading, Row, Screen, Section, ErrorState } from '@/ui/primitives';

/** People the signed-in participant has blocked. They are never told. */
export default function Blocked() {
  const { data, error, setError, reload, refreshing, refresh } = useLoad(() => api<BlockView[]>('/blocks'));
  const [busy, setBusy] = useState<string>();

  async function unblock(id: string) {
    setBusy(id);
    setError(undefined);
    try {
      await api(`/blocks/${id}`, { method: 'DELETE' });
      haptic.success();
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      {error ? <Banner message={error} /> : null}
      {data.length === 0 ? (
        <EmptyState art="icon" icon="lock" title="Nobody blocked" message="If you block someone, they're never suggested to you again and can't message you." />
      ) : (
        <Section footer="Unblocking doesn't reopen anything; it only means you could be suggested to each other again.">
          {data.map((b) => (
            <Row
              key={b.id}
              title={b.label}
              subtitle={`Blocked ${shortDate(b.createdAt)}`}
              trailing={
                <Button
                  size="small"
                  kind="gray"
                  title="Unblock"
                  busy={busy === b.id}
                  onPress={() => confirm('Unblock?', 'You could be suggested to each other again.', 'Unblock', () => void unblock(b.id))}
                />
              }
            />
          ))}
        </Section>
      )}
      <UsageNote>Blocking is private: the other person is never told.</UsageNote>
    </Screen>
  );
}
