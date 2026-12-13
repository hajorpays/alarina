'use client';

import type { SafetyEvidenceMedia } from '@alarina/shared';
import { Eye, EyeOff, Image as ImageIcon, Mic, Video } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/controls';
import { useCalm } from '@/lib/appearance';
import { dayTime } from '@/lib/format';
import { fetchEvidence } from './api';
import { actionErrorMessage } from './logic';

const KIND_ICON = { PHOTO: ImageIcon, VIDEO: Video, VOICE: Mic } as const;
const KIND_LABEL = { PHOTO: 'Photo', VIDEO: 'Video', VOICE: 'Voice note' } as const;
const FROM_LABEL = { REPORTER: 'From the reporter', REPORTED: 'From the reported person' } as const;

/**
 * Reported photos, videos and voice notes (ADR 0052). Each stays blurred until the reviewer
 * chooses "Show"; only then is it fetched (each look is audited by the API). Blob URLs are never
 * cached and are revoked when the case closes.
 */
export function EvidenceMediaGrid({ reportId, items }: { reportId: string; items: SafetyEvidenceMedia[] }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {items.map((m) => (
        <EvidenceItem key={m.id} reportId={reportId} item={m} />
      ))}
    </div>
  );
}

function EvidenceItem({ reportId, item }: { reportId: string; item: SafetyEvidenceMedia }) {
  const calm = useCalm();
  const [url, setUrl] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  // Revoke on close (unmount) so nothing lingers in memory.
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    },
    [],
  );

  async function show() {
    setError(null);
    if (url) {
      setShown(true);
      return;
    }
    setLoading(true);
    try {
      const u = await fetchEvidence(reportId, item.id);
      urlRef.current = u;
      setUrl(u);
      setShown(true);
    } catch (e) {
      setError(actionErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  const Icon = KIND_ICON[item.kind];
  const blur = shown ? 'blur(0px)' : 'blur(22px)';

  return (
    <div className="glass overflow-hidden rounded-card">
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-black/30">
        {url && item.kind === 'PHOTO' && (
          <motion.img
            src={url}
            alt="Reported photo"
            draggable={false}
            className="absolute inset-0 size-full object-contain"
            initial={false}
            animate={{ filter: blur, scale: shown ? 1 : 1.08 }}
            transition={calm ? { duration: 0 } : { duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
          />
        )}
        {url && item.kind === 'VIDEO' && shown && (
          <video src={url} controls playsInline className="absolute inset-0 size-full object-contain" />
        )}
        {url && item.kind === 'VOICE' && shown && (
          <div className="absolute inset-x-3 bottom-3">
            <audio src={url} controls className="w-full" />
          </div>
        )}
        {!shown && (
          <div className="relative z-10 flex flex-col items-center gap-2 text-white/85">
            <Icon className="size-6" />
            <Button size="sm" variant="glass" busy={loading} icon={<Eye className="size-3.5" />} onClick={show}>
              Show
            </Button>
          </div>
        )}
        {shown && (
          <button
            onClick={() => setShown(false)}
            className="glass absolute right-2 top-2 z-10 inline-flex h-7 items-center gap-1.5 rounded-pill px-2.5 text-[11.5px] font-semibold text-fg"
          >
            <EyeOff className="size-3.5" /> Hide
          </button>
        )}
      </div>
      <div className="px-3 py-2.5">
        <div className="text-[12.5px] font-semibold">{KIND_LABEL[item.kind]}</div>
        <div className="text-[11.5px] text-fg-soft">
          {FROM_LABEL[item.from]} · {dayTime(item.sentAt)}
        </div>
        {error && <div className="mt-1 text-[11.5px] text-bad">{error}</div>}
      </div>
    </div>
  );
}
