import { Redirect } from 'expo-router';
import { useSession } from '@/lib/session';

/**
 * The bare address ("/" on the web build): Discover when signed in, sign-in otherwise. It must
 * pick by session itself: the route guards fall back to this screen when signed out, so pointing
 * it at a guarded screen would bounce back and forth forever.
 */
export default function Index() {
  const { status } = useSession();
  if (status === 'loading' || status === 'offline') return null;
  return <Redirect href={status === 'signedIn' || status === 'locked' ? '/discover' : '/sign-in'} />;
}
