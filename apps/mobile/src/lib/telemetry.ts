import * as Sentry from '@sentry/react-native';
import PostHog from 'posthog-react-native';
import { prefs } from './storage';
import { scrub, type Problem } from './telemetry-scrub';

/**
 * Crash reports (Sentry) and where people drop off (PostHog), ADR 0075. Both stay off until their
 * keys are set for the build (EXPO_PUBLIC_SENTRY_DSN, EXPO_PUBLIC_POSTHOG_KEY), and never in dev.
 *
 * - Nothing personal: no name, email, account id or message; screens are route patterns.
 * - PostHog is anonymous (a random id per install), EU-hosted, no session recording, no automatic
 *   tap capture, no location from the IP. "Share app usage" in Privacy & Data turns it off.
 * - Sentry sends errors only, scrubbed of tokens, codes and email addresses; no replay.
 */
const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
const POSTHOG_KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST ?? 'https://eu.i.posthog.com';
const ANALYTICS_OFF = 'alarina.analytics.off';
const LIVE = !__DEV__;

export const sentryOn = LIVE && !!SENTRY_DSN;

/** The funnel steps we count. Properties are short labels and numbers, never free text. */
export type TrackEvent =
  | 'sign_in_started'
  | 'sign_in_code_sent'
  | 'signed_in'
  | 'photo_added'
  | 'photo_refused'
  | 'setup_step_viewed'
  | 'setup_completed'
  | 'interested_sent'
  | 'message_sent'
  | 'invite_shared'
  | 'date_planned'
  | 'safe_check_in'
  | 'friend_introduced'
  | 'location_shared';
type Props = Record<string, string | number | boolean>;

if (sentryOn) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENV ?? 'production',
    sendDefaultPii: false,
    tracesSampleRate: 0,
    // Errors only: no session replay, no feedback widget, no console breadcrumbs (they can hold data).
    beforeBreadcrumb: (b) => {
      if (b.category === 'console') return null;
      if (b.message) b.message = scrub(b.message);
      if (b.data && typeof b.data.url === 'string') b.data = { ...b.data, url: scrub(b.data.url) };
      return b;
    },
    beforeSend: (event) => {
      delete event.user;
      if (event.request) event.request = { url: event.request.url ? scrub(event.request.url) : undefined };
      if (event.message) event.message = scrub(event.message);
      for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrub(ex.value);
      return event;
    },
  });
}

let client: PostHog | null = null;
function posthog(): PostHog | null {
  if (!LIVE || !POSTHOG_KEY) return null;
  client ??= new PostHog(POSTHOG_KEY, {
    host: POSTHOG_HOST,
    captureAppLifecycleEvents: true,
    disableGeoip: true,
    personProfiles: 'never',
    enableSessionReplay: false,
  });
  return client;
}

/** On launch: respect "Share app usage" before anything is sent. */
export async function startAnalytics(): Promise<void> {
  const ph = posthog();
  if (!ph) return;
  if ((await prefs.get(ANALYTICS_OFF).catch(() => null)) === '1') await ph.optOut();
}

export function track(event: TrackEvent, props?: Props): void {
  posthog()?.capture(event, props);
}

/** The current screen as its route pattern. */
let currentScreen = '/';

/** A screen, as its route pattern ("/chat/[id]"). */
export function trackScreen(name: string): void {
  currentScreen = name;
  posthog()?.screen(name);
}

/** Signing out starts a new anonymous id, so two people on one phone are never linked. */
export function resetAnalytics(): void {
  posthog()?.reset();
}

export async function analyticsEnabled(): Promise<boolean> {
  return (await prefs.get(ANALYTICS_OFF).catch(() => null)) !== '1';
}

export async function setAnalyticsEnabled(on: boolean): Promise<void> {
  await (on ? prefs.remove(ANALYTICS_OFF) : prefs.set(ANALYTICS_OFF, '1'));
  const ph = posthog();
  if (ph) await (on ? ph.optIn() : ph.optOut());
}

/** Whether analytics is set up for this build at all (the toggle only shows when it is). */
export const analyticsAvailable = LIVE && !!POSTHOG_KEY;

/** A crash the app caught itself (the error screen). */
export function reportError(error: unknown): void {
  if (sentryOn) Sentry.captureException(error);
}

/**
 * Something that failed without crashing (ADR 0075): its name, the page's pattern and short labels.
 * Never the message, file or address, which could say whose it was.
 */
export function reportProblem(problem: Problem, labels: Record<string, string> = {}): void {
  if (!sentryOn) return;
  Sentry.withScope((scope) => {
    scope.setTags({ ...labels, problem, screen: currentScreen });
    scope.setFingerprint([problem, ...Object.values(labels)]);
    Sentry.captureMessage([problem, ...Object.values(labels)].join(' · '), 'error');
  });
}

export { Sentry };
