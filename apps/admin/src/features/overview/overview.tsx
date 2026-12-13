'use client';

import { BadgeCheck, Flag, Gavel, LifeBuoy, ShieldAlert, ShieldQuestion } from 'lucide-react';
import type {
  AppealQueueItem,
  HelpAdminSummary,
  OpsOverview,
  PrivacyRequestAdminView,
  SafetyQueueItem,
  VerificationCase,
} from '@alarina/shared';
import { Page } from '@/components/shell/page';
import { Tile, TileHead } from '@/components/ui/tile';
import { Chip } from '@/components/ui/controls';
import { Stagger } from '@/motion/stagger';
import { greeting } from '@/lib/format';
import { allowed, NAV } from '@/lib/nav';
import { useApi } from '@/lib/query';
import { useStaff } from '@/lib/session';
import { cn } from '@/lib/cn';
import { GrowthTile, PilotSlot, RhythmTile } from './insight-tiles';
import { oldestOf, pauseSummary, queueSize, summaryChips } from './logic';
import { ActivityTile, PausesTile, PeopleTile } from './ops-tiles';
import { LagosClock, SkeletonTile, TileError } from './parts';
import { QueueTile } from './queue-tile';

// Queue reads are audited, so refresh every 3 minutes (only while the tab is visible).
const REFRESH = { refetchInterval: 180_000 } as const;

/** Shape of GET /admin/safety-flags (SafetyReviewService.flags; no shared type). */
interface SafetyFlagRow {
  id: string;
  subjectRef: string;
  kind: string;
  count: number;
  createdAt: string;
}

const QUEUE_CELL = 'md:col-span-3 xl:col-span-3';

/**
 * The staff overview: a bento grid that adapts to roles. Each tile calls only endpoints the
 * person's roles allow, shows counts (never people), and refreshes every few minutes.
 */
export function Overview() {
  const { me, roles, has } = useStaff();
  const isOps = has('SUPER_ADMIN', 'OPERATIONS_ADMIN');
  const isSafety = has('SAFETY_REVIEWER', 'SUPER_ADMIN');
  const isVerifier = has('VERIFICATION_REVIEWER');
  const canHelp = has('SUPPORT_AGENT', 'OPERATIONS_ADMIN', 'SUPER_ADMIN');
  const canPrivacy = has('SUPPORT_AGENT', 'SUPER_ADMIN');
  const canAnalytics = has('ANALYST', 'SUPER_ADMIN');
  const canTrends = has('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ANALYST');

  const hrefFor = (href: string): string | null => {
    const item = NAV.find((n) => n.href === href);
    return item && allowed(item, roles) ? href : null;
  };

  const ops = useApi<OpsOverview>(isOps ? '/admin/overview' : null, REFRESH);
  const reports = useApi<SafetyQueueItem[]>(isSafety ? '/admin/reports' : null, REFRESH);
  const flags = useApi<SafetyFlagRow[]>(isSafety ? '/admin/safety-flags' : null, REFRESH);
  const appeals = useApi<AppealQueueItem[]>(isSafety ? '/admin/appeals' : null, REFRESH);
  const verifications = useApi<VerificationCase[]>(isVerifier ? '/admin/verifications' : null, REFRESH);
  const help = useApi<HelpAdminSummary[]>(canHelp ? '/admin/help' : null, REFRESH);
  const privacy = useApi<PrivacyRequestAdminView[]>(canPrivacy ? '/admin/privacy-requests' : null, REFRESH);

  // Reports and verification: reviewers see their queue; operators see the overview's count.
  const reportsSize = isSafety
    ? queueSize(reports.data)
    : { value: ops.data?.queues.reportsOpen ?? null, capped: false };
  const verificationsSize = isVerifier
    ? queueSize(verifications.data)
    : { value: ops.data?.queues.verificationsToReview ?? null, capped: false };
  const pauses = ops.data ? pauseSummary(ops.data.pauses) : undefined;

  const chips = summaryChips({
    reports: isSafety || isOps ? reportsSize : undefined,
    flags: isSafety ? queueSize(flags.data) : undefined,
    appeals: isSafety ? queueSize(appeals.data) : undefined,
    verifications: isVerifier || isOps ? verificationsSize : undefined,
    help: canHelp ? queueSize(help.data) : undefined,
    privacy: canPrivacy ? queueSize(privacy.data) : undefined,
    pauses,
  });
  const anyWaiting = chips.some((c) => c.tone !== 'ok');

  return (
    <Page
      title={`${greeting()}, ${me.preferredName ?? 'there'}`}
      sub={chips.length && !anyWaiting ? 'All calm right now. Lovely work.' : 'Here’s what needs you today.'}
      chips={chips.map((c) => (
        <Chip key={c.key} tone={c.tone} dot>
          {c.text}
        </Chip>
      ))}
      actions={<LagosClock />}
    >
      <Stagger className="grid grid-flow-row-dense grid-cols-1 gap-4 md:grid-cols-6 xl:grid-cols-12">
        {(isSafety || isOps) && (
          <div className={QUEUE_CELL}>
            <QueueTile
              title="Reports"
              icon={ShieldAlert}
              busyTone="coral"
              size={reportsSize}
              loading={isSafety ? reports.isLoading : ops.isLoading}
              error={isSafety ? reports.error : ops.error}
              refetch={() => void (isSafety ? reports.refetch() : ops.refetch())}
              href={hrefFor('/safety')}
              oldest={isSafety ? oldestOf(reports.data, (r) => r.createdAt) : null}
              caption="open or in review"
              clear="All clear"
              handledBy="Safety reviewers handle these"
            />
          </div>
        )}
        {isSafety && (
          <div className={QUEUE_CELL}>
            <QueueTile
              title="Safety flags"
              icon={Flag}
              busyTone="coral"
              size={queueSize(flags.data)}
              loading={flags.isLoading}
              error={flags.error}
              refetch={() => void flags.refetch()}
              href={hrefFor('/safety')}
              oldest={oldestOf(flags.data, (f) => f.createdAt)}
              caption="automatic flags to check"
              clear="Nothing flagged. Calm seas."
            />
          </div>
        )}
        {isSafety && (
          <div className={QUEUE_CELL}>
            <QueueTile
              title="Appeals"
              icon={Gavel}
              busyTone="coral"
              size={queueSize(appeals.data)}
              loading={appeals.isLoading}
              error={appeals.error}
              refetch={() => void appeals.refetch()}
              href={hrefFor('/safety')}
              oldest={oldestOf(appeals.data, (a) => a.appealedAt)}
              caption="waiting for a fresh look"
              clear="Every appeal heard"
            />
          </div>
        )}
        {(isVerifier || isOps) && (
          <div className={QUEUE_CELL}>
            <QueueTile
              title="Verification"
              icon={BadgeCheck}
              busyTone="sand"
              size={verificationsSize}
              loading={isVerifier ? verifications.isLoading : ops.isLoading}
              error={isVerifier ? verifications.error : ops.error}
              refetch={() => void (isVerifier ? verifications.refetch() : ops.refetch())}
              href={hrefFor('/verification')}
              oldest={isVerifier ? oldestOf(verifications.data, (v) => v.startedAt) : null}
              caption="waiting for a reviewer"
              clear="All caught up"
              handledBy="Verification reviewers handle these"
            />
          </div>
        )}
        {canHelp && (
          <div className={QUEUE_CELL}>
            <QueueTile
              title="Help"
              icon={LifeBuoy}
              busyTone="sky"
              size={queueSize(help.data)}
              loading={help.isLoading}
              error={help.error}
              refetch={() => void help.refetch()}
              href={hrefFor('/support')}
              oldest={oldestOf(help.data, (h) => h.lastMessageAt)}
              caption="waiting for a reply"
              clear="Everyone answered"
            />
          </div>
        )}
        {canPrivacy && (
          <div className={QUEUE_CELL}>
            <QueueTile
              title="Privacy requests"
              icon={ShieldQuestion}
              busyTone="sky"
              size={queueSize(privacy.data)}
              loading={privacy.isLoading}
              error={privacy.error}
              refetch={() => void privacy.refetch()}
              href={hrefFor('/support')}
              oldest={oldestOf(privacy.data, (r) => r.createdAt)}
              caption="corrections and objections"
              clear="All done"
            />
          </div>
        )}

        {isOps &&
          (ops.isLoading ? (
            <>
              <SkeletonTile className="md:col-span-6 xl:col-span-5" tall />
              <SkeletonTile className="md:col-span-3 xl:col-span-4" tall />
              <SkeletonTile className="md:col-span-3 xl:col-span-3" tall />
            </>
          ) : ops.error || !ops.data ? (
            <div className="md:col-span-6 xl:col-span-12">
              <Tile>
                <TileHead title="Service at a glance" />
                <TileError error={ops.error} onRetry={() => void ops.refetch()} />
              </Tile>
            </div>
          ) : (
            <>
              <div className="md:col-span-6 xl:col-span-5">
                <PeopleTile data={ops.data} canOpenMembers={hrefFor('/members') !== null} />
              </div>
              <div className="md:col-span-3 xl:col-span-4">
                <ActivityTile data={ops.data} />
              </div>
              <div className="md:col-span-3 xl:col-span-3">
                <PausesTile data={ops.data} href={hrefFor('/operations')} />
              </div>
            </>
          ))}

        {canAnalytics && (
          <div className={cn('md:col-span-6', canTrends ? 'xl:col-span-5' : 'xl:col-span-12')}>
            <PilotSlot canOpenAnalytics={hrefFor('/analytics') !== null} />
          </div>
        )}
        {canTrends && (
          <div className={cn('md:col-span-6', canAnalytics ? 'xl:col-span-7' : 'xl:col-span-12')}>
            <GrowthTile />
          </div>
        )}
        {canTrends && (
          <div className="md:col-span-6 xl:col-span-12">
            <RhythmTile />
          </div>
        )}
      </Stagger>
    </Page>
  );
}
