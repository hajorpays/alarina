'use client';

import { useState } from 'react';
import {
  MAX_REPORT_DETAILS,
  REPORT_CATEGORIES,
  type ReportCategory,
  type ReportReceipt,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui';
import { Checkbox, ChoiceGroup, FormError } from '@/components/form';

/**
 * Report the other person in an introduction. They are never told; a safety reviewer decides.
 * Recent messages in the conversation are shared with the report so the reviewer can see them.
 */
export function ReportForm({
  introductionId,
  hasConversation,
  onDone,
  onCancel,
}: {
  introductionId: string;
  hasConversation: boolean;
  onDone: (blocked: boolean) => void;
  onCancel: () => void;
}) {
  const [category, setCategory] = useState<ReportCategory>();
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState<ReportReceipt>();

  async function submit() {
    if (!category) {
      setError('Please choose what happened.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      setSent(
        await api<ReportReceipt>('/reports', {
          method: 'POST',
          body: { introductionId, category, details: details.trim() || undefined, block },
        }),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-3">
        <p className="font-medium text-ink">Thank you. Our safety team will look at this.</p>
        <p className="text-subheadline text-ink-soft">They aren&apos;t told you reported them.</p>
        <p className="text-subheadline text-ink-soft">
          If you are in immediate danger, call the police on 112.
        </p>
        <Button className="self-start" onClick={() => onDone(block)}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ChoiceGroup
        name="report-category"
        legend="What happened?"
        options={REPORT_CATEGORIES}
        value={category}
        onChange={setCategory}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="report-details" className="text-subheadline font-medium text-ink">
          Anything else we should know?{' '}
          <span className="font-normal text-ink-soft">(optional)</span>
        </label>
        <textarea
          id="report-details"
          rows={4}
          maxLength={MAX_REPORT_DETAILS}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink focus:border-clay focus:outline-none"
        />
      </div>
      {hasConversation && (
        <p className="text-subheadline text-ink-soft">
          Your recent messages with them will be shared with the safety team as part of this report,
          and kept for 12 months. Nobody else sees them.
        </p>
      )}
      <Checkbox id="report-block" checked={block} onChange={setBlock}>
        Also block them — this closes the introduction and you won&apos;t be suggested to each other
        again.
      </Checkbox>
      <FormError message={error} />
      <div className="flex flex-wrap gap-3">
        <Button busy={busy} onClick={() => void submit()}>
          Send report
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
