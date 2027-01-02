import { CrashScreen } from '@/ui/crash-screen';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useSegments, type ErrorBoundaryProps } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { rememberSharedLink } from '@/lib/pending-link';
import { GetApp, phoneOf, sharedLinkPath } from '@/features/get-app';
import { LaunchSplash } from '@/features/launch-splash';
import { UnlockScreen } from '@/features/unlock-screen';
import { PrivacyCover } from '@/features/privacy-cover';
import { SessionProvider, useSession } from '@/lib/session';
import { loadAppearance } from '@/lib/appearance';
import { ActionSheetHost, noteTouch } from '@/ui/action-sheet';
import { ToastHost } from '@/ui/toast';
import { WebFrame } from '@/ui/web-frame';
// Web build: service worker and the install prompt, set up before any screen shows.
import '@/lib/pwa';
// Android: a shared link passed through a Play Store install, read early (ADR 0070).
import '@/lib/install-referrer';
import { useColors, useIsDark } from '@/theme/use-theme';
import { reportError, Sentry, sentryOn, startAnalytics, trackScreen } from '@/lib/telemetry';
import { screenName } from '@/lib/telemetry-scrub';

void SplashScreen.preventAutoHideAsync();
void loadAppearance();
void startAnalytics();

// Web build: a shared link (/f, /c, /p, /i, /r) opened while signed out still opens after sign-in.
// Opened in a phone's browser, it first offers that phone's app store (ADR 0070).
const WEB = Platform.OS === 'web' && typeof window !== 'undefined';
const SHARED = WEB ? sharedLinkPath(window.location.pathname) : null;
const PHONE = WEB && SHARED ? phoneOf(navigator.userAgent) : null;
if (SHARED) rememberSharedLink(SHARED);

function RootStack() {
  const { status } = useSession();
  const c = useColors();
  const dark = useIsDark();
  const ready = status !== 'loading';
  const [launching, setLaunching] = useState(true);
  const [getApp, setGetApp] = useState(!!(SHARED && PHONE));
  const launched = useCallback(() => setLaunching(false), []);
  // Each screen once, as its route pattern ("/chat/[id]"), never the ids in it (ADR 0075).
  const segments = useSegments();
  const screen = screenName(segments);
  useEffect(() => {
    if (ready) trackScreen(screen);
  }, [ready, screen]);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  const base = dark ? DarkTheme : DefaultTheme;

  return (
    <GestureHandlerRootView style={{ flex: 1 }} onTouchStart={(e) => noteTouch(e.nativeEvent.touches[0]?.pageX ?? e.nativeEvent.pageX, e.nativeEvent.touches[0]?.pageY ?? e.nativeEvent.pageY)} onPointerDown={(e) => noteTouch(e.nativeEvent.pageX, e.nativeEvent.pageY)}>
    <WebFrame>
    <ThemeProvider
      value={{
        ...base,
        colors: { ...base.colors, primary: c.tint, background: c.background, card: c.surface, text: c.label, border: c.separator },
      }}
    >
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }}>
        {/* Signed-out and signed-in screens never mix (route guards). */}
        <Stack.Protected guard={status === 'signedOut'}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="start" />
        </Stack.Protected>
        {/* Locked: the app stays mounted underneath the lock screen. */}
        <Stack.Protected guard={status === 'signedIn' || status === 'locked'}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        {/* A friend answering a profile set up for them, signed in or not (ADR 0055). */}
        <Stack.Screen name="s/[token]" />
      </Stack>
      {status === 'locked' || status === 'offline' ? <UnlockScreen ready={!launching} /> : null}
      {launching ? <LaunchSplash onDone={launched} /> : null}
      {getApp && SHARED && PHONE ? <GetApp path={SHARED} phone={PHONE} onContinue={() => setGetApp(false)} /> : null}
      <ActionSheetHost />
      <ToastHost />
      <PrivacyCover />
    </ThemeProvider>
    </WebFrame>
    </GestureHandlerRootView>
  );
}

function RootLayout() {
  return (
    <SessionProvider>
      <RootStack />
    </SessionProvider>
  );
}

// Crash reports catch errors anywhere in the app once Sentry is set up for the build (ADR 0075).
export default sentryOn ? Sentry.wrap(RootLayout) : RootLayout;

/**
 * If anything crashes while drawing a screen, show a calm "Something went wrong" with a way to try
 * again, never a white screen. The error's details are not shown: they can hold private data.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportError(error), [error]);
  return <CrashScreen retry={retry} />;
}
