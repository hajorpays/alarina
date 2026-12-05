'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useMatchmakerMode } from '@/lib/participation';
import { Logo } from './brand';
import {
  ChatIcon,
  CircleIcon,
  HomeIcon,
  LockIcon,
  MatchIcon,
  PlusIcon,
  ShieldIcon,
  SparkIcon,
  UserIcon,
} from './icons';

const ALL_TABS = [
  { href: '/home', label: 'Home', Icon: HomeIcon, match: ['/home'] },
  { href: '/introductions', label: 'Matches', Icon: MatchIcon, match: ['/introductions'] },
  { href: '/messages', label: 'Chats', Icon: ChatIcon, match: ['/messages'] },
  {
    href: '/trusted-circle',
    label: 'Circle',
    Icon: CircleIcon,
    match: ['/trusted-circle', '/nominate', '/introduce', '/refer', '/recommendations'],
  },
  {
    href: '/matchmaking',
    label: 'You',
    Icon: UserIcon,
    match: ['/matchmaking', '/privacy', '/verification', '/onboarding'],
  },
] as const;

/**
 * Matchmaker mode (ADR 0030): someone who isn't taking part in matchmaking themselves (often
 * married friends) sees no Matches or Chats, only what helps their friends.
 */
type Tab = {
  href: string;
  label: string;
  Icon: (typeof ALL_TABS)[number]['Icon'];
  match: readonly string[];
};

const HELPER_HIDDEN = new Set(['/introductions', '/messages']);

/** Extra shortcuts that only the roomier desktop sidebar has space for. */
const HELP = [
  { href: '/nominate', label: 'Nominate a friend', Icon: PlusIcon },
  { href: '/introduce', label: 'Suggest two friends', Icon: SparkIcon },
] as const;
const SETTINGS = [
  { href: '/privacy', label: 'Privacy and data', Icon: LockIcon },
  { href: '/verification', label: 'Identity verification', Icon: ShieldIcon },
] as const;

/** Signed-in areas that show the app navigation. Public, invitation and onboarding flows don't. */
const SHOW_ON = [
  '/home',
  '/introductions',
  '/messages',
  '/trusted-circle',
  '/nominate',
  '/introduce',
  '/refer',
  '/recommend',
  '/recommendations',
  '/matchmaking',
  '/privacy',
  '/verification',
  '/analytics',
  '/safety',
  '/operations',
  '/support',
  '/review',
];

const within = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/**
 * App navigation. Phones get a floating tab bar at the bottom; desktops (lg and up) get a fixed
 * left sidebar instead, and globals.css shifts the page over when the sidebar is present.
 * Lives in the root layout so it persists across navigations.
 */
export function TabBar() {
  const path = usePathname();
  const helper = useMatchmakerMode(path);
  if (!SHOW_ON.some((b) => within(path, b))) return null;
  const TABS: readonly Tab[] = helper
    ? ALL_TABS.filter((t) => !HELPER_HIDDEN.has(t.href)).map((t) =>
        // Nothing to manage on the matchmaking page yet, so "You" opens account settings.
        t.href === '/matchmaking' ? { ...t, href: '/privacy' } : t,
      )
    : ALL_TABS;
  const index = TABS.findIndex((t) => t.match.some((m) => within(path, m)));
  return (
    <>
      <Sidebar path={path} index={index} tabs={TABS} />
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-[calc(1.75rem+env(safe-area-inset-bottom))] lg:hidden"
      >
        <div className="glass-strong relative w-full max-w-md rounded-[28px] p-1.5">
          <span
            aria-hidden="true"
            className="absolute bottom-1.5 left-1.5 top-1.5 rounded-[20px] bg-ink shadow-[0_6px_16px_-6px_rgb(20_33_61/0.7)] transition-[transform,opacity] duration-500 ease-[var(--ease-spring)]"
            style={{
              width: `calc((100% - 0.75rem) / ${TABS.length})`,
              transform: `translateX(${Math.max(index, 0) * 100}%)`,
              opacity: index < 0 ? 0 : 1,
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

function Sidebar({
  path,
  index: tabIndex,
  tabs: TABS,
}: {
  path: string;
  index: number;
  tabs: readonly Tab[];
}) {
  // One highlight at a time: a matching shortcut below wins over its parent tab.
  const shortcutActive = [...HELP, ...SETTINGS].some((s) => within(path, s.href));
  const index = shortcutActive ? -1 : tabIndex;
  return (
    <aside
      id="app-sidebar"
      className="fixed inset-y-0 left-0 z-40 hidden w-[17rem] flex-col border-r border-ink/[0.06] bg-white/75 px-4 py-6 backdrop-blur-2xl lg:flex"
    >
      <Link href="/home" aria-label="Alárinà home" className="mb-6 rounded-lg px-3">
        <Logo size={28} />
      </Link>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-5 overflow-y-auto">
        <ul className="flex flex-col gap-0.5">
          {TABS.map(({ href, label, Icon }, i) => (
            <SideLink
              key={href}
              href={href}
              label={label === 'You' ? 'Your profile' : label}
              Icon={Icon}
              active={i === index}
            />
          ))}
        </ul>
        <SideGroup title="Help friends meet" items={HELP} path={path} />
        <SideGroup title="Settings" items={SETTINGS} path={path} />
      </nav>
      <p className="mt-4 hidden items-start gap-2 rounded-2xl bg-sand px-3.5 py-3 text-footnote leading-snug text-ink-soft [@media(min-height:44rem)]:flex">
        <LockIcon size={14} className="mt-0.5 shrink-0" />
        Nobody can see that you have joined Alárinà.
      </p>
      <SignOutButton />
    </aside>
  );
}

function SideGroup({
  title,
  items,
  path,
}: {
  title: string;
  items: readonly {
    href: string;
    label: string;
    Icon: (p: { size?: number; className?: string }) => React.JSX.Element;
  }[];
  path: string;
}) {
  return (
    <div>
      <p className="mb-2 px-3 text-caption font-semibold uppercase tracking-[0.16em] text-ink-soft/70">
        {title}
      </p>
      <ul className="flex flex-col gap-0.5">
        {items.map(({ href, label, Icon }) => (
          <SideLink
            key={href}
            href={href}
            label={label}
            Icon={Icon}
            active={within(path, href)}
            quiet
          />
        ))}
      </ul>
    </div>
  );
}

function SideLink({
  href,
  label,
  Icon,
  active,
  quiet,
}: {
  href: string;
  label: string;
  Icon: (p: { size?: number; className?: string }) => React.JSX.Element;
  active: boolean;
  quiet?: boolean;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-10 items-center gap-3 rounded-2xl px-3 font-semibold transition-colors ${quiet ? 'text-subheadline' : 'text-body'} ${
          active
            ? 'bg-ink text-snow shadow-[0_10px_24px_-12px_rgb(20_33_61/0.7)]'
            : 'text-ink-soft hover:bg-sand hover:text-ink'
        }`}
      >
        <Icon size={quiet ? 18 : 20} />
        {label}
      </Link>
    </li>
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
