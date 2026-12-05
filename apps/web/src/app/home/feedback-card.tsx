'use client';

import { useState } from 'react';
import {
  FEEDBACK_RATING_LABELS,
  FEEDBACK_RATINGS,
  FEEDBACK_TOPICS,
  type FeedbackTopic,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button, Card } from '@/components/ui';
import { FormError, SelectField } from '@/components/form';

/**
 * Pilot feedback (ADR 0020): a topic and a rating, nothing typed, so it can't hold anyone's
 * private details. Only totals are ever reported.
 */
export function FeedbackCard({ onSent }: { onSent?: () => void } = {}) {
  const [topic, setTopic] = useState<FeedbackTopic>('OVERALL');
  const [rating, setRating] = useState<number>();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!rating) return;
    setBusy(true);
    setError(undefined);
    try {
      await api('/feedback', { method: 'POST', body: { topic, rating } });
      setSent(true);
      onSent?.();
      setRating(undefined);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold text-ink">How is it going?</h2>
      <p className="mt-1 text-subheadline text-ink-soft">
        We only see totals, never who said what.
      </p>
      {sent ? (
        <p role="status" className="mt-4 text-ink">
          Thank you.{' '}
          <button
            type="button"
            className="text-clay underline underline-offset-4"
            onClick={() => setSent(false)}
          >
            Rate something else
          </button>
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          <SelectField
            id="feedback-topic"
            label="About"
            value={topic}
            onChange={(v) => setTopic(v as FeedbackTopic)}
          >
            {Object.entries(FEEDBACK_TOPICS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <fieldset>
            <legend className="text-subheadline font-medium text-ink">Your rating</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {FEEDBACK_RATINGS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={rating === r}
                  onClick={() => setRating(r)}
                  className={`min-h-11 rounded-full border px-4 text-subheadline ${
                    rating === r
                      ? 'border-ink bg-ink text-ivory'
                      : 'border-line bg-white text-ink hover:border-ink-soft'
                  }`}
                >
                  {FEEDBACK_RATING_LABELS[String(r)]}
                </button>
              ))}
            </div>
          </fieldset>
          <FormError message={error} />
          <Button busy={busy} disabled={!rating} onClick={() => void send()}>
            Send rating
          </Button>
        </div>
      )}
    </Card>
  );
}

const HIDE_KEY = 'alarina.feedback.answeredAt';
const HIDE_FOR_MS = 30 * 86_400_000;

/** Per-browser convenience only: a fresh browser simply asks again. */
function recentlyAnswered(): boolean {
  try {
    const at = Number(window.localStorage.getItem(HIDE_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < HIDE_FOR_MS;
  } catch {
    return false;
  }
}

/**
 * Feedback is occasional, so home shows one quiet line that opens the form, and hides it for a
 * month once answered. Only mounted after the page has loaded data, so reading storage in the
 * initial state cannot cause a hydration mismatch.
 */
export function FeedbackPrompt() {
  const [hidden] = useState(recentlyAnswered);
  const [open, setOpen] = useState(false);
  if (hidden) return null;
  if (open) {
    return (
      <FeedbackCard
        onSent={() => {
          try {
            window.localStorage.setItem(HIDE_KEY, String(Date.now()));
          } catch {
            /* storage unavailable: it will simply ask again next time */
          }
        }}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="flex w-full items-center justify-between gap-3 rounded-[24px] bg-white px-5 py-4 text-left shadow-card ring-1 ring-ink/[0.04] transition-shadow hover:shadow-float"
    >
      <span>
        <span className="block font-semibold text-ink">How is Alárinà going?</span>
        <span className="block text-subheadline text-ink-soft">A quick rating, no typing.</span>
      </span>
      <span className="shrink-0 rounded-full bg-sand px-3.5 py-1.5 text-subheadline font-semibold text-ink">
        Rate
      </span>
    </button>
  );
}
