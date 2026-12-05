import { Stack } from 'expo-router';
import { useColors } from '@/theme/use-theme';
import { largeTitleStack } from '@/ui/stack-options';

export default function ChatsStack() {
  const c = useColors();
  return (
    <Stack screenOptions={{ ...largeTitleStack(c), fullScreenGestureEnabled: true }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: '', headerLargeTitleEnabled: false }} />
    </Stack>
  );
}
