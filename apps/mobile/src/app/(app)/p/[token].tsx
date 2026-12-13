import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import type { PassLinkClaim } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { ErrorState, Loading } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';

const length = (d: number) => (d === 1 ? '1 day' : d === 7 ? 'a week' : `${d} days`);

/**
 * A pass link opened in the app (ADR 0049). Opening it is your yes: the pass starts now, or, if
 * you're still setting up, it waits in your Circles inbox. The link is the secret: never logged.
 */
export default function PassLink() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token ?? '');
  const [error, setError] = useState<string | undefined>(valid ? undefined : 'This link isn’t working. Ask your friend for a new one.');

  useEffect(() => {
    if (!valid) return;
    api<PassLinkClaim>('/circles/pass-links/claim', { method: 'POST', body: { token } })
      .then((r) => {
        const owner = r.ownerName.split(' ')[0];
        if (r.status === 'STARTED') {
          toast.success(`Your pass from ${owner} is on for ${length(r.days)}.`);
          router.replace('/discover');
        } else if (r.status === 'WAITING') {
          toast.success(`${owner}’s pass is waiting. Finish your profile and photo, then say yes in Circles.`);
          router.replace('/discover');
        } else if (r.status === 'MEMBER') {
          toast.success('You’re already in this circle, so you see everyone there.');
          router.replace({ pathname: '/circle/[id]', params: { id: r.circleId } });
        } else {
          toast.success(`You and ${owner} are now friends. Passes are for singles.`);
          router.replace('/circles');
        }
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [token, valid]);

  if (!error) return <Loading kind="hero" />;
  return <ErrorState title="This link isn’t working" message={error} actionLabel="Close" onRetry={() => (router.canGoBack() ? router.back() : router.replace('/discover'))} />;
}
