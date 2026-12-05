import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { TourProvider } from '@/features/tour';
import { WordOfTheDay } from '@/features/word-of-the-day';
import { CompanionCheckIn } from '@/features/companion-check-in';
import { useAppLife } from '@/lib/app-life';
import { takeCircleLink, takeInvite, takeReferral } from '@/lib/pending-link';
import { PushProvider } from '@/lib/push';
import { useColors } from '@/theme/use-theme';
import { isAdminRole } from '@alarina/shared';
import { useSession } from '@/lib/session';

/**
 * The signed-in app. A staff account (any admin role) gets only the staff tools: it is for running
 * Alarina, not for using it, and the API refuses member routes for it too (ADR 0040).
 */
export default function AppLayout() {
  const { me } = useSession();
  return (me?.roles ?? []).some(isAdminRole) ? <StaffLayout /> : <MemberLayout />;
}

function StaffLayout() {
  const c = useColors();
  const pushed = {
    headerTintColor: c.tint,
    headerTransparent: Platform.OS === 'ios',
    headerBlurEffect: 'systemChromeMaterial',
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal',
    headerTitleStyle: { color: c.label, fontWeight: '700' as const },
  } as const;
  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor: c.background }, gestureEnabled: true }}>
      {/* A solid, always-visible header: the large see-through title only appeared once you scrolled. */}
      <Stack.Screen name="staff/home" options={{ title: 'Staff Tools', ...pushed, headerLargeTitle: false, headerTransparent: false, headerBlurEffect: 'none', headerShadowVisible: false, headerStyle: { backgroundColor: c.background }, headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="staff/safety" options={{ title: 'Safety Review', ...pushed }} />
      <Stack.Screen name="staff/review" options={{ title: 'Verification Review', ...pushed }} />
      <Stack.Screen name="staff/support" options={{ title: 'Support', ...pushed }} />
      <Stack.Screen name="staff/analytics" options={{ title: 'Pilot Analytics', ...pushed }} />
      <Stack.Screen name="staff/pauses" options={{ title: 'Pause Switches', ...pushed }} />
      {/* Nothing from the member app is reachable from a staff account. */}
      <Stack.Protected guard={false}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="journey" />
      </Stack.Protected>
    </Stack>
  );
}

/** The member app: the tab bar, plus sheets presented over it. */
function MemberLayout() {
  const c = useColors();
  useAppLife();
  // A referral link opened before signing in opens now.
  useEffect(() => {
    const token = takeReferral();
    if (token) router.push({ pathname: '/r/[token]', params: { token } });
    const invite = takeInvite();
    if (invite) router.push({ pathname: '/i/[token]', params: { token: invite } });
    const circle = takeCircleLink();
    if (circle) router.push({ pathname: '/c/[token]', params: { token: circle } });
  }, []);
  const pushed = {
    headerTintColor: c.tint,
    headerLargeTitle: false,
    headerTransparent: Platform.OS === 'ios',
    headerBlurEffect: 'systemChromeMaterial',
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal',
    headerTitleStyle: { color: c.label, fontWeight: '700' as const },
  } as const;
  return (
    <PushProvider>
    <TourProvider>
    <Stack screenOptions={{ contentStyle: { backgroundColor: c.background }, gestureEnabled: true, fullScreenGestureEnabled: true }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="journey" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="genotype" options={{ title: 'Genotype', ...pushed }} />
      <Stack.Screen name="onboarding/[step]" options={{ title: 'Setting Up', ...pushed }} />
      {/* Photos slide sideways here, so going back is the edge swipe, the back button, or a swipe down. */}
      <Stack.Screen name="person/[id]" options={{ headerShown: false, animation: 'fade', fullScreenGestureEnabled: false }} />
      <Stack.Screen name="circle/mine" options={{ title: 'Your Circle', ...pushed }} />
      <Stack.Screen name="circle/members" options={{ title: 'Members', ...pushed }} />
      <Stack.Screen name="circle/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="friend/[id]" options={{ headerShown: false, fullScreenGestureEnabled: false }} />
      <Stack.Screen name="preview" options={{ headerShown: false, animation: 'fade', fullScreenGestureEnabled: false }} />
      <Stack.Screen name="match/[id]" options={{ headerShown: false, animation: 'fade', fullScreenGestureEnabled: false }} />
      <Stack.Screen name="circle/inbox" options={{ title: 'Inbox', ...pushed }} />
      <Stack.Screen name="photos" options={{ title: 'Your Photos', ...pushed }} />
      <Stack.Screen name="circle/find" options={{ title: 'Find a Circle', ...pushed }} />
      <Stack.Screen name="circle/bring" options={{ title: 'Bring a Friend In', ...pushed }} />
      <Stack.Screen name="staff/home" options={{ title: 'Staff Tools', ...pushed, headerTransparent: false, headerBlurEffect: 'none', headerShadowVisible: false, headerStyle: { backgroundColor: c.background } }} />
      <Stack.Screen name="staff/safety" options={{ title: 'Safety Review', ...pushed }} />
      <Stack.Screen name="staff/review" options={{ title: 'Verification Review', ...pushed }} />
      <Stack.Screen name="staff/support" options={{ title: 'Support', ...pushed }} />
      <Stack.Screen name="staff/analytics" options={{ title: 'Pilot Analytics', ...pushed }} />
      <Stack.Screen name="staff/pauses" options={{ title: 'Pause Switches', ...pushed }} />
      <Stack.Screen name="i/[token]" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="c/[token]" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="friends/add" options={{ title: 'Add Friends', ...pushed }} />
      <Stack.Screen name="circle/pick" options={{ title: 'Choose a Friend', ...pushed }} />
      <Stack.Screen name="introductions" options={{ title: 'Introductions', ...pushed }} />
      <Stack.Screen name="introduction/[id]" options={{ title: 'Introduction', ...pushed }} />
      <Stack.Screen name="privacy" options={{ title: 'Privacy and Data', ...pushed }} />
      {/* A solid header here, so the pinned pair card sits just under it rather than behind it. */}
      <Stack.Screen name="introduce" options={{ title: 'Match Two Members', ...pushed, headerTransparent: false, headerBlurEffect: 'none', headerShadowVisible: false, headerStyle: { backgroundColor: c.background } }} />
      <Stack.Screen name="refer" options={{ title: 'Ask a Recommender', ...pushed }} />
      <Stack.Screen name="r/[token]" options={{ headerShown: false, presentation: 'modal' }} />
      <Stack.Screen name="blocked" options={{ title: 'Blocked People', ...pushed }} />
      <Stack.Screen
        name="nominate"
        options={{
          presentation: 'modal',
          title: 'Invite a Friend',
          headerTintColor: c.tint,
          headerStyle: { backgroundColor: c.background },
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="edit-name"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.4],
          sheetGrabberVisible: true,
          sheetCornerRadius: 28,
          title: 'Your Name',
          headerTintColor: c.tint,
          contentStyle: { backgroundColor: c.background },
        }}
      />
    </Stack>
    <WordOfTheDay />
    <CompanionCheckIn />
    </TourProvider>
    </PushProvider>
  );
}
