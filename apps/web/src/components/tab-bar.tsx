'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Logo } from './brand';
import { ChatIcon, GearIcon, LockIcon, ShieldIcon, SparkIcon } from './icons';

type Tab = {
  href: string;
  label: string;
  Icon: (p: { size?: number; className?: string }) => React.JSX.Element;
};

/**
 * The staff tools. Members use the app, so this website has no member navigation; each page
 * still checks the person's own role (ADR 0050), so a link here grants nothing.
 */
const TABS: readonly Tab[] = [
  { href: '/review', label: 'Review', Icon: ShieldIcon },
  { href: '/safety', label: 'Safety', Icon: LockIcon },
  { href: '/support', label: 'Support', Icon: ChatIcon },
  { href: '/operations', label: 'Switches', Icon: GearIcon },
  { href: '/analytics', label: 'Analytics', Icon: SparkIcon },
];

const within = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/**
 * Staff navigation. Phones get a floating tab bar at the bottom; desktops (lg and up) get a fixed
 * left sidebar instead, and globals.css shifts the page over when the sidebar is present.
 * Lives in the root layout so it persists across navigations.
 */
export function TabBar() {
  const path = usePathname();
  const index = TABS.findIndex((t) => within(path, t.href));
  if (index < 0) return null;
  return (
    <>
      <Sidebar index={index} />
      <nav
        aria-label="Staff"
        className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-[calc(1.75rem+env(safe-area-inset-bottom))] lg:hidden"
      >
        <div className="glass-strong relative w-full max-w-md rounded-[28px] p-1.5">
          <span
            aria-hidden="true"
            className="absolute bottom-1.5 left-1.5 top-1.5 rounded-[20px] bg-ink shadow-[0_6px_16px_-6px_rgb(20_33_61/0.7)] transition-transform duration-500 ease-[var(--ease-spring)]"
            style={{
              width: `calc((100% - 0.75rem) / ${TABS.length})`,
              transform: `translateX(${index * 100}%)`,
            }}
          />
          <ul className="relative flex items-stretch justify-between">
            {TABS.map(({ href, label, Icon }, i) => {
              const active = i === index;
              return (
                <li key={href} className="flex-1">
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`group flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-[20px] text-caption2 font-semibold transition-colors duration-300 ${
                      active ? 'text-snow' : 'text-ink-soft hover:text-ink'
                    }`}
                  >
                    <Icon
                      size={22}
                      className={`transition-transform duration-500 ease-[var(--ease-spring)] group-active:scale-90 ${active ? '-translate-y-px scale-110' : ''}`}
                    />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </>
  );
}

function Sidebar({ index }: { index: number }) {
  return (
    <aside
      id="app-sidebar"
      className="fixed inset-y-0 left-0 z-40 hidden w-[17rem] flex-col border-r border-ink/[0.06] bg-white/75 px-4 py-6 backdrop-blur-2xl lg:flex"
    >
      <Link href="/" aria-label="MyAlárinà" className="mb-6 rounded-lg px-3">
        <Logo size={28} />
      </Link>
      <nav aria-label="Staff" className="flex flex-1 flex-col gap-5 overflow-y-auto">
        <ul className="flex flex-col gap-0.5">
          {TABS.map(({ href, label, Icon }, i) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={i === index ? 'page' : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-2xl px-3 text-body font-semibold transition-colors ${
                  i === index
                    ? 'bg-ink text-snow shadow-[0_10px_24px_-12px_rgb(20_33_61/0.7)]'
                    : 'text-ink-soft hover:bg-sand hover:text-ink'
                }`}
              >
                <Icon size={20} />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <SignOutButton />
    </aside>
  );
}

function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        api('/auth/logout', { method: 'POST' })
          .catch(() => undefined)
          .finally(() => router.replace('/'));
      }}
      className="mt-2 flex min-h-10 items-center rounded-2xl px-3 text-subheadline font-semibold text-ink-soft hover:bg-sand hover:text-ink disabled:opacity-50"
    >
      {busy ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
