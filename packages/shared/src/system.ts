/** ADR 0076: the admin System page. Counts, codes and states only; nothing about any member. */

export type SystemComponentKey = 'API' | 'DATABASE' | 'REDIS' | 'WORKERS' | 'EMAIL';
export type ComponentStatus = 'ok' | 'slow' | 'down' | 'off' | 'unknown';

export interface SystemDay {
  /** Lagos calendar day, YYYY-MM-DD. */
  day: string;
  downMinutes: number;
  slowMinutes: number;
  /** False before monitoring started. */
  tracked: boolean;
}

export interface SystemComponentView {
  key: SystemComponentKey;
  label: string;
  status: ComponentStatus;
  /** Short code when not ok, e.g. unreachable, timeout, stalled. */
  reason: string | null;
  latencyMs: number | null;
  checkedAt: string | null;
  /** When the current status began, if known. */
  since: string | null;
  /** Share of tracked time up in the last 30 days (0–1), null before any tracking. */
  uptime30d: number | null;
  days: SystemDay[];
}

export interface SystemIncidentView {
  id: string;
  component: SystemComponentKey;
  severity: 'DOWN' | 'SLOW';
  reason: string;
  startedAt: string;
  endedAt: string | null;
}

export type FailureSource = 'api' | 'job' | 'email' | 'push';

export interface FailureHour {
  hour: string;
  api: number;
  job: number;
  email: number;
  push: number;
}

export interface FailureGroup {
  source: FailureSource;
  name: string;
  type: string;
  count: number;
  lastAt: string;
}

export interface ProviderView {
  key: string;
  label: string;
  /** on: live; test: a sandbox or mock; off: not set up. */
  state: 'on' | 'test' | 'off';
  note: string;
}

export interface SystemView {
  checkedAt: string;
  monitoring: boolean;
  /** First time the API recorded a heartbeat. */
  trackedSince: string | null;
  components: SystemComponentView[];
  incidents: SystemIncidentView[];
  failures: {
    hours: FailureHour[];
    top: FailureGroup[];
    last24h: Record<FailureSource, number>;
    last7d: Record<FailureSource, number>;
  };
  queues: {
    failedJobs: number | null;
    deadLetters: number | null;
    waitingJobs: number | null;
    overdueNotifications: number;
    failedNotifications24h: number;
  };
  providers: ProviderView[];
}

export interface SentryIssueView {
  id: string;
  shortId: string;
  title: string;
  level: string;
  count: number;
  users: number;
  events24h: number;
  firstSeen: string;
  lastSeen: string;
  permalink: string;
}

export interface SentryProjectView {
  slug: string;
  unresolved: number | null;
  issues: SentryIssueView[];
  error: string | null;
}

export interface SentryView {
  configured: boolean;
  checkedAt: string;
  projects: SentryProjectView[];
}

export interface PostHogView {
  configured: boolean;
  checkedAt: string;
  events24h: number | null;
  devices24h: number | null;
  lastEventAt: string | null;
  link: string | null;
  error: string | null;
}
