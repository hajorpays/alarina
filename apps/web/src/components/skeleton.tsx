import type { ReactNode } from 'react';

/**
 * Skeleton loaders: soft placeholder shapes in the layout of what is coming, so pages don't jump
 * when data arrives. The shimmer is CSS only (`.skeleton` in globals.css) and stops for people
 * who prefer reduced motion. Screen readers hear a single "Loading" from the wrapper.
 */
export function Bone({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton block ${className}`} />;
}

function Busy({
  children,
  label,
  className = '',
}: {
  children: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Page title block: eyebrow, big title, one line of text. */
function TitleBones() {
  return (
    <div className="flex flex-col gap-3">
      <Bone className="h-3.5 w-28 rounded-full" />
      <Bone className="h-11 w-3/4 rounded-2xl" />
      <Bone className="h-4 w-1/2 rounded-full" />
    </div>
  );
}

/** A form: title, labelled fields and a button. Single-task flows and settings pages. */
export function FormSkeleton({
  fields = 4,
  label = 'Loading…',
}: {
  fields?: number;
  label?: string;
}) {
  return (
    <Busy label={label} className="flex flex-col gap-6 py-2">
      <TitleBones />
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Bone className="h-3.5 w-32 rounded-full" />
          <Bone className="h-12 w-full rounded-2xl" />
        </div>
      ))}
      <Bone className="mt-2 h-12 w-full rounded-full" />
    </Busy>
  );
}

/** A list of rows with an avatar, two lines and a trailing pill. */
export function ListSkeleton({
  rows = 4,
  title = true,
  label = 'Loading…',
}: {
  rows?: number;
  title?: boolean;
  label?: string;
}) {
  return (
    <Busy label={label} className="flex flex-col gap-6 py-2">
      {title && <TitleBones />}
      <div className="overflow-hidden rounded-[24px] bg-white shadow-card">
        {Array.from({ length: rows }, (_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 border-b border-ink/[0.05] px-4 py-4 last:border-0"
          >
            <Bone className="size-11 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Bone className="h-4 w-2/5 rounded-full" />
              <Bone className="h-3 w-3/5 rounded-full" />
            </div>
            <Bone className="h-6 w-16 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </Busy>
  );
}

/** Tall photo cards in a grid, as on the introductions page. */
export function CardsSkeleton({
  cards = 3,
  label = 'Loading…',
}: {
  cards?: number;
  label?: string;
}) {
  return (
    <Busy label={label} className="flex flex-col gap-6 py-2">
      <TitleBones />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-[28px] bg-white p-3 shadow-card">
            <Bone className="aspect-[4/5] w-full rounded-[22px]" />
            <Bone className="h-4 w-1/2 rounded-full" />
            <Bone className="h-3 w-3/4 rounded-full" />
          </div>
        ))}
      </div>
    </Busy>
  );
}

/** One item in detail: a hero block, then paragraphs and actions. */
export function DetailSkeleton({ label = 'Loading…' }: { label?: string }) {
  return (
    <Busy label={label} className="flex flex-col gap-6 py-2">
      <Bone className="h-72 w-full rounded-[32px]" />
      <TitleBones />
      <div className="flex flex-col gap-2.5">
        <Bone className="h-3.5 w-full rounded-full" />
        <Bone className="h-3.5 w-11/12 rounded-full" />
        <Bone className="h-3.5 w-4/5 rounded-full" />
      </div>
      <div className="flex gap-3">
        <Bone className="h-12 flex-1 rounded-full" />
        <Bone className="h-12 flex-1 rounded-full" />
      </div>
    </Busy>
  );
}

/** A conversation: alternating bubbles and the composer. */
export function ThreadSkeleton({ label = 'Loading conversation…' }: { label?: string }) {
  const bubbles = [
    'w-2/3 self-start',
    'w-1/2 self-end',
    'w-3/5 self-start',
    'w-2/5 self-end',
    'w-1/2 self-start',
  ];
  return (
    <Busy label={label} className="flex flex-col gap-5 py-2">
      <div className="flex items-center gap-3">
        <Bone className="size-11 rounded-full" />
        <Bone className="h-5 w-40 rounded-full" />
      </div>
      <div className="flex flex-col gap-3">
        {bubbles.map((w, i) => (
          <Bone key={i} className={`h-11 rounded-[22px] ${w}`} />
        ))}
      </div>
      <Bone className="mt-4 h-12 w-full rounded-full" />
    </Busy>
  );
}

/** Staff tables and queues. */
export function TableSkeleton({ rows = 6, label = 'Loading…' }: { rows?: number; label?: string }) {
  return (
    <Busy label={label} className="flex flex-col gap-3 py-2">
      <div className="grid grid-cols-4 gap-4 px-1">
        {Array.from({ length: 4 }, (_, i) => (
          <Bone key={i} className="h-3 w-2/3 rounded-full" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid grid-cols-4 gap-4 rounded-2xl bg-white px-4 py-4 shadow-card">
          {Array.from({ length: 4 }, (_, j) => (
            <Bone key={j} className={`h-3.5 rounded-full ${j === 0 ? 'w-4/5' : 'w-1/2'}`} />
          ))}
        </div>
      ))}
    </Busy>
  );
}

/** A few lines inside an existing card. */
export function LinesSkeleton({
  lines = 3,
  label = 'Loading…',
}: {
  lines?: number;
  label?: string;
}) {
  const widths = ['w-full', 'w-5/6', 'w-2/3', 'w-3/4'];
  return (
    <Busy label={label} className="mt-4 flex flex-col gap-2.5">
      {Array.from({ length: lines }, (_, i) => (
        <Bone key={i} className={`h-3.5 rounded-full ${widths[i % widths.length]}`} />
      ))}
    </Busy>
  );
}

/** Full signed-in page frame for route-level loading.tsx files (shown before the page's code arrives). */
export function PageSkeleton({ children }: { children: ReactNode }) {
  return (
    <main className="pb-tabbar mx-auto w-full max-w-2xl px-4 pt-6 lg:max-w-4xl lg:px-10 lg:pt-10">
      {children}
    </main>
  );
}
