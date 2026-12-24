/**
 * The web build: no crash reports or analytics yet (ADR 0075 covers the phone apps first).
 * The same functions as telemetry.ts, doing nothing.
 */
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
  | 'invite_shared';

export const sentryOn = false;
export const analyticsAvailable = false;
export async function startAnalytics(): Promise<void> {}
export function track(_event: TrackEvent, _props?: Record<string, string | number | boolean>): void {}
export function trackScreen(_name: string): void {}
export function resetAnalytics(): void {}
export async function analyticsEnabled(): Promise<boolean> {
  return false;
}
export async function setAnalyticsEnabled(_on: boolean): Promise<void> {}
export function reportError(_error: unknown): void {}
export const Sentry = { wrap: <T,>(c: T): T => c };
