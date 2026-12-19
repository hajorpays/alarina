import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BrandTile } from '@/ui/brand';
import { Button, Text } from '@/ui/primitives';

/** Where the app can be downloaded once it's published (build-time). Unset: "coming soon". */
const STORE = {
  ios: { label: 'App Store', href: process.env.EXPO_PUBLIC_APP_STORE_URL },
  android: { label: 'Google Play', href: process.env.EXPO_PUBLIC_PLAY_STORE_URL },
} as const;

const HEADINGS: Record<string, string> = {
  f: 'A friend wants to add you.',
  c: 'A friend wants you in their circle.',
  p: 'A friend saved you a pass.',
  i: 'You’re invited to a circle.',
  r: 'A friend recommended you.',
};

/** The shared link in this page's address ("f/ABCD1234"), or null when it isn't one. */
export function sharedLinkPath(pathname: string): string | null {
  const m = /^\/(f\/[0-9A-Za-z]{8}|[cpir]\/[A-Za-z0-9_-]{43})\/?$/.exec(pathname);
  return m ? m[1]! : null;
}

/** A phone's browser, by user agent: only picks the store button, never stored. */
export function phoneOf(ua: string): 'ios' | 'android' | null {
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && /mobile/i.test(ua))) return 'ios';
  return null;
}

/**
 * Google Play hands an install's referrer to the app it installs, so the Play button carries the
 * shared link and the app opens it after sign-up with no second tap (ADR 0070).
 */
export function withLink(store: string, path: string): string {
  if (!/^https:\/\/play\.google\.com\//.test(store)) return store;
  const url = new URL(store);
  url.searchParams.set('referrer', `link=${encodeURIComponent(path)}`);
  return url.toString();
}

/**
 * Web: a shared link opened in a phone's browser leads with getting the app, from that phone's
 * store (ADR 0070). With the app installed, verified app links open it and this never shows. It
 * never jumps to the store by itself, and "Continue on the Web" always works; the link is held
 * in memory either way, so it opens after signing in.
 */
export function GetApp({ path, phone, onContinue }: { path: string; phone: 'ios' | 'android'; onContinue: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [opening, setOpening] = useState(false);
  const store = STORE[phone];
  const heading = HEADINGS[path[0]!] ?? 'A friend shared this with you.';

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      style={[StyleSheet.absoluteFill, { backgroundColor: c.background, zIndex: 200, paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.lg, paddingHorizontal: space.xl }]}
    >
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
        <BrandTile size={88} />
        <Text variant="title1" weight="800" align="center" style={{ maxWidth: 340 }}>
          {heading}
        </Text>
        <Text variant="body" color="secondaryLabel" align="center" style={{ maxWidth: 320 }}>
          {store.href ? 'Get MyAlárinà to say yes. It takes a minute.' : 'The app is coming soon to the App Store and Google Play.'}
        </Text>
      </View>
      <View style={{ gap: space.md }}>
        {store.href ? <Button title={`Get It on ${store.label}`} icon="download" onPress={() => void Linking.openURL(withLink(store.href!, path))} /> : null}
        {store.href ? (
          <Button
            title="I Have the App"
            kind="tinted"
            busy={opening}
            onPress={() => {
              setOpening(true);
              void Linking.openURL(`alarina://${path}`).finally(() => setOpening(false));
            }}
          />
        ) : null}
        <Button title="Continue on the Web" kind={store.href ? 'plain' : 'filled'} size={store.href ? 'medium' : 'large'} onPress={onContinue} />
      </View>
    </Animated.View>
  );
}
