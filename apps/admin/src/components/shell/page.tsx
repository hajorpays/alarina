'use client';

import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { useCalm } from '@/lib/appearance';
import { useStaff } from '@/lib/session';
import { allowed, NAV, type NavItem } from '@/lib/nav';
import { Empty } from '@/components/ui/data';

/**
 * A section page: big title, a line under it, a row of summary chips, actions on the right.
 * Wrap every section in this so headers look and animate the same.
 */
export function Page({
  title,
  sub,
  chips,
  actions,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  chips?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const calm = useCalm();
  return (
    <section className="flex flex-col gap-5">
      <motion.div
        initial={calm ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
        className="flex flex-wrap items-end justify-between gap-3 max-md:-order-2 sm:gap-4"
      >
        <div className="min-w-0">
          <h1 className="font-display text-[34px] font-bold leading-[41px] tracking-[0.011em] md:text-[32px] md:leading-tight md:tracking-[-0.02em]">{title}</h1>
          {sub && <p className="mt-1 text-[15px] leading-[20px] text-fg-soft md:text-[14px] md:leading-normal">{sub}</p>}
          {chips && <div className="mt-3 flex flex-wrap gap-2">{chips}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </motion.div>
      {children}
    </section>
  );
}

/** Renders children only for staff whose roles may use the section at `href`. */
export function RequireSection({ href, children }: { href: string; children: ReactNode }) {
  const { roles } = useStaff();
  const item: NavItem | undefined = NAV.find((n) => n.href === href);
  if (item && !allowed(item, roles)) {
    return <Empty title="This section isn’t part of your role">Ask a super admin if you need access.</Empty>;
  }
  return <>{children}</>;
}
