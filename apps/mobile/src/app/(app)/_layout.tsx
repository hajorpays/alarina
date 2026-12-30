import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { TourProvider } from '@/features/tour';
import { WordOfTheDay } from '@/features/word-of-the-day';
import { CompanionCheckIn } from '@/features/companion-check-in';
import { useAppLife } from '@/lib/app-life';
import { useSafeDateLocation } from '@/lib/safe-date-location';
import { takeCircleLink, takeFriendCode, takeInvite, takePassLink, takeReferral } from '@/lib/pending-link';
import { installReferrer, markInstallReferrerUsed } from '@/lib/install-referrer';
import { sharedLinkPath } from '@/features/get-app';
import { PushProvider } from '@/lib/push';
import { useSession } from '@/lib/session';
import { PhotoRequired } from '@/features/photo-required';
import { useColors } from '@/theme/use-theme';

/**
 * The signed-in app, for members only. Staff accounts can't sign in here: the API ends such a
 * session and staff use the admin dashboard on the web (ADR 0054).
 */
export default function AppLayout() {
  return <MemberLayout />;
}

/** Opens whatever link was waiting for you to sign in, once. */
function openWaiting() {
  void markInstallReferrerUsed();
  // Web: signed in already, the link's own page is open; just let go of the held copy.
  if (Platform.OS === 'web' && sharedLinkPath(window.location.pathname)) {
    [takeReferral, takeInvite, takeCircleLink, takePassLink, takeFriendCode].forEach((take) => take());
    return;
  }
  const token = takeReferral();
  if (token) router.push({ pathname: '/r/[token]', params: { token } });
  const invite = takeInvite();
  if (invite) router.push({ pathname: '/i/[token]', params: { token: invite } });
  const circle = takeCircleLink();
  if (circle) router.push({ pathname: '/c/[token]', params: { token: circle } });
  const pass = takePassLink();
  if (pass) router.push({ pathname: '/p/[token]', params: { token: pass } });
  const code = takeFriendCode();
  if (code) router.push({ pathname: '/friends/add', params: { code } });
}

function MemberLayout() {
  const c = useColors();
  // Everyone has a photo (ADR 0069): without one, nothing else until it's added.
  const { me } = useSession();
  useAppLife();
  useSafeDateLocation();
  // A link opened before signing in (or passed through a Play Store install) opens now.
  useEffect(() => {
    void installReferrer.then(openWaiting);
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
      <Stack.Screen name="verify" options={{ title: 'ID check', ...pushed }} />
      <Stack.Screen name="safe-date" options={{ title: 'Safe Date', ...pushed }} />
      <Stack.Screen name="prompts" options={{ title: 'Prompts', ...pushed }} />
      <Stack.Screen name="onboarding/[step]" options={{ title: 'Setting Up', ...pushed }} />
      {/* Photos slide sideways here, so going back is the edge swipe, the back button, or a swipe down. */}
      <Stack.Screen name="person/[id]" options={{ headerShown: false, animation: 'fade', fullScreenGestureEnabled: false }} />
      <Stack.Screen name="circle/mine" options={{ title: 'Your Circle', ...pushed }} />
      <Stack.Screen name="circle/members" options={{ title: 'Members', ...pushed }} />
      <Stack.Screen name="circle/people" options={{ headerShown: false, animation: 'fade', fullScreenGestureEnabled: false }} />
      <Stack.Screen name="circle/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="friend/[id]" options={{ headerShown: false, fullScreenGestureEnabled: false }} />
      <Stack.Screen name="preview" options={{ headerShown: false, animation: 'fade', fullScreenGestureEnabled: false }} />
      <Stack.Screen name="match/[id]" options={{ headerShown: false, animation: 'fade', fullScreenGestureEnabled: false }} />
      <Stack.Screen name="circle/inbox" options={{ title: 'Inbox', ...pushed }} />
      <Stack.Screen name="photos" options={{ title: 'Your Photos', ...pushed }} />
      <Stack.Screen name="circle/find" options={{ title: 'Find a Circle', ...pushed }} />
      <Stack.Screen name="circle/bring" options={{ title: 'Add to Circle', ...pushed }} />
      <Stack.Screen name="i/[token]" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="c/[token]" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="p/[token]" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="friends/add" options={{ title: 'Add a Friend', ...pushed }} />
      <Stack.Screen name="friends/scan" options={{ presentation: 'fullScreenModal', headerShown: false }} />
      <Stack.Screen name="circle/pick" options={{ title: 'Choose a Friend', ...pushed }} />
      <Stack.Screen name="circle/offer-pass" options={{ title: 'Pass for a Friend', ...pushed }} />
      <Stack.Screen name="circle/sister" options={{ title: 'Sister Circle', ...pushed }} />
      <Stack.Screen name="circle/set-up" options={{ title: 'Set Up a Friend', ...pushed }} />
      <Stack.Screen name="introductions" options={{ title: 'Introductions', ...pushed }} />
      <Stack.Screen name="introduction/[id]" options={{ title: 'Introduction', ...pushed }} />
      <Stack.Screen name="privacy" options={{ title: 'Privacy and Data', ...pushed }} />
      <Stack.Screen name="help" options={{ title: 'Help', ...pushed }} />
      <Stack.Screen name="help/new" options={{ title: 'Write to the Team', ...pushed, headerLargeTitle: false }} />
      <Stack.Screen name="help/[id]" options={{ title: 'Help', ...pushed, headerLargeTitle: false }} />
      {/* A solid header here, so the pinned pair card sits just under it rather than behind it. */}
      <Stack.Screen name="introduce" options={{ title: 'Match Two', ...pushed, headerTransparent: false, headerBlurEffect: 'none', headerShadowVisible: false, headerStyle: { backgroundColor: c.background } }} />
      <Stack.Screen name="refer" options={{ title: 'Ask Around', ...pushed }} />
      <Stack.Screen name="r/[token]" options={{ headerShown: false, presentation: 'modal' }} />
      <Stack.Screen name="blocked" options={{ title: 'Blocked People', ...pushed }} />
      <Stack.Screen name="badges" options={{ title: 'Your Badges', ...pushed }} />
      <Stack.Screen name="love-profile" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }} />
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
        name="invite"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.85],
          sheetGrabberVisible: true,
          sheetCornerRadius: 28,
          headerShown: false,
          contentStyle: { backgroundColor: c.background },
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
    {me && !me.hasPhoto ? <PhotoRequired /> : null}
    </TourProvider>
    </PushProvider>
  );
}
