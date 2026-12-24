import { Inject, Injectable } from '@nestjs/common';
import type { PostHogView, SentryIssueView, SentryProjectView, SentryView } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { scrubText } from './sentry';

const SENTRY_CACHE_MS = 60_000;
const POSTHOG_CACHE_MS = 5 * 60_000;
const TIMEOUT_MS = 8_000;

type Fetch = typeof fetch;

interface RawSentryIssue {
  id?: unknown;
  shortId?: unknown;
  title?: unknown;
  level?: unknown;
  count?: unknown;
  userCount?: unknown;
  firstSeen?: unknown;
  lastSeen?: unknown;
  permalink?: unknown;
  stats?: { '24h'?: [number, number][] };
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : 0);

/** Sentry's reply, reduced to what the page shows. Titles are scrubbed again; links must be Sentry's. */
export function toIssue(raw: RawSentryIssue): SentryIssueView {
  const permalink = str(raw.permalink, 300);
  return {
    id: str(raw.id, 40),
    shortId: str(raw.shortId, 60),
    title: scrubText(str(raw.title, 300)),
    level: str(raw.level, 20) || 'error',
    count: num(raw.count),
    users: num(raw.userCount),
    events24h: (raw.stats?.['24h'] ?? []).reduce((sum, [, n]) => sum + (typeof n === 'number' ? n : 0), 0),
    firstSeen: str(raw.firstSeen, 40),
    lastSeen: str(raw.lastSeen, 40),
    permalink: /^https:\/\/[a-z0-9-]+\.sentry\.io\//.test(permalink) ? permalink : '',
  };
}

/**
 * Reads Sentry's open issues and PostHog's event counts for the System page (ADR 0076), with
 * read-only keys, cached briefly so the page never hammers either service. Errors become a short
 * code; provider messages are never passed on.
 */
@Injectable()
export class ExternalMonitorsService {
  private sentryCache: { at: number; view: SentryView } | null = null;
  private posthogCache: { at: number; view: PostHogView } | null = null;
  /** Test hook. */
  fetcher: Fetch = (...args) => fetch(...args);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async sentry(now = Date.now()): Promise<SentryView> {
    const cfg = this.config.monitoring.sentry;
    if (!cfg) return { configured: false, checkedAt: new Date(now).toISOString(), projects: [] };
    if (this.sentryCache && now - this.sentryCache.at < SENTRY_CACHE_MS) return this.sentryCache.view;
    const projects: SentryProjectView[] = await Promise.all(
      cfg.projects.map(async (slug) => {
        try {
          const url = `${cfg.apiUrl}/api/0/projects/${cfg.org}/${slug}/issues/?query=is%3Aunresolved&statsPeriod=24h&sort=date&limit=10`;
          const res = await this.fetcher(url, {
            headers: { authorization: `Bearer ${cfg.token}`, accept: 'application/json' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          if (!res.ok) return { slug, unresolved: null, issues: [], error: res.status === 401 || res.status === 403 ? 'token_refused' : res.status === 404 ? 'project_not_found' : `http_${res.status}` };
          const body = (await res.json());
          const issues = Array.isArray(body) ? (body as RawSentryIssue[]).map(toIssue) : [];
          const hits = Number(res.headers.get('x-hits'));
          return { slug, unresolved: Number.isFinite(hits) && hits >= 0 ? hits : issues.length, issues, error: null };
        } catch {
          return { slug, unresolved: null, issues: [], error: 'unreachable' };
        }
      }),
    );
    const view = { configured: true, checkedAt: new Date(now).toISOString(), projects };
    this.sentryCache = { at: now, view };
    return view;
  }

  async posthog(now = Date.now()): Promise<PostHogView> {
    const cfg = this.config.monitoring.posthog;
    const base = { checkedAt: new Date(now).toISOString(), events24h: null, devices24h: null, lastEventAt: null };
    if (!cfg) return { ...base, configured: false, link: null, error: null };
    if (this.posthogCache && now - this.posthogCache.at < POSTHOG_CACHE_MS) return this.posthogCache.view;
    const link = `${cfg.host}/project/${cfg.projectId}`;
    let view: PostHogView;
    try {
      const res = await this.fetcher(`${cfg.host}/api/projects/${cfg.projectId}/query/`, {
        method: 'POST',
        headers: { authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          query: {
            kind: 'HogQLQuery',
            query: 'select count(), uniq(distinct_id), max(timestamp) from events where timestamp > now() - interval 1 day',
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        view = { ...base, configured: true, link, error: res.status === 401 || res.status === 403 ? 'key_refused' : `http_${res.status}` };
      } else {
        const body = (await res.json()) as { results?: unknown[][] };
        const row = body.results?.[0] ?? [];
        const last = typeof row[2] === 'string' && !row[2].startsWith('1970') ? row[2] : null;
        view = { checkedAt: base.checkedAt, configured: true, link, error: null, events24h: num(row[0]), devices24h: num(row[1]), lastEventAt: last };
      }
    } catch {
      view = { ...base, configured: true, link, error: 'unreachable' };
    }
    this.posthogCache = { at: now, view };
    return view;
  }
}
