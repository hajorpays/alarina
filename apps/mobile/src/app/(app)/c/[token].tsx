import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import type { CircleLinkClaim } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { ErrorState, Loading } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';

const DONE: Record<CircleLinkClaim['status'], string> = {
  JOINED: 'You’re in the circle.',
  ASKED: 'Sent to the coordinator. They decide who joins.',
  INVITED: 'Finish your profile and photo, then say yes here.',
};

/**
 * A circle join link opened in the app (ADR 0041). Opening it is your yes: you join, or you're
 * put forward to the coordinator, then the circle opens. The link is the secret: never logged.
 */
export default function CircleLink() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token ?? '');
  const [error, setError] = useState<string | undefined>(valid ? undefined : 'This link isn’t working. Ask your friend for a new one.');

  useEffect(() => {
    if (!valid) return;
    api<CircleLinkClaim>('/circles/links/claim', { method: 'POST', body: { token } })
      .then(({ circleId, status }) => {
        toast.success(DONE[status]);
        router.replace({ pathname: '/circle/[id]', params: { id: circleId } });
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [token, valid]);

  if (!error) return <Loading kind="hero" />;
  return <ErrorState title="This link isn’t working" message={error} actionLabel="Close" onRetry={() => (router.canGoBack() ? router.back() : router.replace('/discover'))} />;
}
