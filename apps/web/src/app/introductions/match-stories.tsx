'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { IntroductionDetail, IntroductionSummary, MeResponse } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { AdireArt } from '@/components/art';
import { CheckIcon, ChevronLeft, ChevronRight, LockIcon, SparkIcon } from '@/components/icons';
import { MutualCelebration, markCelebrationSeen } from '@/components/mutual-celebration';

type Dir = 'next' | 'prev';

/**
 * Full-screen, story-style review of introductions waiting for you. Tap-zone and button
 * navigation only — no swiping, and nothing advances on its own: every yes or no is a
 * deliberate tap. Shows only what each introduction already discloses at this stage.
 */
export function MatchStories({
  items,
  onClose,
}: {
  items: IntroductionSummary[];
  onClose: (changed: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<Dir>('next');
  const [details, setDetails] = useState<Record<string, IntroductionDetail>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<'approve' | 'decline'>();
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [toast, setToast] = useState<string>();
  const [done, setDone] = useState<Record<string, 'yes' | 'no'>>({});
  const [celebrate, setCelebrate] = useState<IntroductionDetail>();
  const [selfSeed, setSelfSeed] = useState('you');
  const changed = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  const current = items[index];
  const detail = current ? details[current.id] : undefined;
  const finished = index >= items.length;

  useEffect(() => {
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    api<MeResponse>('/auth/me')
      .then((m) => setSelfSeed(m.id))
      .catch(() => undefined);
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Load the current story (and pre-load the next one).
  useEffect(() => {
    for (const it of [items[index], items[index + 1]]) {
      if (!it || details[it.id]) continue;
      api<IntroductionDetail>(`/introductions/${encodeURIComponent(it.id)}`)
        .then((d) => setDetails((all) => ({ ...all, [it.id]: d })))
        .catch((e: unknown) =>
          setError(e instanceof ApiError ? e.message : 'Something went wrong.'),
        );
    }
  }, [index, items, details]);

  const go = useCallback(
    (d: Dir) => {
      setConfirmDecline(false);
      setError(undefined);
      setDir(d);
      setIndex((i) => Math.min(items.length, Math.max(0, i + (d === 'next' ? 1 : -1))));
    },
    [items.length],
  );

  const close = useCallback(() => onClose(changed.current), [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (celebrate) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') go('next');
      if (e.key === 'ArrowLeft') go('prev');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, close, celebrate]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(undefined), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  async function respond(action: 'approve' | 'decline') {
    if (!current) return;
    if (action === 'decline' && !confirmDecline) {
      setConfirmDecline(true);
      return;
    }
    setBusy(action);
    setError(undefined);
    try {
      const d = await api<IntroductionDetail>(`/introductions/${current.id}/${action}`, {
        method: 'POST',
      });
      changed.current = true;
      setDetails((all) => ({ ...all, [current.id]: d }));
      setDone((all) => ({ ...all, [current.id]: action === 'approve' ? 'yes' : 'no' }));
      if (d.stage === 'INTRODUCED') {
        markCelebrationSeen(d.id);
        setCelebrate(d);
      } else {
        setToast(
          action === 'approve'
            ? "Sent. If they say yes too, you'll see it here."
            : 'Closed quietly. They are never told who said no.',
        );
        go('next');
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(undefined);
      setConfirmDecline(false);
    }
  }

  const answered = current ? done[current.id] : undefined;
  const nameItem = detail?.them.find((t) => /name/i.test(t.label));

  // Portal to <body>: page wrappers create stacking contexts that would trap the overlay
  // under the tab bar.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Review your introductions"
      className="fixed inset-0 z-50 flex justify-center bg-midnight text-snow animate-page-in"
    >
      <div className="relative flex h-full w-full max-w-md flex-col overflow-hidden sm:my-6 sm:h-[calc(100%-3rem)] sm:rounded-[36px]">
        {/* Cover art */}
        {!finished && current && (
          <div key={current.id} className="absolute inset-0 overflow-hidden">
            <AdireArt
              seed={current.id}
              rounded={false}
              className="absolute inset-0 size-full animate-[ken-burns_14s_ease-in-out_infinite_alternate]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-midnight/70 via-midnight/10 to-midnight" />
          </div>
        )}

        {/* Progress + close */}
        <div className="safe-top relative z-10 px-4 pt-3">
          <div className="flex gap-1" aria-hidden="true">
            {items.map((it, i) => (
              <span key={it.id} className="h-1 flex-1 overflow-hidden rounded-full bg-snow/25">
                <span
                  className="block h-full rounded-full bg-snow transition-[width] duration-500 ease-[var(--ease-out-soft)]"
                  style={{ width: i < index ? '100%' : i === index ? '50%' : '0%' }}
                />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between">
            <p className="text-subheadline font-semibold text-snow/85">
              {finished ? 'All caught up' : `${index + 1} of ${items.length}`}
            </p>
            <button
              ref={closeRef}
              type="button"
              onClick={close}
              aria-label="Close"
              className="flex size-10 items-center justify-center rounded-full bg-snow/15 text-xl backdrop-blur transition-transform active:scale-90"
            >
              ×
            </button>
          </div>
        </div>

        {finished ? (
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-8 text-center animate-[rise_0.5s_var(--ease-out-soft)_both]">
            <span className="flex size-20 items-center justify-center rounded-full bg-sage text-snow animate-pop">
              <CheckIcon size={40} />
            </span>
            <h2 className="mt-6 font-display text-4xl">You&apos;re all caught up</h2>
            <p className="mt-3 text-subheadline text-snow/75">
              We&apos;ll show new introductions here as soon as there&apos;s someone to consider.
            </p>
            <button
              type="button"
              onClick={close}
              className="mt-8 min-h-12 rounded-full bg-snow px-8 text-subheadline font-semibold text-midnight transition-transform active:scale-[0.97]"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* Tap zones */}
            <button
              type="button"
              aria-label="Previous introduction"
              disabled={index === 0}
              onClick={() => go('prev')}
              className="absolute left-0 top-24 z-[5] h-[45%] w-1/4 disabled:cursor-default"
            />
            <button
              type="button"
              aria-label="Next introduction"
              onClick={() => go('next')}
              className="absolute right-0 top-24 z-[5] h-[45%] w-1/4"
            />

            <div
              key={`${current?.id}-content`}
              className={`relative z-10 mt-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] ${
                dir === 'next'
                  ? 'animate-[story-in-next_0.45s_var(--ease-out-soft)_both]'
                  : 'animate-[story-in-prev_0.45s_var(--ease-out-soft)_both]'
              }`}
            >
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full bg-snow/15 px-3 py-1 text-caption font-semibold backdrop-blur">
                  {current?.source}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-snow/15 px-3 py-1 text-caption font-semibold backdrop-blur">
                  <LockIcon size={12} /> Name after two yeses
                </span>
              </div>
              <h2 className="mt-3 font-display text-[2.75rem] leading-[1.02]">
                {answered === 'yes'
                  ? 'You said yes'
                  : answered === 'no'
                    ? 'Closed quietly'
                    : 'Someone you might like'}
              </h2>
              {current?.respondBy && (
                <p className="mt-1 text-subheadline text-snow/70">
                  Answer by {formatDate(current.respondBy, false)}
                </p>
              )}

              {!detail ? (
                <div className="mt-4 flex flex-col gap-2" aria-busy="true">
                  <span className="h-8 w-3/4 animate-pulse rounded-full bg-snow/15" />
                  <span className="h-8 w-1/2 animate-pulse rounded-full bg-snow/15" />
                </div>
              ) : (
                <>
                  {detail.them.filter((t) => t !== nameItem).length > 0 && (
                    <ul className="mt-4 flex flex-wrap gap-2">
                      {detail.them
                        .filter((t) => t !== nameItem)
                        .map((t, n) => (
                          <li
                            key={`${t.label}-${n}`}
                            className="rounded-2xl bg-snow/12 px-3 py-2 text-footnote ring-1 ring-snow/15 backdrop-blur animate-[rise_0.5s_var(--ease-out-soft)_both]"
                            style={{ animationDelay: `${120 + n * 60}ms` }}
                          >
                            <span className="block text-caption2 uppercase tracking-wider text-snow/60">
                              {t.label}
                            </span>
                            <span className="font-semibold">{t.value}</span>
                          </li>
                        ))}
                    </ul>
                  )}
                  {(detail.reasons.length > 0 || detail.friendNote) && (
                    <div className="mt-3 rounded-[22px] bg-snow/10 p-4 ring-1 ring-snow/15 backdrop-blur">
                      <p className="flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wider text-blush/80">
                        <SparkIcon size={14} /> Why you two
                      </p>
                      {detail.reasons.slice(0, 3).map((r) => (
                        <p key={r} className="mt-1.5 text-subheadline leading-snug">
                          {r}
                        </p>
                      ))}
                      {detail.friendNote && (
                        <p className="mt-2 font-display text-xl leading-snug">
                          &ldquo;{detail.friendNote}&rdquo;
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}

              {error && (
                <p
                  role="alert"
                  className="mt-3 rounded-2xl bg-danger/25 px-4 py-2 text-subheadline"
                >
                  {error}
                </p>
              )}

              {answered ? (
                <div className="mt-5 flex gap-3">
                  <button
                    type="button"
                    onClick={() => go('next')}
                    className="min-h-14 flex-1 rounded-full bg-snow text-subheadline font-semibold text-midnight transition-transform active:scale-[0.97]"
                  >
                    Next
                  </button>
                </div>
              ) : (
                <div className="mt-5 grid grid-cols-[1fr_1.35fr] gap-3">
                  <button
                    type="button"
                    disabled={!detail || Boolean(busy)}
                    onClick={() => void respond('decline')}
                    className={`min-h-14 rounded-full text-subheadline font-semibold ring-1 backdrop-blur transition-[transform,background-color] duration-200 active:scale-[0.96] disabled:opacity-50 ${
                      confirmDecline
                        ? 'bg-snow text-midnight ring-snow'
                        : 'bg-snow/12 text-snow ring-snow/25'
                    }`}
                  >
                    {busy === 'decline'
                      ? 'Closing…'
                      : confirmDecline
                        ? 'Tap to confirm'
                        : 'Not for me'}
                  </button>
                  <button
                    type="button"
                    disabled={!detail || Boolean(busy)}
                    onClick={() => void respond('approve')}
                    className="min-h-14 rounded-full bg-coral text-subheadline font-semibold text-snow shadow-[0_10px_30px_-8px_rgb(91_75_219/0.8)] transition-transform duration-200 ease-[var(--ease-spring)] active:scale-[0.94] disabled:opacity-50"
                  >
                    {busy === 'approve' ? 'Sending…' : 'Yes, introduce us'}
                  </button>
                </div>
              )}
              <div className="mt-3 flex items-center justify-between text-subheadline">
                <button
                  type="button"
                  onClick={() => go('prev')}
                  disabled={index === 0}
                  className="inline-flex items-center gap-0.5 font-semibold text-snow/70 disabled:opacity-0"
                >
                  <ChevronLeft size={16} /> Back
                </button>
                {current && (
                  <Link
                    href={`/introductions/${current.id}`}
                    className="font-semibold text-snow/80 underline-offset-4 hover:underline"
                  >
                    Full details &amp; options
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => go('next')}
                  className="inline-flex items-center gap-0.5 font-semibold text-snow/70"
                >
                  Skip <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}

        {toast && (
          <p
            role="status"
            className="absolute inset-x-6 top-24 z-20 rounded-2xl bg-snow px-4 py-3 text-center text-subheadline font-semibold text-midnight shadow-float animate-[rise_0.4s_var(--ease-spring)_both]"
          >
            {toast}
          </p>
        )}
      </div>

      {celebrate && (
        <MutualCelebration
          introductionId={celebrate.id}
          conversationId={celebrate.conversationId}
          name={nameItem?.value}
          selfSeed={selfSeed}
          onClose={() => {
            setCelebrate(undefined);
            go('next');
          }}
        />
      )}
    </div>,
    document.body,
  );
}
