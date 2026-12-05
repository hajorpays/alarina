import Link from 'next/link';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/ui';
import { ChevronLeft } from './icons';

/** Signed-in page frame: translucent top bar with a way back, content, floating tab bar. */
export function PageShell({
  children,
  backHref = '/home',
  backLabel = 'Home',
  wide = false,
}: {
  children: ReactNode;
  backHref?: string;
  backLabel?: string;
  /** Wider content column for staff tables. */
  wide?: boolean;
}) {
  return (
    <>
      <SiteHeader
        right={
          <Link
            href={backHref}
            className="inline-flex min-h-11 items-center gap-0.5 rounded-full pr-1 text-subheadline font-semibold text-ink-soft hover:text-ink"
          >
            <ChevronLeft size={20} />
            {backLabel}
          </Link>
        }
      />
      <main
        className={`pb-tabbar mx-auto w-full px-4 pt-6 sm:pt-8 lg:px-8 lg:pt-10 ${wide ? 'max-w-4xl lg:max-w-6xl' : 'max-w-2xl lg:max-w-3xl'}`}
      >
        {children}
      </main>
    </>
  );
}
