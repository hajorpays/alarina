'use client';

import { useState } from 'react';
import type { ShareDetails } from '@alarina/shared';

/** Shown once after creating/resending a WhatsApp invitation — the link cannot be retrieved later. */
export function SharePanel({
  share,
  nomineeName,
  title,
  hint,
}: {
  share: ShareDetails;
  nomineeName: string | null;
  title?: string;
  hint?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(share.message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-2xl border border-sage/40 bg-sage/5 p-5">
      <p className="font-semibold text-ink">
        {title ?? `Now send it to ${nomineeName ?? 'your friend'} personally`}
      </p>
      <p className="mt-1 text-subheadline text-ink-soft">
        {hint ?? "We don't keep a copy of this link, so share it now."}
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <a
          href={share.whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 text-subheadline font-semibold text-snow shadow-[0_6px_16px_-6px_rgb(20_33_61/0.6)] transition-transform hover:bg-indigo-soft active:scale-[0.97]"
        >
          Open WhatsApp
        </a>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex min-h-12 items-center justify-center rounded-full glass px-6 text-subheadline font-semibold text-ink transition-transform hover:bg-white/80 active:scale-[0.97]"
        >
          {copied ? 'Copied' : 'Copy message'}
        </button>
      </div>
      <p className="mt-3 break-all text-caption text-ink-soft" aria-live="polite">
        {copied ? 'Message and link copied to your clipboard.' : share.link}
      </p>
    </div>
  );
}
