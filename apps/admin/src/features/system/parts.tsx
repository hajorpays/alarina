'use client';

import type { PostHogView, ProviderView, SentryView, SystemComponentView, SystemIncidentView, SystemView } from '@alarina/shared';
import { ArrowUpRight, CheckCircle2, CircleDot } from 'lucide-react';
import { Chip } from '@/components/ui/controls';
import { Empty, ErrorNote, Skeleton, useNow } from '@/components/ui/data';
import { StackedBars } from '@/components/ui/charts';
import { Tile, TileHead } from '@/components/ui/tile';
import { ago, dayTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { dayTone, duration, reasonText, SOURCE_LABEL, STATUS_LABEL, STATUS_TONE, uptimeText } from './logic';

const DAY_COLOUR = {
  none: 'bg-[rgb(127_127_127/0.15)]',
  ok: 'bg-ok/70',
  slow: 'bg-warn/60',
  minor: 'bg-warn',
  major: 'bg-bad',
} as const;

/** One part of the service: live status, latency, and 30 days of uptime as a strip. */
export function ComponentTile({ c }: { c: SystemComponentView }) {
  const tone = STATUS_TONE[c.status];
  return (
    <Tile className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold">{c.label}</h3>
          <p className="mt-0.5 text-[12.5px] text-fg-soft">
            {c.status === 'ok' || c.status === 'off' || c.status === 'unknown'
              ? c.latencyMs != null && c.status === 'ok' && c.key !== 'WORKERS'
                ? `${c.latencyMs} ms`
                : c.checkedAt
                  ? `Checked ${ago(c.checkedAt)}`
                  : STATUS_LABEL[c.status]
              : `${reasonText(c.reason)}${c.since ? ` · since ${ago(c.since)}` : ''}`}
          </p>
        </div>
        <Chip tone={tone} dot>
          {STATUS_LABEL[c.status]}
        </Chip>
      </div>
      <div className="mt-auto">
        <div className="flex h-7 items-end gap-[3px]" role="img" aria-label={`${c.label}: ${uptimeText(c.uptime30d)} up over 30 days`}>
          {c.days.map((d) => (
            <span
              key={d.day}
              title={
                d.tracked
                  ? `${d.day}: ${d.downMinutes ? `${d.downMinutes} min down` : 'no downtime'}${d.slowMinutes ? `, ${d.slowMinutes} min slow` : ''}`
                  : `${d.day}: before tracking began`
              }
              className={cn('h-full flex-1 rounded-[3px]', DAY_COLOUR[dayTone(d)])}
            />
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[11.5px] text-fg-soft">
          <span>30 days ago</span>
          <span className="font-semibold text-fg">{uptimeText(c.uptime30d)} up</span>
          <span>Today</span>
        </div>
      </div>
    </Tile>
  );
}

export function IncidentsTile({ incidents, labels }: { incidents: SystemIncidentView[]; labels: Record<string, string> }) {
  const now = useNow(30_000);
  return (
    <Tile className="flex flex-col">
      <TileHead title="Downtime and slow spells" sub="Last 30 days, newest first" />
      {incidents.length === 0 ? (
        <Empty title="Smooth running">Every check has passed. Downtime will show here the moment anything slips.</Empty>
      ) : (
        <ul className="-mx-1 flex max-h-[360px] flex-col overflow-y-auto">
          {incidents.map((i) => (
            <li key={i.id} className="flex items-center gap-3 rounded-ctl px-1 py-2 text-[13px] odd:bg-[rgb(127_127_127/0.05)]">
              <CircleDot className={cn('size-4 shrink-0', i.endedAt ? 'text-fg-soft' : i.severity === 'DOWN' ? 'text-bad' : 'text-warn')} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">
                  {labels[i.component] ?? i.component} {i.severity === 'DOWN' ? 'down' : 'slow'}
                  <span className="font-normal text-fg-soft"> · {reasonText(i.reason)}</span>
                </div>
                <div className="text-[12px] text-fg-soft">
                  {dayTime(i.startedAt)} · {i.endedAt ? `lasted ${duration(i.startedAt, i.endedAt)}` : `ongoing for ${duration(i.startedAt, null, now)}`}
                </div>
              </div>
              {!i.endedAt && <Chip tone={i.severity === 'DOWN' ? 'bad' : 'warn'}>Now</Chip>}
            </li>
          ))}
        </ul>
      )}
    </Tile>
  );
}

export function FailuresTile({ failures }: { failures: SystemView['failures'] }) {
  const data = failures.hours.map((h) => ({ ...h, label: new Date(h.hour).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Lagos' }) }));
  const total = Object.values(failures.last24h).reduce((a, b) => a + b, 0);
  return (
    <Tile className="flex flex-col">
      <TileHead
        title="Failures"
        sub={`${total.toLocaleString('en-NG')} in 24 hours · ${Object.values(failures.last7d).reduce((a, b) => a + b, 0).toLocaleString('en-NG')} in 7 days`}
      />
      <div className="mb-3 flex flex-wrap gap-2">
        {(Object.keys(SOURCE_LABEL) as (keyof typeof SOURCE_LABEL)[]).map((s) => (
          <Chip key={s} tone={failures.last24h[s] ? 'bad' : 'ok'}>
            {SOURCE_LABEL[s]} {failures.last24h[s]}
          </Chip>
        ))}
      </div>
      <StackedBars
        data={data}
        xKey="label"
        height={200}
        series={[
          { key: 'api', label: SOURCE_LABEL.api, color: 'var(--hue-coral, #e8765c)' },
          { key: 'job', label: SOURCE_LABEL.job, color: 'var(--hue-sand, #d9a441)' },
          { key: 'email', label: SOURCE_LABEL.email, color: 'var(--hue-sky, #5b8def)' },
          { key: 'push', label: SOURCE_LABEL.push, color: 'var(--hue-mint, #3fae8c)' },
        ]}
      />
      {failures.top.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 text-[13px] text-fg-soft">
          <CheckCircle2 className="size-4 text-ok" />
          No failures in the last 24 hours. Lovely.
        </p>
      ) : (
        <table className="mt-4 w-full text-left text-[12.5px]">
          <thead className="text-fg-soft">
            <tr>
              <th className="pb-1.5 font-medium">Where</th>
              <th className="pb-1.5 font-medium">What</th>
              <th className="pb-1.5 text-right font-medium">Count</th>
              <th className="pb-1.5 text-right font-medium">Last</th>
            </tr>
          </thead>
          <tbody>
            {failures.top.map((g) => (
              <tr key={`${g.source}|${g.name}|${g.type}`} className="border-t border-edge">
                <td className="max-w-[260px] truncate py-1.5 pr-2">
                  <span className="mr-1.5 text-fg-soft">{SOURCE_LABEL[g.source]}</span>
                  <span className="font-mono text-[12px]">{g.name}</span>
                </td>
                <td className="max-w-[160px] truncate py-1.5 pr-2">{g.type}</td>
                <td className="py-1.5 text-right font-semibold tabular-nums">{g.count}</td>
                <td className="py-1.5 text-right text-fg-soft">{ago(g.lastAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Tile>
  );
}

function Count({ label, value, bad }: { label: string; value: number | null; bad?: boolean }) {
  return (
    <div className="rounded-ctl border border-edge p-3">
      <div className="text-[12px] text-fg-soft">{label}</div>
      <div className={cn('mt-1 font-display text-[26px] font-bold leading-none tabular-nums', bad && value ? 'text-bad' : '')}>{value ?? '—'}</div>
    </div>
  );
}

export function QueuesTile({ q }: { q: SystemView['queues'] }) {
  return (
    <Tile>
      <TileHead title="Queues" sub="Background work right now" />
      <div className="grid grid-cols-2 gap-2">
        <Count label="Jobs waiting" value={q.waitingJobs} />
        <Count label="Jobs failed" value={q.failedJobs} bad />
        <Count label="Gave up (dead letters)" value={q.deadLetters} bad />
        <Count label="Alerts overdue" value={q.overdueNotifications} bad />
        <Count label="Alerts failed today" value={q.failedNotifications24h} bad />
      </div>
    </Tile>
  );
}

const SENTRY_ERRORS: Record<string, string> = {
  token_refused: 'Sentry refused the token. Check its scopes.',
  project_not_found: 'Project not found in Sentry.',
  unreachable: 'Couldn’t reach Sentry just now.',
};

export function SentryTile({ data, error, loading, onRetry }: { data?: SentryView; error: unknown; loading: boolean; onRetry: () => void }) {
  return (
    <Tile className="flex flex-col">
      <TileHead title="Sentry" sub="Open crash and error reports" />
      {loading ? (
        <Skeleton className="h-32 w-full" />
      ) : error ? (
        <ErrorNote error={error} onRetry={onRetry} />
      ) : !data?.configured ? (
        <p className="text-[13px] text-fg-soft">
          Crash reports are flowing to Sentry. To list them here, add a read-only <span className="font-mono">SENTRY_API_TOKEN</span> and{' '}
          <span className="font-mono">SENTRY_ORG</span> to the API.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {data.projects.map((p) => (
            <div key={p.slug}>
              <div className="mb-1.5 flex items-center justify-between text-[13px]">
                <span className="font-semibold">{p.slug}</span>
                {p.error ? <Chip tone="warn">{SENTRY_ERRORS[p.error] ?? p.error}</Chip> : <Chip tone={p.unresolved ? 'bad' : 'ok'}>{p.unresolved ?? 0} open</Chip>}
              </div>
              {!p.error && p.issues.length === 0 && <p className="text-[12.5px] text-fg-soft">All clear. Nothing open.</p>}
              <ul className="flex flex-col">
                {p.issues.map((i) => (
                  <li key={i.id} className="border-t border-edge py-1.5 text-[12.5px]">
                    <a href={i.permalink || undefined} target="_blank" rel="noreferrer noopener" className="group flex items-start gap-2">
                      <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', i.level === 'fatal' || i.level === 'error' ? 'bg-bad' : 'bg-warn')} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 font-medium group-hover:underline">{i.title}</span>
                        <span className="text-fg-soft">
                          {i.shortId} · {i.count} events{i.users ? ` · ${i.users} people` : ''} · {i.events24h} today · last {ago(i.lastSeen)}
                        </span>
                      </span>
                      {i.permalink && <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 opacity-50" />}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Tile>
  );
}

export function PostHogTile({ data, error, loading, onRetry }: { data?: PostHogView; error: unknown; loading: boolean; onRetry: () => void }) {
  return (
    <Tile className="flex flex-col">
      <TileHead
        title="PostHog"
        sub="App usage arriving"
        right={
          data?.link ? (
            <a href={data.link} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent">
              Open funnels <ArrowUpRight className="size-3.5" />
            </a>
          ) : undefined
        }
      />
      {loading ? (
        <Skeleton className="h-20 w-full" />
      ) : error ? (
        <ErrorNote error={error} onRetry={onRetry} />
      ) : !data?.configured ? (
        <p className="text-[13px] text-fg-soft">
          To check usage arrives, add <span className="font-mono">POSTHOG_PERSONAL_API_KEY</span> and <span className="font-mono">POSTHOG_PROJECT_ID</span> to the API.
        </p>
      ) : data.error ? (
        <Chip tone="warn">{data.error === 'key_refused' ? 'PostHog refused the key' : 'Couldn’t reach PostHog just now'}</Chip>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Count label="Events today" value={data.events24h} />
          <Count label="Phones today" value={data.devices24h} />
          <p className="col-span-2 text-[12.5px] text-fg-soft">{data.lastEventAt ? `Last event ${ago(data.lastEventAt)}` : 'Waiting for the first event from the app.'}</p>
        </div>
      )}
    </Tile>
  );
}

const PROVIDER_TONE = { on: 'ok', test: 'warn', off: 'neutral' } as const;
const PROVIDER_LABEL = { on: 'Live', test: 'Test', off: 'Off' } as const;

export function ProvidersTile({ providers }: { providers: ProviderView[] }) {
  return (
    <Tile>
      <TileHead title="Services we rely on" sub="How each is set up on the API" />
      <ul className="flex flex-col">
        {providers.map((p) => (
          <li key={p.key} className="flex items-center gap-3 border-t border-edge py-2 text-[13px] first:border-t-0">
            <span className="min-w-0 flex-1">
              <span className="font-medium">{p.label}</span>
              <span className="block truncate text-[12px] text-fg-soft">{p.note}</span>
            </span>
            <Chip tone={PROVIDER_TONE[p.state]} dot>
              {PROVIDER_LABEL[p.state]}
            </Chip>
          </li>
        ))}
      </ul>
    </Tile>
  );
}
