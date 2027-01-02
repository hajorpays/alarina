import { useLocalSearchParams } from 'expo-router';
import FriendSetUp from '@/features/friend-set-up';

/** "Kemi set up a profile for you" (ADR 0055): opened from the email, with or without an account. */
export default function FriendSetUpPage() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <FriendSetUp key={token} token={token ?? ''} />;
}
