import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { MIN_CELL_SIZE, type AnalyticsReport, type Breakdown, type CountMetric, type DurationMetric, type RateMetric } from '@alarina/shared';
import { ErrorLine, Hint, Tabs, when } from '@/features/staff-ui';
import { api, errorMessage } from '@/lib/api';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Text } from '@/ui/primitives';

type Range = '30' | '90' | '365';
const pct = (r: number) => `${Math.round(r * 100)}%`;
const day = (d: Date) => d.toISOString().slice(0, 10);

/** Pilot analytics (ANALYST / SUPER_ADMIN, ADR 0018): totals only, small groups hidden, "not tracked" is not zero. */
export default function Analytics() {
  const c = useColors();
  const [range, setRange] = useState<Range>('30');
  const [report, setReport] = useState<AnalyticsReport>();
  const [error, setError] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const q = `?from=${day(new Date(Date.now() - (Number(range) - 1) * 86_400_000))}&to=${day(new Date())}`;
      setReport(await api<AnalyticsReport>(`/admin/analytics${q}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [range]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const r = report;
  return (
    <RefreshScroll
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      refreshing={refreshing}
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}
    >
      <Stack.Screen options={{ title: 'Pilot Analytics' }} />
      <Tabs
        value={range}
        options={[
          { key: '30', label: '30 days' },
          { key: '90', label: '90 days' },
          { key: '365', label: '1 year' },
        ]}
        onChange={(v) => {
          setReport(undefined);
          setRange(v);
        }}
      />
      <Hint>Totals only. Groups under {MIN_CELL_SIZE} are hidden. “Not tracked” is different from zero. Every view is logged.</Hint>
      <ErrorLine message={error} />
      {r ? (
        <>
          <Hint>
            {when(r.window.from, false)} to {when(new Date(Date.parse(r.window.to) - 1).toISOString(), false)}
          </Hint>
          <Section title="Acquisition">
            <Count label="Matchmakers recruited" m={r.acquisition.matchmakersRecruited} />
            <Rate label="Repeat matchmakers" m={r.acquisition.repeatMatchmakers} />
            <Count label="Nominations" m={r.acquisition.nominations} />
            <Rate label="Invitation acceptance" m={r.acquisition.invitationAcceptance} />
            <Count label="Network referrals" m={r.acquisition.networkReferrals} />
            <Rate label="Referral acceptance" m={r.acquisition.referralAcceptance} />
            <Count label="Marketing spend" m={r.acquisition.marketingSpend} />
            <Count label="Acquisition cost" m={r.acquisition.acquisitionCost} />
          </Section>
          <Section title="Participation">
            <Rate label="Onboarding completed after accepting" m={r.participation.onboardingCompletionAfterAcceptance} />
            <Count label="Active, eligible now" m={r.participation.activeEligibleParticipants} />
          </Section>
          <Cells title="By age" b={r.participation.byAgeBand} />
          <Cells title="By state" b={r.participation.byState} />
          <Cells title="By intention" b={r.participation.byIntention} />
          <Section title="Trust">
            <Count label="Verifications started" m={r.trust.verificationsStarted} />
            <Rate label="Verified, of activated" m={r.trust.verificationCompletion} />
            <Count label="Recommendations written" m={r.trust.recommendationsSubmitted} />
            <Rate label="Recommendations accepted" m={r.trust.recommendationAcceptance} />
          </Section>
          <Section title="Introductions">
            <Rate label="Eligible people offered one" m={r.introductions.participantsOffered} />
            <Rate label="Mutual approval (all types)" m={r.introductions.mutualApprovalOverall} />
            <Count label="Platform candidates" m={r.introductions.platformCandidatesGenerated} />
            <Count label="…across unrelated networks" m={r.introductions.platformCandidatesAcrossNetworks} />
            <Duration label="Time to first introduction" m={r.introductions.timeToFirstIntroduction} />
            <Count label="Conversations opened" m={r.introductions.conversationsOpened} />
            {r.introductions.byType.map((t) => (
              <Rate key={t.type} label={`${t.label}: mutual approval`} m={t.mutualApproval} />
            ))}
          </Section>
          <Section title="Safety">
            <Count label="Reports" m={r.safety.reports} />
            <Count label="Restrictions and suspensions" m={r.safety.safetyActions} />
            <Count label="Feedback ratings" m={r.safety.userFeedback} />
          </Section>
          <Cells title="Reports by category" b={r.safety.reportsByCategory} />
          <Cells title="Feedback by rating" b={r.safety.feedbackByRating} />
          <Hint>Pilot hypotheses come from the product plan and are not benchmarks.</Hint>
        </>
      ) : null}
    </RefreshScroll>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm, marginTop: space.sm }}>
      <Text variant="title3" weight="800" style={{ paddingHorizontal: space.xs }}>
        {title}
      </Text>
      <View style={{ borderRadius: radius.card - 6, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.surface }}>{children}</View>
    </View>
  );
}

function Stat({ label, value, hint, muted }: { label: string; value: string; hint?: string | null; muted?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator, marginTop: -StyleSheet.hairlineWidth }}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="subheadline">{label}</Text>
        {hint ? (
          <Text variant="caption1" color="secondaryLabel">
            {hint}
          </Text>
        ) : null}
      </View>
      <Text variant={muted ? 'footnote' : 'title3'} weight={muted ? '500' : '800'} color={muted ? 'secondaryLabel' : 'label'} style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
    </View>
  );
}

function Count({ label, m }: { label: string; m: CountMetric }) {
  return m.status === 'NOT_TRACKED' ? <Stat label={label} value="Not tracked" muted /> : <Stat label={label} value={String(m.value ?? 0)} />;
}

function Rate({ label, m }: { label: string; m: RateMetric }) {
  const h = m.hypothesis ? (m.hypothesis.max ? `Hypothesis ${pct(m.hypothesis.min)}–${pct(m.hypothesis.max)}` : `Hypothesis ${pct(m.hypothesis.min)}+`) : null;
  if (m.status === 'NOT_TRACKED') return <Stat label={label} value="Not tracked" muted hint={h} />;
  if (m.status !== 'OK' || m.rate === null) return <Stat label={label} value="No data" muted hint={h} />;
  return <Stat label={label} value={pct(m.rate)} hint={[`${m.numerator} of ${m.denominator}`, h].filter(Boolean).join(' · ')} />;
}

function Duration({ label, m }: { label: string; m: DurationMetric }) {
  return m.medianDays === null ? <Stat label={label} value="No data" muted /> : <Stat label={label} value={`${m.medianDays} days`} hint={`Median across ${m.sample}`} />;
}

function Cells({ title, b }: { title: string; b: Breakdown }) {
  if (b.cells.length === 0) return null;
  return (
    <Section title={title}>
      {b.cells.map((cell) => (
        <Stat key={cell.key} label={cell.label} value={cell.count === null ? 'Hidden' : String(cell.count)} muted={cell.count === null} />
      ))}
    </Section>
  );
}
