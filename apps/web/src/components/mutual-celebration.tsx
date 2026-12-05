'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AdireAvatar } from './art';
import { ChatIcon } from './icons';
import { linkButton } from './ui';

const COLORS = ['#5b4bdb', '#9f93ff', '#dbe8ff', '#dff5ea', '#ffffff'];

/**
 * Two clouds of light drift in from each side, swirl together, then softly burst. Drawn on a
 * plain 2D canvas (no 3D library), once, and skipped for people who prefer reduced motion.
 */
function ConvergeBurst() {
  const host = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = host.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const N = 260;
    const dots = Array.from({ length: N }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const a = Math.random() * Math.PI * 2;
      const r = 0.35 + Math.random() * 1.1;
      return {
        sx: side * (0.9 + Math.random() * 0.5),
        sy: (Math.random() - 0.5) * 1.6,
        bx: Math.cos(a) * r,
        by: Math.sin(a) * r,
        phase: Math.random(),
        color: COLORS[i % COLORS.length]!,
        size: 2 + Math.random() * 4.5,
      };
    });

    const ratio = Math.min(window.devicePixelRatio, 1.5);
    let w = 1;
    let h = 1;
    const resize = () => {
      w = canvas.clientWidth || 1;
      h = canvas.clientHeight || 1;
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    const t0 = performance.now();
    const GATHER = 1600;
    const BURST = 1800;
    let frame = 0;
    const tick = (now: number) => {
      const ms = now - t0;
      const scale = Math.min(w, h) / 2;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      let alpha = 0.85;
      for (let i = 0; i < N; i++) {
        const d = dots[i]!;
        let x: number;
        let y: number;
        if (ms < GATHER) {
          const t = ease(Math.min(1, Math.max(0, ms / GATHER - d.phase * 0.25) / 0.75));
          const swirl = (1 - t) * 0.5;
          const ang = t * Math.PI * 1.5 * (i % 2 ? 1 : -1);
          x = d.sx * (1 - t) + Math.sin(ang) * swirl * 0.3;
          y = d.sy * (1 - t) + Math.cos(ang) * swirl * 0.3;
        } else {
          const t = Math.min(1, (ms - GATHER) / BURST);
          const out = 1 - (1 - t) ** 3;
          x = d.bx * out;
          y = d.by * out - t * t * 0.25;
          alpha = 0.85 * (1 - t);
        }
        const px = w / 2 + x * scale * (w > h ? w / h : 1) * 0.9;
        const py = h / 2 - y * scale * 0.9;
        const g = ctx.createRadialGradient(px, py, 0, px, py, d.size);
        g.addColorStop(0, d.color);
        g.addColorStop(1, 'transparent');
        ctx.globalAlpha = alpha;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, d.size, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = ms < GATHER + BURST ? requestAnimationFrame(tick) : 0;
      if (!frame) ctx.clearRect(0, 0, w, h);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={host}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}

/**
 * Shown once both people have said yes. Deliberately quiet copy: no names on screen beyond
 * what the introduction already disclosed, so it is safe if someone glances at the phone.
 */
export function MutualCelebration({
  introductionId,
  conversationId,
  name,
  selfSeed,
  onClose,
}: {
  introductionId: string;
  conversationId: string | null;
  name?: string | null;
  selfSeed: string;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const primaryRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    (primaryRef.current ?? closeRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // Portal to <body>: page wrappers create stacking contexts that would trap the overlay
  // under the tab bar.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mutual-title"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden bg-midnight/95 px-6 text-center text-snow backdrop-blur-md animate-page-in"
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgb(91_75_219/0.35),transparent_60%)]" />
      <ConvergeBurst />
      <div className="relative flex items-center justify-center">
        <span className="animate-[meet-left_0.9s_var(--ease-spring)_0.25s_both] rounded-full ring-4 ring-midnight">
          <AdireAvatar seed={selfSeed} size={104} />
        </span>
        <span className="-ml-6 animate-[meet-right_0.9s_var(--ease-spring)_0.25s_both] rounded-full ring-4 ring-midnight">
          <AdireAvatar seed={introductionId} initial={name?.[0]} size={104} />
        </span>
      </div>
      <p className="relative mt-8 text-footnote font-semibold uppercase tracking-[0.2em] text-marigold animate-[rise_0.6s_var(--ease-out-soft)_0.9s_both]">
        It&apos;s mutual
      </p>
      <h2
        id="mutual-title"
        className="relative mt-2 font-display text-5xl leading-[1.02] animate-[rise_0.6s_var(--ease-out-soft)_1s_both]"
      >
        You both said <em className="text-marigold">yes.</em>
      </h2>
      <p className="relative mt-4 max-w-xs text-subheadline leading-relaxed text-snow/75 animate-[rise_0.6s_var(--ease-out-soft)_1.1s_both]">
        Only what you each chose to share has been revealed. Take your time — there&apos;s no rush.
      </p>
      <div className="relative mt-8 flex w-full max-w-xs flex-col gap-3 animate-[rise_0.6s_var(--ease-out-soft)_1.2s_both]">
        {conversationId && (
          <Link
            ref={primaryRef}
            href={`/messages/${conversationId}`}
            className={`${linkButton('light')} min-h-14 text-body`}
          >
            <ChatIcon size={20} /> Say hello
          </Link>
        )}
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-full text-subheadline font-semibold text-snow/80 hover:text-snow"
        >
          Maybe later
        </button>
      </div>
    </div>,
    document.body,
  );
}

const SEEN_KEY = 'alarina:celebrated';

/** Per-device memory so the celebration plays once per introduction. Never required to work. */
export function celebrationSeen(id: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]).includes(id);
  } catch {
    return true;
  }
}

export function markCelebrationSeen(id: string): void {
  try {
    const list = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[];
    localStorage.setItem(SEEN_KEY, JSON.stringify([...list.slice(-50), id]));
  } catch {
    // Private mode or blocked storage: it may simply play again.
  }
}
