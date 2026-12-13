'use client';

import {
  ACCESS_PURPOSES,
  ACCESS_PURPOSE_KEYS,
  REPORT_CATEGORIES,
  SAFETY_ACTIONS,
  SAFETY_REASON_CODES,
  type AccessPurpose,
  type SafetyAction,
  type SafetyCaseView,
  type SafetyQueueItem,
  type SafetyReasonCode,
} from '@alarina/shared';
import { BadgeCheck, FileText, Lock, MessageSquareText, RotateCcw, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, Chip, Switch } from '@/components/ui/controls';
import { ErrorNote, useNow } from '@/components/ui/data';
import { Sheet } from '@/components/ui/sheet';
import { Tile } from '@/components/ui/tile';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { day, dayTime } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { APPEALS, REPORTS, useSafetyPost } from './api';
import { CategoryChip, ChoiceChips, ChoiceList, Confirm, SectionLabel, URGENCY_TEXT } from './bits';
import { EvidenceMediaGrid } from './evidence-media';
import {
  actionErrorMessage,
  isRestrictive,
  NOTE_MAX,
  reasonsForDecision,
  REINSTATE_REASONS,
  suggestedReason,
  urgency,
  waitLabel,
} from './logic';

const PURPOSE_HINT: Record<AccessPurpose, string> = {
  INVESTIGATE_REPORT: 'The usual reason: you’re reviewing what was reported.',
  USER_SAFETY_EMERGENCY: 'Someone may be at risk right now.',
  LEGAL_REQUEST: 'A documented request from a court or authority.',
};

const ACTION_HINT: Record<SafetyAction, string> = {
  NO_ACTION: 'The case closes. Nothing changes for either person; the reporter sees it was reviewed.',
  MATCHING_RESTRICTED:
    'Right away: out of matching and pending introductions close. Conversations they already have carry on. They aren’t told.',
  SUSPENDED:
    'Right away: signed out everywhere, every introduction closes, their conversations become unavailable and referrals about them are revoked. They can appeal.',
};

export const ACTION_DONE: Record<SafetyAction, string> = {
  NO_ACTION: 'Case closed with no action',
  MATCHING_RESTRICTED: 'Removed from matching',
  SUSPENDED: 'Account suspended',
};

const STATUS_LABEL = { OPEN: 'New', IN_REVIEW: 'In review', RESOLVED: 'Decided' } as const;

/** The header card of a case. Shares its layoutId with the queue row so the row morphs into it. */
export function CaseHeader({ item, layoutId }: { item: SafetyQueueItem; layoutId?: string }) {
  const now = useNow();
  const level = urgency(item.createdAt, now);
  return (
    <Tile layoutId={layoutId} className="mb-5 !p-4">
      <div className="flex flex-wrap items-center gap-2">
        <CategoryChip category={item.category} />
        <Chip tone={item.status === 'RESOLVED' ? 'ok' : item.status === 'IN_REVIEW' ? 'accent' : 'neutral'}>{STATUS_LABEL[item.status]}</Chip>
        {item.legalHold && (
          <Chip tone="accent">
            <Lock className="size-3" /> Legal hold
          </Chip>
        )}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <div className="text-[11.5px] text-fg-faint">Reported person</div>
          <div className="font-mono text-[15px] font-semibold tracking-wide">{item.subjectRef}</div>
        </div>
        <div className="text-right">
          <div className="text-[11.5px] text-fg-faint">{item.status === 'RESOLVED' ? 'Reported' : 'Waiting'}</div>
          <div className={cn('text-[15px] font-semibold', item.status !== 'RESOLVED' && URGENCY_TEXT[level])}>
            {item.status === 'RESOLVED' ? day(item.createdAt) : waitLabel(item.createdAt, now)}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-fg-soft">
        <span>
          {item.reportsAgainstSubject} {item.reportsAgainstSubject === 1 ? 'report' : 'reports'} about this person
        </span>
        <span>{item.evidenceMessages} shared messages</span>
        <span>{item.hasDetails ? 'Reporter added details' : 'Category only'}</span>
      </div>
    </Tile>
  );
}

/** The right-side case panel: open with a purpose, review, decide. */
export function CaseSheet({
  item,
  open,
  onOpenChange,
  onDecided,
}: {
  item: SafetyQueueItem | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDecided: (id: string) => void;
}) {
  return (
    <Sheet
      open={open && item !== null}
      onOpenChange={onOpenChange}
      title="Safety case"
      description={item ? `Reported ${dayTime(item.createdAt)} · ${REPORT_CATEGORIES[item.category] ?? item.category}` : undefined}
    >
      {item && <CaseBody key={item.id} item={item} onDecided={onDecided} close={() => onOpenChange(false)} />}
    </Sheet>
  );
}

function CaseBody({ item, onDecided, close }: { item: SafetyQueueItem; onDecided: (id: string) => void; close: () => void }) {
  const calm = useCalm();
  const [purpose, setPurpose] = useState<AccessPurpose>('INVESTIGATE_REPORT');
  const [view, setView] = useState<SafetyCaseView | null>(null);
  const openCase = useSafetyPost<{ id: string; purpose: AccessPurpose }, SafetyCaseView>(
    (id) => `/admin/reports/${id}/open`,
    (v) => ({ purpose: v.purpose }),
    [REPORTS],
  );

  function doOpen() {
    openCase.mutate(
      { id: item.id, purpose },
      {
        onSuccess: (v) => setView(v),
        onError: (e) => toast.error(actionErrorMessage(e)),
      },
    );
  }

  return (
    <>
      <CaseHeader item={view ?? item} layoutId={`safety-report-${item.id}`} />
      {!view ? (
        <motion.div initial={calm ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <SectionLabel>Why are you opening it?</SectionLabel>
          <ChoiceList
            label="Purpose"
            value={purpose}
            onChange={setPurpose}
            options={ACCESS_PURPOSE_KEYS.map((k) => ({ value: k, title: ACCESS_PURPOSES[k], hint: PURPOSE_HINT[k] }))}
          />
          <p className="mt-4 flex items-start gap-2 text-[12.5px] leading-snug text-fg-soft">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" />
            Opening shows what the reporter shared. It’s recorded in the audit log with your purpose, and a new case moves to
            “In review”.
          </p>
          {openCase.error && (
            <div className="mt-3">
              <ErrorNote error={new Error(actionErrorMessage(openCase.error))} />
            </div>
          )}
          <Button variant="primary" className="mt-5 w-full" busy={openCase.isPending} onClick={doOpen}>
            Open case
          </Button>
        </motion.div>
      ) : (
        <CaseDetails view={view} onChange={setView} onDecided={onDecided} close={close} />
      )}
    </>
  );
}

function CaseDetails({
  view,
  onChange,
  onDecided,
  close,
}: {
  view: SafetyCaseView;
  onChange: (v: SafetyCaseView) => void;
  onDecided: (id: string) => void;
  close: () => void;
}) {
  const calm = useCalm();
  const { has } = useStaff();
  const rise = (i: number) =>
    calm ? {} : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.05 * i, duration: 0.4 } };

  return (
    <div>
      <motion.div {...rise(0)}>
        <SectionLabel>What the reporter said</SectionLabel>
        {view.details ? (
          <div className="glass rounded-card p-3.5 text-[13.5px] leading-relaxed whitespace-pre-wrap">{view.details}</div>
        ) : (
          <p className="text-[13px] text-fg-soft">They chose a category without adding words.</p>
        )}
      </motion.div>

      {view.evidence.length > 0 && (
        <motion.div {...rise(1)}>
          <SectionLabel right={<span className="text-[11.5px] text-fg-faint">{view.evidence.length}</span>}>
            <span className="inline-flex items-center gap-1.5">
              <MessageSquareText className="size-3.5" /> Shared messages
            </span>
          </SectionLabel>
          <div className="glass flex max-h-80 flex-col gap-2 overflow-y-auto rounded-card p-3">
            {view.evidence.map((m, i) => (
              <div key={i} className={cn('flex flex-col', m.from === 'REPORTER' ? 'items-end' : 'items-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-[16px] px-3 py-2 text-[13px] leading-snug whitespace-pre-wrap',
                    m.from === 'REPORTER' ? 'bg-accent-soft' : 'bg-[rgb(127_127_127/0.16)]',
                  )}
                >
                  {m.text}
                </div>
                <span className="mt-0.5 px-1 text-[10.5px] text-fg-faint">
                  {m.from === 'REPORTER' ? 'Reporter' : 'Reported person'} · {dayTime(m.sentAt)}
                </span>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {view.evidenceMedia.length > 0 && (
        <motion.div {...rise(2)}>
          <SectionLabel right={<span className="text-[11.5px] text-fg-faint">Each look is recorded</span>}>Shared media</SectionLabel>
          <EvidenceMediaGrid reportId={view.id} items={view.evidenceMedia} />
        </motion.div>
      )}

      <motion.div {...rise(3)}>
        <SubjectPanel view={view} />
      </motion.div>

      {has('SUPER_ADMIN') && (
        <motion.div {...rise(4)}>
          <LegalHold view={view} onChange={onChange} />
        </motion.div>
      )}

      <motion.div {...rise(5)}>
        {view.resolution ? (
          <>
            <SectionLabel>Decision</SectionLabel>
            <div className="glass rounded-card p-3.5">
              <div className="flex items-center gap-2 text-[14px] font-semibold">
                <FileText className="size-4 text-fg-soft" /> {SAFETY_ACTIONS[view.resolution.action] ?? view.resolution.action}
              </div>
              <div className="mt-1 text-[12.5px] text-fg-soft">
                {SAFETY_REASON_CODES[view.resolution.reasonCode as SafetyReasonCode] ?? view.resolution.reasonCode} ·{' '}
                {dayTime(view.resolution.resolvedAt)}
              </div>
            </div>
          </>
        ) : (
          <DecisionForm view={view} onDecided={onDecided} close={close} />
        )}
      </motion.div>
    </div>
  );
}

function SubjectPanel({ view }: { view: SafetyCaseView }) {
  const s = view.subject;
  const suspended = s.accountStatus === 'SUSPENDED';
  return (
    <>
      <SectionLabel>About the reported person</SectionLabel>
      <div className="glass rounded-card p-3.5">
        <div className="flex flex-wrap gap-2">
          <Chip tone={suspended ? 'bad' : 'ok'} dot>
            {suspended ? 'Suspended' : s.accountStatus === 'ACTIVE' ? 'Active' : s.accountStatus.toLowerCase().replace(/_/g, ' ')}
          </Chip>
          {s.restrictedFromMatching && <Chip tone="warn">Out of matching</Chip>}
          {s.identityVerified ? (
            <Chip tone="ok">
              <BadgeCheck className="size-3" /> ID verified
            </Chip>
          ) : (
            <Chip>ID not verified</Chip>
          )}
          <Chip>Member since {day(s.memberSince)}</Chip>
        </div>
        {s.previousActions.length > 0 && (
          <ol className="mt-3 flex flex-col gap-2 border-l border-edge pl-3">
            {s.previousActions.map((a, i) => (
              <li key={i} className="relative text-[12.5px]">
                <span className="absolute -left-[17px] top-1.5 size-2 rounded-full bg-fg-faint" />
                <span className="font-semibold">{a.action === 'REINSTATED' ? 'Reinstated' : SAFETY_ACTIONS[a.action] ?? a.action}</span>
                <span className="text-fg-soft">
                  {' '}
                  · {SAFETY_REASON_CODES[a.reasonCode as SafetyReasonCode] ?? a.reasonCode} · {day(a.createdAt)}
                </span>
              </li>
            ))}
          </ol>
        )}
        {(suspended || s.restrictedFromMatching) && <Reinstate subjectRef={view.subjectRef} suspended={suspended} />}
      </div>
    </>
  );
}

function Reinstate({ subjectRef, suspended }: { subjectRef: string; suspended: boolean }) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<SafetyReasonCode>('APPEAL_UPHELD');
  const reinstate = useSafetyPost<{ id: string; reasonCode: SafetyReasonCode }>(
    () => '/admin/safety/reinstate',
    (v) => ({ subjectRef: v.id, reasonCode: v.reasonCode }),
    [REPORTS, APPEALS],
  );
  const [done, setDone] = useState(false);
  if (done) return <p className="mt-3 text-[12.5px] font-semibold text-ok">Reinstated. Reopen the case to see it updated.</p>;
  return (
    <>
      <Button size="sm" className="mt-3" icon={<RotateCcw className="size-3.5" />} onClick={() => setAsking(true)}>
        Reinstate
      </Button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Reinstate this person?"
        effect={
          suspended
            ? 'They can sign in again and return to matching. Introductions and conversations that closed stay closed.'
            : 'They return to matching. Introductions that closed stay closed.'
        }
        confirmLabel="Reinstate"
        busy={reinstate.isPending}
        onConfirm={() =>
          reinstate.mutate(
            { id: subjectRef, reasonCode: reason },
            {
              onSuccess: () => {
                toast.success('Reinstated');
                setAsking(false);
                setDone(true);
              },
              onError: (e) => toast.error(actionErrorMessage(e)),
            },
          )
        }
      >
        <div className="flex flex-col gap-2">
          <span className="text-[12.5px] font-semibold text-fg-soft">Reason</span>
          <ChoiceChips
            label="Reason"
            value={reason}
            onChange={setReason}
            options={REINSTATE_REASONS.map((r) => ({ value: r, label: SAFETY_REASON_CODES[r] }))}
          />
          <p className="mt-1 text-[12px] text-fg-faint">Recorded in the audit log.</p>
        </div>
      </Confirm>
    </>
  );
}

function LegalHold({ view, onChange }: { view: SafetyCaseView; onChange: (v: SafetyCaseView) => void }) {
  const hold = useSafetyPost<{ id: string; hold: boolean }>((id) => `/admin/reports/${id}/legal-hold`, (v) => ({ hold: v.hold }), [REPORTS]);
  return (
    <>
      <SectionLabel>Legal hold</SectionLabel>
      <div className="glass flex items-center justify-between gap-4 rounded-card p-3.5">
        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold">{view.legalHold ? 'Kept past its retention date' : 'Clears at its retention date'}</div>
          <div className="text-[12px] text-fg-soft">Only for a documented legal reason. Needs a recent sign-in.</div>
        </div>
        <Switch
          label="Legal hold"
          checked={view.legalHold}
          disabled={hold.isPending}
          onChange={(v) =>
            hold.mutate(
              { id: view.id, hold: v },
              {
                onSuccess: () => {
                  onChange({ ...view, legalHold: v });
                  toast.success(v ? 'Legal hold on' : 'Legal hold released');
                },
                onError: (e) => toast.error(actionErrorMessage(e)),
              },
            )
          }
        />
      </div>
    </>
  );
}

function DecisionForm({ view, onDecided, close }: { view: SafetyCaseView; onDecided: (id: string) => void; close: () => void }) {
  const [action, setAction] = useState<SafetyAction | null>(null);
  const [reason, setReason] = useState<SafetyReasonCode | null>(null);
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const resolve = useSafetyPost<{ id: string; action: SafetyAction; reasonCode: SafetyReasonCode; note?: string }, SafetyCaseView>(
    (id) => `/admin/reports/${id}/resolve`,
    (v) => ({ action: v.action, reasonCode: v.reasonCode, ...(v.note ? { note: v.note } : {}) }),
    [REPORTS],
  );

  function pick(a: SafetyAction) {
    setAction(a);
    const allowed = reasonsForDecision(a);
    setReason((r) => (r && allowed.includes(r) ? r : suggestedReason(a, view.category)));
  }

  function submit() {
    if (!action || !reason) return;
    resolve.mutate(
      { id: view.id, action, reasonCode: reason, note: note.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(ACTION_DONE[action]);
          setConfirming(false);
          onDecided(view.id);
          close();
        },
        onError: (e) => {
          setConfirming(false);
          toast.error(actionErrorMessage(e));
        },
      },
    );
  }

  const ready = action !== null && reason !== null;
  const remaining = NOTE_MAX - note.length;

  return (
    <>
      <SectionLabel>Decide</SectionLabel>
      <ChoiceList
        label="Outcome"
        value={action}
        onChange={pick}
        options={(Object.keys(SAFETY_ACTIONS) as SafetyAction[]).map((a) => ({
          value: a,
          title: SAFETY_ACTIONS[a],
          hint: ACTION_HINT[a],
          tone: a === 'SUSPENDED' ? 'bad' : a === 'MATCHING_RESTRICTED' ? 'warn' : undefined,
        }))}
      />
      {action && (
        <div className="mt-4 flex flex-col gap-2">
          <span className="text-[12.5px] font-semibold text-fg-soft">Reason</span>
          <ChoiceChips
            label="Reason"
            value={reason}
            onChange={setReason}
            options={reasonsForDecision(action).map((r) => ({ value: r, label: SAFETY_REASON_CODES[r] }))}
          />
        </div>
      )}
      <label className="mt-4 flex flex-col gap-1.5">
        <span className="text-[12.5px] font-semibold text-fg-soft">Internal note (optional)</span>
        <textarea
          value={note}
          maxLength={NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="Kept encrypted for the safety team. Never shown to either person."
          className="glass w-full resize-y rounded-ctl px-4 py-3 text-[13.5px] text-fg placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <span className={cn('self-end text-[11.5px]', remaining < 50 ? 'text-warn' : 'text-fg-faint')}>{remaining} left</span>
      </label>
      <Button
        variant={action && isRestrictive(action) ? 'danger' : 'primary'}
        className="mt-3 w-full"
        disabled={!ready}
        busy={resolve.isPending && !confirming}
        onClick={() => (action && isRestrictive(action) ? setConfirming(true) : submit())}
      >
        {action ? ACTION_LABEL[action] : 'Choose an outcome'}
      </Button>
      <Confirm
        open={confirming}
        onOpenChange={setConfirming}
        danger
        title={action === 'SUSPENDED' ? 'Suspend this account?' : 'Remove from matching?'}
        effect={action ? ACTION_HINT[action] : ''}
        confirmLabel={action === 'SUSPENDED' ? 'Suspend now' : 'Remove now'}
        busy={resolve.isPending}
        onConfirm={submit}
      >
        <p className="text-[13px] text-fg-soft">
          Reason: <span className="font-semibold text-fg">{reason ? SAFETY_REASON_CODES[reason] : '—'}</span>. Recorded in the audit
          log; nobody learns who reported them.
        </p>
      </Confirm>
    </>
  );
}

const ACTION_LABEL: Record<SafetyAction, string> = {
  NO_ACTION: 'Close with no action',
  MATCHING_RESTRICTED: 'Remove from matching…',
  SUSPENDED: 'Suspend…',
};
