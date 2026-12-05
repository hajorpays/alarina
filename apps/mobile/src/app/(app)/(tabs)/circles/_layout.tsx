import { Stack } from 'expo-router';
import { useColors } from '@/theme/use-theme';

export default function Layout() {
  const c = useColors();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }}>
      <Stack.Screen name="index" />
    </Stack>
  );
}
