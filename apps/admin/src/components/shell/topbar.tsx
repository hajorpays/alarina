'use client';

import { DropdownMenu } from 'radix-ui';
import { LogOut, Moon, Search, Sun, Monitor } from 'lucide-react';
import { useTheme } from 'next-themes';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { isActive, NAV, SETTINGS_ITEM } from '@/lib/nav';
import { useSession, useStaff } from '@/lib/session';
import { isAdminRole } from '@alarina/shared';
import { roleLabel } from '@/lib/format';
import { IconButton } from '@/components/ui/controls';
import dynamic from 'next/dynamic';
import { switchTheme } from '@/motion/ink-wipe';

// Search (cmdk) loads the first time it opens, not with every page.
const CommandPalette = dynamic(() => import('./command-palette').then((m) => m.CommandPalette), { ssr: false });

const ENV = process.env.NEXT_PUBLIC_ENV_LABEL ?? (process.env.NODE_ENV === 'production' ? '' : 'Development');

/** Search (⌘K), the environment, theme, and who is signed in. */
export function TopBar() {
  const { me, roles } = useStaff();
  const { signOut } = useSession();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const nextTheme = theme === 'dark' ? 'light' : theme === 'light' ? 'system' : 'dark';
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  const name = me.preferredName ?? 'Staff';

  return (
    <>
    <PhoneNavBar name={name} onSearch={() => setOpen(true)} onSignOut={() => void signOut()} email={me.emailMasked} />
    <header className="sticky top-3 z-30 hidden items-center gap-3 md:flex">
      <button
        onClick={() => setOpen(true)}
        className="glass flex h-11 min-w-0 flex-1 items-center gap-3 rounded-pill px-4 text-left text-[13.5px] text-fg-faint transition hover:bg-[var(--glass-hover)] md:max-w-[520px]"
      >
        <Search className="size-4 shrink-0" />
        <span className="truncate sm:hidden">Search</span>
        <span className="hidden truncate sm:inline">Find a member or jump to a section</span>
        <kbd className="ml-auto hidden rounded-md border border-edge px-1.5 py-0.5 text-[11px] sm:inline">Ctrl K</kbd>
      </button>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {ENV && (
          <span className="glass hidden h-9 items-center gap-2 rounded-pill px-3 text-[12px] font-semibold text-warn sm:inline-flex">
            <span className="size-2 rounded-full bg-warn" />
            {ENV}
          </span>
        )}
        <IconButton label={`Theme: ${theme ?? 'system'} (switch to ${nextTheme})`} onClick={(e) => switchTheme(nextTheme, setTheme, { x: e.clientX, y: e.clientY })}>
          <ThemeIcon className="size-[18px]" />
        </IconButton>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="glass flex h-11 items-center gap-2.5 rounded-pill p-1 transition sm:pr-4 hover:bg-[var(--glass-hover)]">
            <span className="grid size-9 place-items-center rounded-full bg-accent text-[14px] font-bold text-accent-fg">
              {name.slice(0, 1).toUpperCase()}
            </span>
            <span className="hidden text-left leading-tight sm:block">
              <span className="block text-[13px] font-semibold">{name}</span>
              <span className="block text-[11px] text-fg-faint">{roles.filter(isAdminRole).map(roleLabel).join(' · ')}</span>
            </span>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="end" sideOffset={8} className="glass-strong z-50 min-w-56 rounded-card p-1.5 text-fg">
              <div className="px-3 py-2 text-[12px] text-fg-faint">{me.emailMasked ?? 'Signed in'}</div>
              <DropdownMenu.Item
                onSelect={() => void signOut()}
                className="flex cursor-pointer items-center gap-2 rounded-ctl px-3 py-2 text-[13px] font-semibold outline-none data-[highlighted]:bg-[var(--glass-hover)]"
              >
                <LogOut className="size-4" /> Sign out
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
    {open && <CommandPalette open={open} onOpenChange={setOpen} />}
    </>
  );
}

/**
 * Phones: the iOS navigation bar (HIG). Transparent over the large title; once you scroll past
 * it, the bar takes the translucent material with a hairline, and the section's name appears
 * centred in 17pt semibold. Search and the account sit on the right.
 */
function PhoneNavBar({ name, email, onSearch, onSignOut }: { name: string; email: string | null; onSearch: () => void; onSignOut: () => void }) {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 44);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const title = [...NAV, SETTINGS_ITEM].find((i) => isActive(path, i.href))?.label ?? '';

  return (
    <header
      className={cn(
        'sticky top-0 z-30 -mx-4 border-b-[0.5px] px-4 pt-[env(safe-area-inset-top)] transition-[background-color,border-color,backdrop-filter] duration-200 md:hidden',
        scrolled ? 'border-[var(--ios-separator)] bg-[var(--ios-bar)] backdrop-blur-xl backdrop-saturate-150' : 'border-transparent bg-transparent',
      )}
    >
      <div className="relative flex h-11 items-center justify-end gap-1">
        <span
          aria-hidden={!scrolled}
          className={cn(
            'pointer-events-none absolute inset-x-20 truncate text-center text-[17px] font-semibold transition-opacity duration-200',
            scrolled ? 'opacity-100' : 'opacity-0',
          )}
        >
          {title}
        </span>
        <button type="button" onClick={onSearch} aria-label="Search" className="grid size-11 place-items-center text-accent active:opacity-50">
          <Search className="size-[22px]" strokeWidth={2.2} />
        </button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger aria-label="Account" className="grid size-11 place-items-center active:opacity-50">
            <span className="grid size-[30px] place-items-center rounded-full bg-accent text-[14px] font-semibold text-accent-fg">
              {name.slice(0, 1).toUpperCase()}
            </span>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={6}
              className="z-50 min-w-[240px] overflow-hidden rounded-[13px] bg-[var(--ios-bar)] text-fg shadow-[0_10px_40px_rgb(0_0_0/0.25)] backdrop-blur-2xl backdrop-saturate-150"
            >
              <div className="border-b-[0.5px] border-[var(--ios-separator)] px-4 py-2.5 text-[13px] text-[var(--ios-gray)]">{email ?? name}</div>
              <DropdownMenu.Item
                onSelect={onSignOut}
                className="flex min-h-[44px] cursor-pointer items-center justify-between px-4 text-[17px] text-bad outline-none data-[highlighted]:bg-[var(--ios-fill)]"
              >
                Sign out <LogOut className="size-[18px]" />
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
  );
}
