import * as Sentry from '@sentry/browser';
import posthogJs, { type PostHog } from 'posthog-js';
import { prefs } from './storage';
import { blockedKind, scrub, type Problem } from './telemetry-scrub';

/**
 * The web build's crash reports (Sentry) and usage funnel (PostHog), ADR 0075. The same rules as
 * the phone app (telemetry.ts), with the browser SDKs. Off until EXPO_PUBLIC_SENTRY_DSN /
 * EXPO_PUBLIC_POSTHOG_KEY are set for the build, and never in development.
 *
 * - Nothing personal: no name, email, account id or message; pages are route patterns, and every
 *   URL, referrer and page title is taken out of PostHog events before they leave the browser.
 * - PostHog is anonymous (a random id kept in this browser's storage, no cookies), EU-hosted, no
 *   session recording, no automatic click capture, no surveys, no location from the IP, and it
 *   loads no scripts from PostHog. "Share app usage" and the browser's Do Not Track turn it off.
 * - Sentry sends errors only (no sessions, tracing or replay), scrubbed of tokens, codes and email
 *   addresses; console and click breadcrumbs are dropped.
 */
const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
const POSTHOG_KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST ?? 'https://eu.i.posthog.com';
const ANALYTICS_OFF = 'alarina.analytics.off';
const LIVE = !__DEV__ && typeof window !== 'undefined';

export const sentryOn = LIVE && !!SENTRY_DSN;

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
    initialScope: { tags: { surface: 'web' } },
    // Errors only: no release-health sessions.
    integrations: (defaults) => defaults.filter((i) => i.name !== 'BrowserSession'),
    beforeBreadcrumb: (b) => {
      // Console lines can hold data; click breadcrumbs name the element and its text.
      if (b.category === 'console' || b.category?.startsWith('ui.')) return null;
      if (b.message) b.message = scrub(b.message);
      if (b.data) {
        const data = { ...b.data };
        for (const k of ['url', 'from', 'to']) if (typeof data[k] === 'string') data[k] = scrub(data[k]);
        b.data = data;
      }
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

/** The current page as its route pattern ("/chat/[id]"); every event carries this, not the URL. */
let currentScreen = '/';

/** Properties that would carry a real URL, referrer or page title: replaced or removed. */
const URLISH = /url|pathname|referr|title|search|hash/i;

function clean(bag: Record<string, unknown> | undefined): void {
  if (!bag) return;
  for (const key of Object.keys(bag)) if (URLISH.test(key)) delete bag[key];
}

let client: PostHog | null = null;
function posthog(): PostHog | null {
  if (!LIVE || !POSTHOG_KEY) return null;
  if (client) return client;
  client =
    posthogJs.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      persistence: 'localStorage',
      person_profiles: 'never',
      respect_dnt: true,
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_dead_clicks: false,
      rageclick: false,
      enable_heatmaps: false,
      capture_exceptions: false,
      capture_performance: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_external_dependency_loading: true,
      advanced_disable_flags: true,
      mask_personal_data_properties: true,
      before_send: (event) => {
        if (!event) return null;
        clean(event.properties);
        clean(event.$set);
        clean(event.$set_once);
        event.properties.$pathname = currentScreen;
        event.properties.$current_url = window.location.origin + currentScreen;
        event.properties.$geoip_disable = true;
        return event;
      },
    }) ?? null;
  return client;
}

/** On launch: respect "Share app usage" before anything is sent. */
export async function startAnalytics(): Promise<void> {
  const ph = posthog();
  if (!ph) return;
  if ((await prefs.get(ANALYTICS_OFF).catch(() => null)) === '1') ph.opt_out_capturing();
}

export function track(event: TrackEvent, props?: Props): void {
  posthog()?.capture(event, props);
}

/** A page, as its route pattern ("/chat/[id]"). */
export function trackScreen(name: string): void {
  currentScreen = name;
  posthog()?.capture('$pageview');
}

/** Signing out starts a new anonymous id, so two people on one browser are never linked. */
export function resetAnalytics(): void {
  posthog()?.reset();
}

export async function analyticsEnabled(): Promise<boolean> {
  return (await prefs.get(ANALYTICS_OFF).catch(() => null)) !== '1';
}

export async function setAnalyticsEnabled(on: boolean): Promise<void> {
  await (on ? prefs.remove(ANALYTICS_OFF) : prefs.set(ANALYTICS_OFF, '1'));
  const ph = posthog();
  if (ph) {
    if (on) ph.opt_in_capturing();
    else ph.opt_out_capturing();
  }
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

// The browser stops what our security rules (Caddyfile) don't allow without any error reaching the
// app, so a rule that's too strict would break something in silence. Once per kind, per visit.
if (sentryOn) {
  const seen = new Set<string>();
  document.addEventListener('securitypolicyviolation', (e) => {
    const kind = blockedKind(e.blockedURI, e.sourceFile, window.location.origin);
    const rule = e.effectiveDirective;
    if (!kind || seen.has(rule + kind)) return;
    seen.add(rule + kind);
    reportProblem('blocked_by_rules', { rule, kind });
  });
}

/** The phone app wraps its root with Sentry's; on the web the global handlers do that job. */
const SentryWeb = { wrap: <T,>(c: T): T => c };
export { SentryWeb as Sentry };
