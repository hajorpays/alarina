import { Stack } from 'expo-router';
import { useColors } from '@/theme/use-theme';
import { largeTitleStack } from '@/ui/stack-options';

export default function ProfileStack() {
  const c = useColors();
  return (
    <Stack screenOptions={largeTitleStack(c)}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
    </Stack>
  );
}
