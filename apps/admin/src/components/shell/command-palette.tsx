'use client';

import { Command } from 'cmdk';
import { Dialog } from 'radix-ui';
import { Search, UserSearch } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { allowed, NAV, SETTINGS_ITEM } from '@/lib/nav';
import { useStaff } from '@/lib/session';
import { NAV_ICONS } from './icons';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ID = /^[0-9a-f-]{6,36}$/i;

/**
 * ⌘K: jump to a section, or look up one member by exact email or ID. There is deliberately no
 * name search: staff look up a known account, they don't browse members (ADR 0062).
 */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const { roles } = useStaff();
  const [q, setQ] = useState('');
  const canFind = allowed(NAV.find((n) => n.href === '/members')!, roles);
  const lookup = canFind && (EMAIL.test(q.trim()) || ID.test(q.trim()));

  const go = (href: string) => {
    onOpenChange(false);
    setQ('');
    router.push(href);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]" />
        <Dialog.Content className="glass-strong fixed left-1/2 top-[14vh] z-50 w-[min(600px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-tile text-fg max-md:inset-0 max-md:top-0 max-md:w-full max-md:translate-x-0 max-md:rounded-none max-md:border-0 max-md:bg-[var(--ios-bar)] max-md:pt-[env(safe-area-inset-top)] max-md:backdrop-blur-2xl">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <Dialog.Description className="sr-only">Find a member or open a section</Dialog.Description>
          <Command label="Search" shouldFilter={!lookup} loop>
            {/* Phones: the iOS search field (grey rounded field, magnifier, Cancel). */}
            <div className="flex items-center gap-3 border-b border-edge px-5 max-md:gap-2 max-md:border-0 max-md:px-4 max-md:py-2">
              <div className="flex flex-1 items-center gap-3 max-md:h-9 max-md:gap-1.5 max-md:rounded-[10px] max-md:bg-[var(--ios-fill)] max-md:px-2">
                <Search className="size-4 text-fg-faint max-md:size-[17px] max-md:text-[var(--ios-gray)]" />
                <Command.Input
                  value={q}
                  onValueChange={setQ}
                  placeholder="Email, member ID, or a section"
                  className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fg-faint max-md:h-9 max-md:placeholder:text-[var(--ios-gray)]"
                />
              </div>
              <Dialog.Close className="hidden text-[17px] text-accent active:opacity-50 max-md:block">Cancel</Dialog.Close>
            </div>
            <Command.List className="max-h-[50vh] overflow-y-auto p-2 max-md:max-h-[calc(100dvh-env(safe-area-inset-top)-60px)] max-md:px-4">
              <Command.Empty className="px-3 py-6 text-center text-[13px] text-fg-soft">
                {canFind ? 'Type a full email address or a member ID to look someone up.' : 'Try a section name.'}
              </Command.Empty>
              {lookup && (
                <Command.Group heading="Member" className="text-[11px] font-semibold uppercase tracking-wider text-fg-faint [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2">
                  <Item onSelect={() => go(`/members?q=${encodeURIComponent(q.trim())}`)} icon={<UserSearch className="size-4" />}>
                    Look up “{q.trim()}”
                  </Item>
                </Command.Group>
              )}
              <Command.Group heading="Go to" className="text-[11px] font-semibold uppercase tracking-wider text-fg-faint [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2">
                {[...NAV.filter((n) => allowed(n, roles)), SETTINGS_ITEM].map((n) => {
                  const Icon = NAV_ICONS[n.icon];
                  return (
                    <Item key={n.href} onSelect={() => go(n.href)} icon={<Icon className="size-4" />}>
                      {n.label}
                    </Item>
                  );
                })}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Item({ children, icon, onSelect }: { children: React.ReactNode; icon: React.ReactNode; onSelect: () => void }) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-3 rounded-ctl px-3 py-2.5 text-[14px] font-medium normal-case tracking-normal text-fg data-[selected=true]:bg-accent data-[selected=true]:text-accent-fg max-md:min-h-[44px] max-md:rounded-[10px] max-md:text-[17px] max-md:font-normal max-md:data-[selected=true]:bg-[var(--ios-fill)] max-md:data-[selected=true]:text-fg"
    >
      {icon}
      {children}
    </Command.Item>
  );
}
