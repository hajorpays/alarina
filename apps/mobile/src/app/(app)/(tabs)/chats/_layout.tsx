import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { CrashScreen } from '@/ui/crash-screen';
import { useColors } from '@/theme/use-theme';
import { largeTitleStack } from '@/ui/stack-options';

export default function ChatsStack() {
  const c = useColors();
  return (
    <Stack screenOptions={{ ...largeTitleStack(c), fullScreenGestureEnabled: true }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: '', headerLargeTitleEnabled: false }} />
      <Stack.Screen name="starred" options={{ title: 'Starred', headerLargeTitleEnabled: false }} />
      <Stack.Screen name="new" options={{ title: 'New Chat', presentation: 'modal', headerLargeTitleEnabled: false }} />
      <Stack.Screen name="likes" options={{ title: '', headerLargeTitleEnabled: false }} />
    </Stack>
  );
}

/** A crash in a chat stays inside Chats: the tabs remain, with a way to try again. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return <CrashScreen retry={retry} />;
}
