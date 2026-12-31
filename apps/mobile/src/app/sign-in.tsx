import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { cancelAnimation, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  normalizeEmail,
  type AppleSignInResponse,
  type ContactChannels,
  type MeResponse,
  type OtpRequestResponse,
  type SignInResponse,
} from '@alarina/shared';
import { api, ApiError, errorMessage, IS_WEB, tokenStore } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { useScreen } from '@/lib/screen';
import { useSession } from '@/lib/session';
import { rounded, space } from '@/theme/tokens';
import { Icon, type IconName } from '@/ui/icon';
import { ForceScheme, useColors, useIsDark } from '@/theme/use-theme';
import { CountdownRing, GoogleG } from '@/features/auth-art';
import { Quiet, Stage, useDissolve } from '@/features/scene';
import { AuthBack, AuthBackdrop, AuthButton, AuthLogo, AuthSteps, AuthTitle, Coral, CORAL, INK, WHITE_50, WHITE_70 } from '@/features/auth-ui';
import { Banner, Button, haptic, Text } from '@/ui/primitives';
import { SwitchCard } from '@/ui/onboard';
import { CAPTION_H, DemoCaption, DemoFullScreen, PhoneDemo, phoneWidthFor, useDemo } from '@/features/phone-demo';
import { WelcomeVideo } from '@/features/welcome-video';
import { Logo } from '@/ui/brand';
import { track } from '@/lib/telemetry';

/**
 * What the welcome screen shows (owner, 2026-12-20). 'video': a street at night behind the words,
 * with the app's four screens a tap away ("See How It Works"). 'demo': the earlier welcome, the
 * four screens animated in a phone (ADR 0035), kept so the owner can switch back.
 */
const WELCOME: 'video' | 'demo' = 'video';

/** No passwords (ADR 0051): an email code, Google or Apple, then the phone stays signed in. */
type Step = 'start' | 'code' | 'consent';

const deviceLabel = (IS_WEB ? 'Web browser · MyAlárinà' : `${Device.modelName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android phone')} · MyAlárinà app`).slice(0, 120);

/** Web: the verifier waits here (this tab only) while the page goes to Google and back. */
const GOOGLE_VERIFIER = 'alarina.google-verifier';
/** Web: which page went to Google, so coming back never lands on the welcome screen instead. */
const GOOGLE_FROM = 'alarina.google-from';

/**
 * Coming from the questions before sign-up (ADR 0082): 'create' after the plan, 'have' for "I have
 * an account". Both carry on in the same scene; neither shows the welcome screen again.
 */
type From = 'create' | 'have';
const asFrom = (v: unknown): From | null => (v === 'create' || v === 'have' ? v : null);

/** Web: what Google sent back to /sign-in, read once and removed from the address bar. */
function takeGoogleReturn(): { outcome: string; handoff?: string; verifier?: string; from: From | null } | null {
  if (!IS_WEB || typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const outcome = params.get('google');
  if (!outcome) return null;
  const verifier = window.sessionStorage.getItem(GOOGLE_VERIFIER) ?? undefined;
  window.sessionStorage.removeItem(GOOGLE_VERIFIER);
  const from = asFrom(window.sessionStorage.getItem(GOOGLE_FROM));
  window.sessionStorage.removeItem(GOOGLE_FROM);
  window.history.replaceState(null, '', window.location.pathname);
  return { outcome, handoff: params.get('handoff') ?? undefined, verifier, from };
}


/** RFC 4648 base64url, as the API's challenge check expects. */
const base64url = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export default function SignIn() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { height, width } = useScreen();
  /** The welcome screen first; Sign in and Create account open the forms. */
  const [landing, setLanding] = useState(true);
  const param = asFrom(useLocalSearchParams<{ from?: string }>().from);
  const [returned, setReturned] = useState<From | null>(null);
  const from = param ?? returned;
  const [signingIn, setSigningIn] = useState(false);
  const { completeSignIn } = useSession();
  const [step, setStep] = useState<Step>('start');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [resendIn, setResendIn] = useState(0);
  const [resendTotal, setResendTotal] = useState(0);
  const reduce = useReducedMotion();
  const [fullDemo, setFullDemo] = useState(false);
  // The app's four screens; they play only while someone can see them.
  const demo = useDemo(landing && !from && step === 'start' && (WELCOME === 'demo' || fullDemo));
  const [google, setGoogle] = useState(false);
  /** Sign in with Apple (ADR 0035): iPhone only, when the server has it on. */
  const [apple, setApple] = useState(false);
  /** An Apple sign-in waiting for the new member's consent. */
  const [applePending, setApplePending] = useState<string>();
  /** A Google sign-in waiting for consent: the sealed handoff and the app's verifier. */
  const [googlePending, setGooglePending] = useState<{ handoff: string; verifier: string }>();

  useEffect(() => {
    api<ContactChannels>('/auth/channels')
      .then(async (ch) => {
        setGoogle(ch.google);
        setApple(!!ch.apple && Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync().catch(() => false)));
      })
      .catch(() => setGoogle(false));
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  function restart() {
    setStep('start');
    setError(undefined);
    setGooglePending(undefined);
    setApplePending(undefined);
  }

  function fail(e: unknown) {
    if (e instanceof ApiError && e.code === 'CONSENT_REQUIRED') {
      setStep('consent');
      return;
    }
    setError(errorMessage(e));
    haptic.warning();
  }

  async function finish(res: SignInResponse) {
    // The phone gets a token to keep; the web build gets an httpOnly cookie instead (ADR 0011).
    if (!res.sessionToken && !IS_WEB) throw new ApiError(500, undefined, 'Sign-in did not complete. Please try again.');
    haptic.success();
    await completeSignIn(res.sessionToken, res.user);
  }

  async function requestCode() {
    setError(undefined);
    if (!normalizeEmail(email)) {
      setError('Enter a valid email address, like tolu@example.com.');
      haptic.warning();
      return;
    }
    setBusy(true);
    try {
      const res = await api<OtpRequestResponse>('/auth/otp/request', { method: 'POST', body: { email: email.trim() } });
      setResendIn(res.resendAfterSeconds);
      setResendTotal(res.resendAfterSeconds);
      setCode('');
      setStep('code');
      track('sign_in_code_sent');
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  async function verify(withConsent: boolean, value = code) {
    setError(undefined);
    setBusy(true);
    try {
      await finish(
        await api<SignInResponse>('/auth/otp/verify', {
          method: 'POST',
          body: {
            email: email.trim(),
            code: value,
            deviceLabel,
            ...(withConsent ? { acceptTerms: terms, confirmAdult: adult } : {}),
          },
        }),
      );
    } catch (e) {
      fail(e);
      if (!(e instanceof ApiError && e.code === 'CONSENT_REQUIRED') && step === 'code') setCode('');
    } finally {
      setBusy(false);
    }
  }

  /**
   * "Continue with Google" (ADR 0029). The browser session returns to the app with a sealed
   * handoff; only this app holds the verifier that turns it into a session.
   */
  async function runGoogle(work: () => Promise<void>) {
    setError(undefined);
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  function continueWithGoogle() {
    track('sign_in_started', { method: 'google' });
    return runGoogle(async () => {
      const verifier = hex(Crypto.getRandomBytes(32));
      const challenge = base64url(
        await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
          encoding: Crypto.CryptoEncoding.BASE64,
        }),
      );
      if (IS_WEB) {
        // The whole page goes to Google and comes back to /sign-in (an allowed web origin).
        window.sessionStorage.setItem(GOOGLE_VERIFIER, verifier);
        if (from) window.sessionStorage.setItem(GOOGLE_FROM, from);
        const query = new URLSearchParams({ client: 'web', return: `${window.location.origin}/sign-in`, challenge, device: deviceLabel });
        window.location.assign(`${WEB_URL}/api/v1/auth/google/start?${query.toString()}`);
        await new Promise(() => {}); // stays busy while the page leaves
      }
      const returnUrl = Linking.createURL('google-auth');
      const query = new URLSearchParams({ client: 'native', return: returnUrl, challenge, device: deviceLabel });
      const result = await WebBrowser.openAuthSessionAsync(`${WEB_URL}/api/v1/auth/google/start?${query.toString()}`, returnUrl);
      if (result.type !== 'success') return;
      const params = Linking.parse(result.url).queryParams ?? {};
      await googleReturned(
        typeof params.google === 'string' ? params.google : 'failed',
        typeof params.handoff === 'string' ? params.handoff : undefined,
        verifier,
      );
    });
  }

  /** Google's answer: a session (the phone keeps a token, the web gets the cookie), consent, or a reason. */
  async function googleReturned(outcome: string, handoff: string | undefined, verifier: string | undefined) {
    if (outcome === 'ok' && handoff && verifier) {
      const { sessionToken } = await api<{ sessionToken?: string }>('/auth/google/native/exchange', {
        method: 'POST',
        body: { handoff, verifier },
      });
      if (sessionToken) await tokenStore.set(sessionToken);
      const me = await api<MeResponse>('/auth/me');
      haptic.success();
      await completeSignIn(sessionToken, me);
    } else if (outcome === 'pending' && handoff && verifier) {
      setGooglePending({ handoff, verifier });
      setStep('consent');
    } else if (outcome === 'conflict') {
      setError('That email is linked to a different Google account. Sign in with an email code instead.');
    } else if (outcome === 'unavailable') {
      setError("This account can't sign in right now.");
    } else {
      setError("Google sign-in didn't finish. Please try again.");
    }
  }

  // Web: back from Google. The handoff only works with the verifier this tab kept.
  useEffect(() => {
    const back = takeGoogleReturn();
    // Finished after this render, not inside the effect itself.
    if (back)
      void Promise.resolve().then(() => {
        setReturned(back.from);
        return runGoogle(() => googleReturned(back.outcome, back.handoff, back.verifier));
      });
    // Runs once, on arriving back from Google.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Sign in with Apple (ADR 0035): Apple's own sheet, inside the app. Only the email is asked for.
   * The token is bound to the SHA-256 of a nonce made here; the server checks both.
   */
  function continueWithApple() {
    track('sign_in_started', { method: 'apple' });
    return runGoogle(async () => {
      const nonce = hex(Crypto.getRandomBytes(32));
      const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
      let credential: AppleAuthentication.AppleAuthenticationCredential;
      try {
        credential = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL], nonce: hashed });
      } catch (e) {
        if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return;
        throw e;
      }
      if (!credential.identityToken) throw new ApiError(0, undefined, "Apple sign-in didn't finish. Please try again.");
      const res = await api<AppleSignInResponse>('/auth/apple/native', {
        method: 'POST',
        body: { identityToken: credential.identityToken, nonce, deviceLabel, ...(credential.authorizationCode ? { authorizationCode: credential.authorizationCode } : {}) },
      });
      if (res.status === 'pending') {
        setApplePending(res.pendingToken);
        setStep('consent');
        return;
      }
      if (res.sessionToken) await tokenStore.set(res.sessionToken);
      const me = await api<MeResponse>('/auth/me');
      haptic.success();
      await completeSignIn(res.sessionToken, me);
    });
  }

  async function completeApple() {
    if (!applePending) return;
    setError(undefined);
    setBusy(true);
    try {
      await finish(
        await api<SignInResponse>('/auth/apple/native/complete', {
          method: 'POST',
          body: { pendingToken: applePending, acceptTerms: terms, confirmAdult: adult, deviceLabel },
        }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.code === 'GOOGLE_SIGN_IN_EXPIRED') restart();
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function completeGoogle() {
    if (!googlePending) return;
    setError(undefined);
    setBusy(true);
    try {
      await finish(
        await api<SignInResponse>('/auth/google/native/complete', {
          method: 'POST',
          body: { ...googlePending, acceptTerms: terms, confirmAdult: adult, deviceLabel },
        }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.code === 'GOOGLE_SIGN_IN_EXPIRED') restart();
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  function submitConsent() {
    if (applePending) void completeApple();
    else if (googlePending) void completeGoogle();
    else void verify(true);
  }

  const openLegal = () => void WebBrowser.openBrowserAsync(`${WEB_URL}/legal`, { controlsColor: c.tint });

  const emailField = (
    <Field
      icon="envelope"
      placeholder="you@example.com"
      value={email}
      onChangeText={setEmail}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="email"
      textContentType="emailAddress"
      keyboardType="email-address"
      returnKeyType="go"
      onSubmitEditing={() => void requestCode()}
      accessibilityLabel="Email address"
    />
  );

  const appleButton = apple ? <AppleButton onPress={() => void continueWithApple()} disabled={busy} /> : null;
  const googleButton =
    google || apple ? (
      <>
        {appleButton}
        {google ? <AuthButton kind="glass" title="Continue with Google" onPress={() => void continueWithGoogle()} disabled={busy} leading={<GoogleBadge />} /> : null}
      </>
    ) : null;

  const legal = (
    <Pressable onPress={openLegal} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: space.lg, paddingVertical: 4 }}>
      <Icon name="lock" size={11} color={WHITE_50} />
      <Text variant="caption1" align="center" style={{ color: WHITE_50 }}>
        {'Nobody is told you joined · '}
        <Text variant="caption1" weight="700" style={{ color: WHITE_70 }}>
          Terms and Privacy
        </Text>
      </Text>
    </Pressable>
  );

  // Where you are: your email, then the code.
  const flow = step === 'consent' ? -1 : step === 'start' ? 0 : 1;
  const flowLabels = ['Email', 'Code'];
  /** Back to the email step, keeping what was typed. */
  const editDetails = () => {
    setStep('start');
    setError(undefined);
  };

  const openForm = () => {
    track('sign_in_started', { method: 'email' });
    restart();
    setLanding(false);
  };
  const back = () => {
    if (step === 'code') return editDetails();
    if (step !== 'start') return restart();
    setError(undefined);
    setLanding(true);
  };

  /* ───────────── From the questions: the same scene carries on, all the way in ───────────── */
  if (from)
    return (
      <Continue
        from={from}
        step={step}
        email={email}
        onEmail={setEmail}
        code={code}
        onCode={(v) => {
          setCode(v);
          if (v.length === 6) void verify(false, v);
        }}
        onVerify={() => void verify(false)}
        onSend={() => {
          if (step === 'start') track('sign_in_started', { method: 'email' });
          void requestCode();
        }}
        resendIn={resendIn}
        adult={adult}
        onAdult={setAdult}
        terms={terms}
        onTerms={setTerms}
        onConsent={submitConsent}
        onLegal={openLegal}
        onApple={apple ? () => void continueWithApple() : undefined}
        onGoogle={google ? () => void continueWithGoogle() : undefined}
        busy={busy}
        error={error}
        onBack={() => {
          if (step === 'code') return editDetails();
          if (step === 'consent') return restart();
          if (router.canGoBack()) router.back();
          else router.replace('/start' as Href);
        }}
      />
    );

  /* ───────────── The welcome screen: the app’s four screens, animated in a phone ───────────── */
  if (landing && step === 'start' && WELCOME === 'video') {
    const primary = apple ? (
      <AppleButton onPress={() => void continueWithApple()} disabled={busy} />
    ) : (
      <AuthButton kind="white" title="Continue with Email" arrow onPress={openForm} />
    );
    return (
      <ForceScheme scheme="dark">
        <View style={{ flex: 1, backgroundColor: INK, overflow: 'hidden' }}>
          <StatusBar style="light" />
          <WelcomeVideo />
          <DemoFullScreen demo={demo} visible={fullDemo} onClose={() => setFullDemo(false)} />

          <Animated.View entering={reduce ? undefined : FadeIn.duration(800)} style={{ position: 'absolute', top: insets.top + space.md, alignSelf: 'center' }}>
            <Logo size={30} />
          </Animated.View>

          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.sm, gap: space.lg }}>
            <Animated.View entering={reduce ? undefined : FadeInDown.delay(150).duration(700)} style={{ alignItems: 'center', gap: space.md, marginBottom: space.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 18, height: 1.5, borderRadius: 1, backgroundColor: CORAL }} />
                <Text variant="caption1" weight="800" style={{ color: CORAL, letterSpacing: 2.2, textTransform: 'uppercase' }}>
                  Private matchmaking
                </Text>
                <View style={{ width: 18, height: 1.5, borderRadius: 1, backgroundColor: CORAL }} />
              </View>
              <RNText
                accessibilityRole="header"
                maxFontSizeMultiplier={1.3}
                style={{ color: '#FFFFFF', fontSize: 34, lineHeight: 39, fontWeight: '800', letterSpacing: -1.1, textAlign: 'center' }}
              >
                {'Love finds you\nthrough '}
                <Coral>your people.</Coral>
              </RNText>
              <Text variant="callout" align="center" style={{ color: WHITE_70, lineHeight: 22, maxWidth: 300 }}>
                Meet singles your friends vouch for. Nothing is ever public.
              </Text>
            </Animated.View>

            {!signingIn ? (
              <Animated.View entering={reduce ? undefined : FadeInDown.delay(300).duration(700)} style={{ gap: space.md }}>
                <AuthButton kind="white" title="Get Started" arrow onPress={() => router.push('/start' as Href)} />
                <View style={{ alignItems: 'center' }}>
                  <TextLink label="I have an account" onPress={() => setSigningIn(true)} />
                </View>
                {legal}
              </Animated.View>
            ) : (
            <Animated.View entering={reduce ? undefined : FadeInDown.duration(320)} style={{ gap: space.md }}>
              {error ? <Banner message={error} /> : null}
              {primary}
              {google ? <AuthButton kind="glass" title="Continue with Google" onPress={() => void continueWithGoogle()} disabled={busy} leading={<GoogleBadge />} /> : null}
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.md }}>
                {apple ? <TextLink label="Continue with email" onPress={openForm} /> : null}
                <TextLink label="See How It Works" onPress={() => setFullDemo(true)} />
              </View>
              {legal}
            </Animated.View>
            )}
          </View>
        </View>
      </ForceScheme>
    );
  }

  if (landing && step === 'start') {
    // Everything below the phone, measured: headline, up to three buttons, the links, the legal line.
    const buttons = 1 + (google ? 1 : 0);
    const below = CAPTION_H + space.xl + 60 * buttons + space.md * (buttons - 1) + space.md + 40 + space.md + 22 + space.sm;
    const phoneTop = insets.top + space.md;
    const room = height - phoneTop - below - insets.bottom - space.xl;
    const phoneW = Math.floor(Math.min(width * 0.7, phoneWidthFor(room)));
    const primary = apple ? (
      <AppleButton onPress={() => void continueWithApple()} disabled={busy} />
    ) : (
      <AuthButton kind="white" title="Continue with Email" arrow onPress={openForm} />
    );
    return (
      <ForceScheme scheme="dark">
        <View style={{ flex: 1, backgroundColor: INK, overflow: 'hidden' }}>
          <StatusBar style="light" />
          <DemoFullScreen demo={demo} visible={fullDemo} onClose={() => setFullDemo(false)} />

          <Animated.View entering={reduce ? undefined : FadeIn.duration(800)} style={{ position: 'absolute', top: phoneTop, alignSelf: 'center' }}>
            <PhoneDemo width={phoneW} demo={demo} onExpand={() => setFullDemo(true)} />
          </Animated.View>

          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.sm, gap: space.lg }}>
            <Animated.View entering={reduce ? undefined : FadeInDown.delay(150).duration(700)} style={{ marginBottom: space.xs }}>
              <DemoCaption demo={demo} />
            </Animated.View>

            <Animated.View entering={reduce ? undefined : FadeInDown.delay(300).duration(700)} style={{ gap: space.md }}>
              {error ? <Banner message={error} /> : null}
              {primary}
              {google ? <AuthButton kind="glass" title="Continue with Google" onPress={() => void continueWithGoogle()} disabled={busy} leading={<GoogleBadge />} /> : null}
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xs }}>
                {apple ? <TextLink label="Continue with email" onPress={openForm} /> : null}
              </View>
              {legal}
            </Animated.View>
          </View>
        </View>
      </ForceScheme>
    );
  }

  /* ───────────── Every form step: the wall sinks into the dark, the form takes the stage ───────────── */
  const screen = (() => {
    if (step === 'code')
      return {
        kicker: 'Step 2 of 2',
        title: (
          <>
            {'Check your '}
            <Coral>inbox.</Coral>
          </>
        ),
      };
    if (step === 'consent')
      return {
        kicker: 'One last thing',
        title: (
          <>
            {'Welcome to '}
            <Coral>MyAlárinà.</Coral>
          </>
        ),
        subtitle: 'Two quick things before we create your account.',
      };
    return {
      kicker: 'Sign in or join',
      title: (
        <>
          {'Your people are '}
          <Coral>already here.</Coral>
        </>
      ),
      subtitle: "Just your email. We'll send a code, and you stay signed in.",
    };
  })();

  return (
    <ForceScheme scheme="dark">
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: INK }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <StatusBar style="light" />
        <AuthBackdrop dim />
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + space.xs, paddingBottom: insets.bottom + space.lg, paddingHorizontal: space.xl }}
          keyboardShouldPersistTaps="handled"
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
            <AuthBack onPress={back} />
            {flow >= 0 ? <AuthSteps labels={flowLabels} at={flow} /> : null}
          </View>

          <Animated.View entering={reduce ? undefined : FadeIn.duration(500)} style={{ marginTop: space.xxl }}>
            <AuthLogo />
          </Animated.View>

          <Animated.View key={`t-${step}`} entering={reduce ? undefined : FadeInDown.delay(60).duration(500)} style={{ marginTop: space.xl }}>
            <AuthTitle
              kicker={screen.kicker}
              title={screen.title}
              subtitle={
                step === 'code' ? (
                  <Pressable onPress={editDetails} accessibilityRole="button" accessibilityLabel="Change email" style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, marginTop: 4, paddingLeft: 14, paddingRight: 8, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)', opacity: pressed ? 0.7 : 1 })}>
                    <Icon name="envelope" size={13} color={WHITE_70} />
                    <Text variant="subheadline" weight="700" numberOfLines={1} style={{ color: '#FFFFFF', maxWidth: 220 }}>
                      {email.trim()}
                    </Text>
                    <Icon name="pencil" size={13} color="#FFFFFF" />
                  </Pressable>
                ) : (
                  screen.subtitle
                )
              }
            />
          </Animated.View>

          <Animated.View key={`f-${step}`} entering={reduce ? undefined : FadeInDown.delay(140).duration(500)} style={{ flex: 1, paddingTop: space.xxl, gap: space.md }}>
            {error ? <Banner message={error} /> : null}

            {step === 'start' ? (
              <>
                <Promises />
                {emailField}
                <AuthButton title="Email Me a Code" arrow onPress={() => void requestCode()} busy={busy} disabled={!email.trim()} />
                {googleButton ? (
                  <>
                    <Divider label="or" />
                    {googleButton}
                  </>
                ) : null}
                <View style={{ flex: 1 }} />
                {legal}
              </>
            ) : null}

            {step === 'code' ? (
              <>
                <CodeInput
                  value={code}
                  onChange={(v) => {
                    setCode(v);
                    if (v.length === 6) void verify(false, v);
                  }}
                  disabled={busy}
                />
                <View style={{ height: space.xs }} />
                <AuthButton title="Continue" arrow onPress={() => void verify(false)} busy={busy} disabled={code.length !== 6} />
                <Pressable
                  onPress={() => void requestCode()}
                  disabled={resendIn > 0 || busy}
                  accessibilityRole="button"
                  accessibilityLabel={resendIn > 0 ? `Resend code in ${resendIn} seconds` : 'Resend code'}
                  style={({ pressed }) => ({ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.16)', opacity: pressed ? 0.6 : 1 })}
                >
                  {resendIn > 0 ? <CountdownRing left={resendIn} total={resendTotal} /> : <Icon name="undo" size={14} color={CORAL} />}
                  <Text variant="subheadline" weight="700" style={{ color: resendIn > 0 ? WHITE_70 : CORAL }}>
                    {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                  </Text>
                </Pressable>
              </>
            ) : null}

            {step === 'consent' ? (
              <>
                <SwitchCard label="I'm 18 or older" value={adult} onChange={setAdult} />
                <SwitchCard label="I agree to the Terms and Privacy Notice" value={terms} onChange={setTerms} />
                <View style={{ height: space.sm }} />
                <AuthButton title="Create My Account" arrow onPress={submitConsent} busy={busy} disabled={!adult || !terms} />
                <SwitchLink lead="" action="Read the Terms and Privacy Notice" onPress={openLegal} />
              </>
            ) : null}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ForceScheme>
  );
}

/** Creating an account (or signing in) straight from the questions: email, code, then you're in. */
function Continue({ from, step, email, onEmail, code, onCode, onVerify, onSend, resendIn, adult, onAdult, terms, onTerms, onConsent, onLegal, onApple, onGoogle, busy, error, onBack }: {
  from: From;
  step: Step;
  email: string;
  onEmail: (v: string) => void;
  code: string;
  onCode: (v: string) => void;
  onVerify: () => void;
  onSend: () => void;
  resendIn: number;
  adult: boolean;
  onAdult: (v: boolean) => void;
  terms: boolean;
  onTerms: (v: boolean) => void;
  onConsent: () => void;
  onLegal: () => void;
  onApple?: () => void;
  onGoogle?: () => void;
  busy: boolean;
  error?: string;
  onBack: () => void;
}) {
  const c = useColors();
  const dark = useIsDark();
  const { shown, veil } = useDissolve<Step>(step);
  const problem = error ? <Text variant="footnote" weight="600" align="center" style={{ color: c.red }} accessibilityLiveRegion="assertive">{error}</Text> : null;
  const create = from === 'create';
  const at = { start: 0, code: 1, consent: 2 }[step];
  const common = { k: shown, veil, onBack, locked: busy || shown !== step, bars: create ? [1, at > 0 ? 1 : 0, at > 1 ? 1 : 0] : undefined, barsLabel: 'Creating your account' };

  if (shown === 'code')
    return (
      <Stage
        {...common}
        title="Check your email."
        sub={`We sent a 6-digit code to ${email.trim()}.`}
        footer={
          <>
            {problem}
            <Button title="Continue" busy={busy} disabled={code.length !== 6} onPress={onVerify} />
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.xl }}>
              <Quiet title={resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend Code'} onPress={onSend} disabled={resendIn > 0 || busy} />
              <Quiet title="Change Email" onPress={onBack} disabled={busy} />
            </View>
          </>
        }
      >
        <CodeInput value={code} onChange={onCode} disabled={busy} onSheet />
      </Stage>
    );

  if (shown === 'consent')
    return (
      <Stage
        {...common}
        title="Two quick things."
        sub="Then your account is ready."
        footer={
          <>
            {problem}
            <Button title="Create My Account" busy={busy} disabled={!adult || !terms} onPress={onConsent} />
            <View style={{ alignItems: 'center' }}>
              <Quiet title="Read the Terms and Privacy Notice" onPress={onLegal} />
            </View>
          </>
        }
      >
        <SwitchCard label="I'm 18 or older" value={adult} onChange={onAdult} />
        <SwitchCard label="I agree to the Terms and Privacy Notice" value={terms} onChange={onTerms} />
      </Stage>
    );

  return (
    <Stage
      {...common}
      title={create ? 'Create your account.' : 'Welcome back.'}
      sub={create ? 'This saves your plan. Nobody is told you joined.' : 'Sign in with the email you joined with.'}
      footer={
        <>
          {problem}
          <Button title="Email Me a Code" busy={busy} disabled={!email.trim()} onPress={onSend} />
          {onApple ? (
            <View style={{ height: 56, opacity: busy ? 0.6 : 1 }}>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={28}
                style={{ width: '100%', height: 56 }}
                onPress={() => {
                  haptic.tap();
                  onApple();
                }}
              />
            </View>
          ) : null}
          {onGoogle ? (
            <Pressable onPress={onGoogle} disabled={busy} accessibilityRole="button" style={({ pressed }) => ({ height: 56, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: c.fill, opacity: pressed || busy ? 0.6 : 1 })}>
              <GoogleG size={19} />
              <Text weight="600" style={{ fontSize: 16.5, letterSpacing: -0.3 }}>Continue with Google</Text>
            </Pressable>
          ) : null}
        </>
      }
    >
      <TextInput
        value={email}
        onChangeText={onEmail}
        placeholder="you@example.com"
        placeholderTextColor={c.tertiaryLabel}
        selectionColor={c.tint}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        returnKeyType="go"
        onSubmitEditing={onSend}
        maxFontSizeMultiplier={1.5}
        accessibilityLabel="Email address"
        style={{ height: 56, paddingHorizontal: 20, borderRadius: 28, borderCurve: 'continuous', backgroundColor: c.fill, color: c.label, fontSize: 17, fontWeight: '500' }}
      />
    </Stage>
  );
}

/** A dark glass field with a leading icon; it glows coral while you type in it. */
function Field({ icon, trailing, ...props }: TextInputProps & { icon: IconName; trailing?: ReactNode }) {
  const [focus, setFocus] = useState(false);
  return (
    <View
      style={{
        height: 60,
        borderRadius: 20,
        borderCurve: 'continuous',
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: 8,
        paddingRight: trailing ? 8 : space.lg,
        gap: space.sm,
        backgroundColor: focus ? 'rgba(255,79,85,0.07)' : 'rgba(255,255,255,0.06)',
        borderWidth: 1,
        borderColor: focus ? CORAL : 'rgba(255,255,255,0.12)',
        boxShadow: focus ? `0 0 0 4px ${CORAL}26` : undefined,
      }}
    >
      <Icon name={icon} size={21} color={focus ? CORAL : WHITE_70} />
      <TextInput
        placeholderTextColor="rgba(255,255,255,0.38)"
        selectionColor={CORAL}
        maxFontSizeMultiplier={2}
        accessibilityLabel={props.accessibilityLabel ?? props.placeholder}
        {...props}
        onFocus={(e) => {
          setFocus(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocus(false);
          props.onBlur?.(e);
        }}
        style={{ flex: 1, height: '100%', color: '#FFFFFF', fontSize: 17, fontWeight: '600' }}
      />
      {trailing}
    </View>
  );
}

function Divider({ label }: { label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.sm, marginVertical: 2 }}>
      <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.18)' }} />
      <Text variant="caption1" weight="800" style={{ color: WHITE_50, textTransform: 'uppercase', letterSpacing: 1.2 }}>
        {label}
      </Text>
      <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.18)' }} />
    </View>
  );
}

function SwitchLink({ lead, action, onPress }: { lead: string; action: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={action} style={({ pressed }) => ({ alignSelf: 'center', paddingVertical: space.sm, opacity: pressed ? 0.6 : 1 })}>
      <Text variant="callout" align="center" style={{ color: WHITE_70 }}>
        {lead ? `${lead} ` : ''}
        <Text variant="callout" weight="800" style={{ color: '#FFFFFF' }}>
          {action}
        </Text>
      </Text>
    </Pressable>
  );
}

/** Create account: the three promises, as one glass panel. */
function Promises() {
  const chips: [IconName, string][] = [
    ['lock', 'Private'],
    ['shield', 'Vouched for'],
    ['check', 'Your call'],
  ];
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginBottom: space.xs }} accessible accessibilityLabel="Private, vouched for, your call">
      {chips.map(([icon, label]) => (
        <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)' }}>
          <Icon name={icon} size={12} color={WHITE_70} />
          <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Apple's own button (its look is set by Apple's guidelines): white on the dark welcome. */
function AppleButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  return (
    <View style={{ height: 56, opacity: disabled ? 0.6 : 1 }} pointerEvents={disabled ? 'none' : 'auto'}>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={28}
        style={{ width: '100%', height: 56 }}
        onPress={() => {
          haptic.tap();
          onPress();
        }}
      />
    </View>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" style={({ pressed }) => ({ paddingHorizontal: space.sm, paddingVertical: space.sm, opacity: pressed ? 0.6 : 1 })}>
      <Text variant="callout" weight="800" style={{ color: '#FFFFFF' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Google's G on a white disc, so it reads on dark glass. */
function GoogleBadge() {
  return (
    <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
      <GoogleG size={16} />
    </View>
  );
}

function CodeInput({ value, onChange, disabled, onSheet }: { value: string; onChange: (v: string) => void; disabled: boolean; /** On a sheet of the same colour as the boxes. */ onSheet?: boolean }) {
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <Pressable onPress={() => ref.current?.focus()} accessible={false} style={{ alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignSelf: 'stretch', gap: space.sm }}>
        {Array.from({ length: 6 }, (_, i) => (
          <CodeBox key={i} char={value[i]} active={i === value.length && !disabled} gapAfter={i === 2} onSheet={onSheet} />
        ))}
      </View>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus
        editable={!disabled}
        accessibilityLabel="6-digit code"
        style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
      />
    </Pressable>
  );
}

function CodeBox({ char, active, gapAfter, onSheet }: { char?: string; active: boolean; gapAfter: boolean; onSheet?: boolean }) {
  const c = useColors();
  const blink = useSharedValue(1);
  useEffect(() => {
    if (!active) {
      cancelAnimation(blink);
      blink.set(1);
      return;
    }
    blink.set(withRepeat(withSequence(withTiming(0, { duration: 500 }), withTiming(1, { duration: 500 })), -1));
  }, [active, blink]);
  const caret = useAnimatedStyle(() => ({ opacity: blink.get() }));
  return (
    <View
      style={{
        flex: 1,
        maxWidth: 48,
        height: 62,
        marginRight: gapAfter ? space.sm : 0,
        borderRadius: 16,
        borderCurve: 'continuous',
        backgroundColor: onSheet ? c.fill : c.surface,
        borderWidth: 2,
        borderColor: active ? c.tint : char ? c.fillStrong : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: active ? c.tint : '#000',
        shadowOpacity: onSheet ? 0 : active ? 0.22 : 0.04,
        shadowRadius: active ? 12 : 6,
        shadowOffset: { width: 0, height: 3 },
      }}
    >
      {char ? (
        // Separate keys: the caret's blinking opacity must never carry over to the digit's view.
        <Animated.View key="digit" entering={FadeIn.duration(180)}>
          <Text style={{ fontFamily: rounded, fontSize: 28, lineHeight: 34 }} weight="800">
            {char}
          </Text>
        </Animated.View>
      ) : active ? (
        <Animated.View key="caret" style={[{ width: 2, height: 26, borderRadius: 1, backgroundColor: c.tint }, caret]} />
      ) : null}
    </View>
  );
}
