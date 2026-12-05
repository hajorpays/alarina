'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  MIN_CELL_SIZE,
  type AnalyticsReport,
  type Breakdown,
  type CountMetric,
  type DurationMetric,
  type RateMetric,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { Button, Card, TextField } from '@/components/ui';
import { FormError, UsageNote } from '@/components/form';
import { TableSkeleton } from '@/components/skeleton';

const pct = (r: number) => `${Math.round(r * 100)}%`;

function hypothesisText(h?: { min: number; max?: number }) {
  if (!h) return null;
  return h.max ? `Pilot hypothesis ${pct(h.min)}–${pct(h.max)}` : `Pilot hypothesis ${pct(h.min)}+`;
}

function Count({ label, m, hint }: { label: string; m: CountMetric; hint?: string }) {
  return (
    <Stat label={label} hint={hint}>
      {m.status === 'NOT_TRACKED' ? (
        <span className="text-body font-normal text-ink-soft">Not tracked yet</span>
      ) : (
        m.value
      )}
    </Stat>
  );
}

function Rate({ label, m, hint }: { label: string; m: RateMetric; hint?: string }) {
  const h = hypothesisText(m.hypothesis);
  return (
    <Stat
      label={label}
      hint={[
        m.status === 'OK' ? `${m.numerator} of ${m.denominator}` : 'Nothing to measure yet',
        h,
        hint,
      ]
        .filter(Boolean)
        .join(' · ')}
    >
      {m.status === 'OK' && m.rate !== null ? (
        pct(m.rate)
      ) : (
        <span className="text-body font-normal text-ink-soft">No data</span>
      )}
    </Stat>
  );
}

function Duration({ label, m }: { label: string; m: DurationMetric }) {
  return (
    <Stat label={label} hint={m.sample ? `Median across ${m.sample}` : undefined}>
      {m.medianDays === null ? (
        <span className="text-body font-normal text-ink-soft">No data</span>
      ) : (
        `${m.medianDays} days`
      )}
    </Stat>
  );
}

function Stat({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <p className="text-subheadline text-ink-soft">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{children}</p>
      {hint && <p className="mt-1 text-caption text-ink-soft">{hint}</p>}
    </div>
  );
}

function Cells({ title, b }: { title: string; b: Breakdown }) {
  const max = Math.max(1, ...b.cells.map((c) => c.count ?? 0));
  return (
    <div>
      <h3 className="text-subheadline font-medium text-ink">{title}</h3>
      <ul className="mt-2 flex flex-col gap-1.5">
        {b.cells.map((c) => (
          <li
            key={c.key}
            className="grid grid-cols-[9rem_1fr_3.5rem] items-center gap-2 text-subheadline"
          >
            <span className="truncate text-ink-soft">{c.label}</span>
            <span className="h-2 rounded-full bg-sand">
              {c.count ? (
                <span
                  className="block h-2 rounded-full bg-sage"
                  style={{ width: `${(c.count / max) * 100}%` }}
                />
              ) : null}
            </span>
            <span className="text-right tabular-nums text-ink">
              {c.count === null ? `<${MIN_CELL_SIZE}` : c.count}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{children}</div>
    </Card>
  );
}

/** ANALYST view of the Lagos pilot funnel. Aggregates only; small groups are hidden. */
export function AnalyticsView() {
  const router = useRouter();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<AnalyticsReport>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (f: string, t: string) => {
      setBusy(true);
      setError(undefined);
      try {
        const q = new URLSearchParams();
        if (f) q.set('from', f);
        if (t) q.set('to', t);
        setReport(await api<AnalyticsReport>(`/admin/analytics${q.size ? `?${q}` : ''}`));
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) router.replace('/sign-in?next=/analytics');
        else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
      } finally {
        setBusy(false);
      }
    },
    [router],
  );

  useEffect(() => {
    void load('', '');
  }, [load]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
          Pilot analytics
        </h1>
        <p className="mt-2 text-ink-soft">
          Totals and rates only — never lists of people. Groups smaller than {MIN_CELL_SIZE} are
          hidden. &ldquo;Not tracked yet&rdquo; is different from zero. Every view is logged.
        </p>
      </div>
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void load(from, to);
        }}
      >
        <div className="flex-1">
          <TextField
            id="from"
            type="date"
            label="From"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="flex-1">
          <TextField
            id="to"
            type="date"
            label="To (inclusive)"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
        <Button type="submit" busy={busy}>
          Update
        </Button>
      </form>
      <FormError message={error} />

      {!report ? (
        !error && <TableSkeleton rows={5} />
      ) : (
        <>
          <p className="text-subheadline text-ink-soft">
            {formatDate(report.window.from, false)} to{' '}
            {formatDate(new Date(Date.parse(report.window.to) - 1).toISOString(), false)} ·
            generated {formatDate(report.generatedAt)}
          </p>

          <Section title="Matchmakers and invitations">
            <Count label="Matchmakers recruited" m={report.acquisition.matchmakersRecruited} />
            <Rate
              label="Repeat matchmakers"
              m={report.acquisition.repeatMatchmakers}
              hint="2+ actions in the period"
            />
            <Count label="Nominations" m={report.acquisition.nominations} />
            <Rate label="Invitation acceptance" m={report.acquisition.invitationAcceptance} />
            <Count label="Network referrals" m={report.acquisition.networkReferrals} />
            <Rate label="Referral acceptance" m={report.acquisition.referralAcceptance} />
            <Count label="Marketing spend" m={report.acquisition.marketingSpend} />
            <Count label="Acquisition cost" m={report.acquisition.acquisitionCost} />
          </Section>

          <Section title="Participation">
            <Rate
              label="Onboarding completed after accepting"
              m={report.participation.onboardingCompletionAfterAcceptance}
            />
            <Count
              label="Active, eligible participants now"
              m={report.participation.activeEligibleParticipants}
            />
          </Section>

          <Card>
            <h2 className="text-lg font-semibold text-ink">Who is eligible now</h2>
            <div className="mt-4 grid gap-6 sm:grid-cols-2">
              <Cells title="Age band" b={report.participation.byAgeBand} />
              <Cells title="State" b={report.participation.byState} />
              <Cells title="Looking for" b={report.participation.byIntention} />
            </div>
          </Card>

          <Section title="Trust">
            <Count label="Verifications started" m={report.trust.verificationsStarted} />
            <Rate
              label="Verified, of participants activated"
              m={report.trust.verificationCompletion}
            />
            <Count label="Recommendations written" m={report.trust.recommendationsSubmitted} />
            <Rate label="Recommendations accepted" m={report.trust.recommendationAcceptance} />
          </Section>

          <Section title="Introductions">
            <Rate
              label="Eligible people offered an introduction"
              m={report.introductions.participantsOffered}
            />
            <Rate
              label="Mutual approval (all types)"
              m={report.introductions.mutualApprovalOverall}
            />
            <Count
              label="Platform candidates generated"
              m={report.introductions.platformCandidatesGenerated}
            />
            <Count
              label="…of which across unrelated networks"
              m={report.introductions.platformCandidatesAcrossNetworks}
            />
            <Duration
              label="Time to first introduction"
              m={report.introductions.timeToFirstIntroduction}
            />
            <Count label="Conversations opened" m={report.introductions.conversationsOpened} />
          </Section>

          <Card>
            <h2 className="text-lg font-semibold text-ink">By introduction type</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {report.introductions.byType.map((t) => (
                <Rate
                  key={t.type}
                  label={`${t.label} — mutual approval`}
                  m={t.mutualApproval}
                  hint={`${t.offered.value ?? 0} offered`}
                />
              ))}
            </div>
          </Card>

          <Section title="Safety">
            <Count label="Reports" m={report.safety.reports} />
            <Count label="Restrictions and suspensions" m={report.safety.safetyActions} />
            <Count label="User feedback" m={report.safety.userFeedback} />
          </Section>
          <Card>
            <Cells title="Reports by category" b={report.safety.reportsByCategory} />
          </Card>
          <Card>
            <Cells title="Feedback ratings" b={report.safety.feedbackByRating} />
          </Card>
        </>
      )}

      <UsageNote>
        Pilot hypotheses come from the product plan and are not benchmarks. Definitions for every
        figure are in docs/operations/analytics.md.
      </UsageNote>
    </div>
  );
}
