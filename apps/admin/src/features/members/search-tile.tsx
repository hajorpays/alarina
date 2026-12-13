'use client';

import { ADMIN_ACCOUNT_STATUSES, ADMIN_ROLES, type AdminAccountStatus, type AdminRole } from '@alarina/shared';
import { AtSign, Fingerprint, Search, SlidersHorizontal } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { Button, Chip } from '@/components/ui/controls';
import { Tile } from '@/components/ui/tile';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { roleLabel } from '@/lib/format';
import { ChoiceChips } from './bits';
import { ACCOUNT_STATUS, checkQuery, type LookupFilters } from './logic';

type StatusOpt = 'ALL' | AdminAccountStatus;
type RoleOpt = 'ANY' | AdminRole;

export function SearchTile({
  query,
  filters,
  compact,
  onSearch,
  open = false,
}: {
  /** The query in the URL (the last search run). */
  query: string;
  filters: LookupFilters;
  /** Smaller while a member is open. */
  compact: boolean;
  onSearch: (q: string, f: LookupFilters) => void;
  /** Super admins: names searchable too. */
  open?: boolean;
}) {
  const calm = useCalm();
  const [text, setText] = useState(query);
  const [message, setMessage] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(filters.status !== null || filters.role !== null);
  // A new search in the URL (e.g. from the ⌘K palette) replaces what's in the box.
  const [seen, setSeen] = useState(query);
  if (seen !== query) {
    setSeen(query);
    setText(query);
  }

  const check = checkQuery(text, open);
  const kind = check.ok ? check.kind : text.includes('@') ? 'email' : text.trim() ? 'id' : null;
  const staffRole = filters.role && (ADMIN_ROLES as readonly string[]).includes(filters.role) ? (filters.role as AdminRole) : null;

  const submit = (e?: FormEvent, f: LookupFilters = filters) => {
    e?.preventDefault();
    const c = checkQuery(text, open);
    const staffList = !text.trim() && (f.role !== null || (open && f.status !== null));
    if (!c.ok && !staffList) {
      setMessage(c.message ?? 'Enter a full email address or a member ID.');
      return;
    }
    setMessage(null);
    onSearch(c.ok ? c.q : '', f);
  };

  /** Filters apply at once when there's something valid to search. */
  const submitIfReady = (f: LookupFilters) => {
    const c = checkQuery(text, open);
    if (c.ok || (!text.trim() && (f.role !== null || (open && f.status !== null)))) {
      setMessage(null);
      onSearch(c.ok ? c.q : '', f);
    } else {
      // Keep the choice in the URL without searching; it applies on the next lookup.
      onSearch(query, f);
    }
  };

  const filtersActive = (filters.status ? 1 : 0) + (filters.role ? 1 : 0);

  return (
    <Tile className={cn('glass-strong transition-[padding] duration-300', compact ? 'p-4' : 'p-6 sm:p-7')}>
      {!compact && (
        <div className="mb-4">
          <h2 className="font-display text-[22px] font-bold tracking-tight">Look up an account</h2>
          <p className="mt-0.5 text-[13px] text-fg-soft">By full email or member ID. Only the person a ticket is about.</p>
        </div>
      )}
      <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-fg-faint">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={kind ?? 'none'}
                initial={calm ? false : { opacity: 0, scale: 0.6, rotate: -20 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.18 }}
                className="block"
              >
                {kind === 'email' ? <AtSign className="size-5" /> : kind === 'id' ? <Fingerprint className="size-5" /> : <Search className="size-5" />}
              </motion.span>
            </AnimatePresence>
          </span>
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (message) setMessage(null);
            }}
            placeholder={open ? 'A name, an email or a member ID' : 'name@example.com or a member ID'}
            aria-label="Full email address or member ID"
            aria-invalid={!!message}
            autoComplete="off"
            spellCheck={false}
            className={cn(
              'glass w-full rounded-ctl pl-12 pr-4 text-fg placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-accent',
              compact ? 'h-11 text-[14px]' : 'h-14 text-[16px]',
            )}
          />
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            icon={<SlidersHorizontal className="size-4" />}
            onClick={() => setShowFilters((s) => !s)}
            aria-expanded={showFilters}
          >
            Filters
            {filtersActive > 0 && <Chip tone="accent">{filtersActive}</Chip>}
          </Button>
          <Button type="submit" variant="primary" icon={<Search className="size-4" />} className={compact ? '' : 'h-12 px-6'}>
            Look up
          </Button>
        </div>
      </form>

      <AnimatePresence initial={false}>
        {message && (
          <motion.p
            role="alert"
            initial={calm ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-2 text-[12.5px] font-semibold text-warn"
          >
            {message}
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {showFilters && (
          <motion.div
            initial={calm ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-4 grid gap-4 border-t border-edge pt-4 lg:grid-cols-2">
              <div>
                <div className="mb-2 text-[12px] font-semibold text-fg-soft">Account status</div>
                <ChoiceChips<StatusOpt>
                  label="Account status"
                  value={filters.status ?? 'ALL'}
                  onChange={(s) => submitIfReady({ ...filters, status: s === 'ALL' ? null : s })}
                  options={[{ value: 'ALL', label: 'Any' }, ...ADMIN_ACCOUNT_STATUSES.map((s) => ({ value: s, label: ACCOUNT_STATUS[s].label }))]}
                />
              </div>
              <div>
                <div className="mb-2 text-[12px] font-semibold text-fg-soft">Staff role</div>
                <ChoiceChips<RoleOpt>
                  label="Staff role"
                  value={staffRole ?? 'ANY'}
                  onChange={(r) => submitIfReady({ ...filters, role: r === 'ANY' ? null : r })}
                  options={[{ value: 'ANY', label: 'Any' }, ...ADMIN_ROLES.map((r) => ({ value: r, label: roleLabel(r) }))]}
                />
                <p className="mt-2 text-[11.5px] text-fg-faint">With an empty box, a role lists staff with it. Members are never listed.</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Tile>
  );

}
