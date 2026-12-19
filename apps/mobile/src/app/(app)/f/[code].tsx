import { Redirect, useLocalSearchParams } from 'expo-router';

/** A friend's link opened on the web while signed in (ADR 0070): Add a Friend, ready to send. */
export default function FriendLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <Redirect href={{ pathname: '/friends/add', params: { code: (code ?? '').toUpperCase() } }} />;
}
