import { router, Stack } from 'expo-router';
import { BecomeRecommender } from '@/features/become-recommender';

/** Become a recommender (ADR 0064): apply, or see where your application stands. Full screen. */
export default function Recommender() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <BecomeRecommender onApproved={() => router.replace('/circle/mine')} />
    </>
  );
}
