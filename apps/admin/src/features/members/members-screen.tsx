'use client';

import type { AdminMemberRow } from '@alarina/shared';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { Page } from '@/components/shell/page';
import { Chip } from '@/components/ui/controls';
import { ErrorNote } from '@/components/ui/data';
import { Tile } from '@/components/ui/tile';
import { useCalm } from '@/lib/appearance';
import { useStaff } from '@/lib/session';
import { AllMembers } from './all-members';
import { MemberDetail } from './detail';
import { IdleExplainer } from './idle';
import { isUuid, parseStaffRole, parseStatus, searchPath, type LookupFilters } from './logic';
import { useQuietPages } from './quiet';
import { Results } from './results';
import { SearchTile } from './search-tile';

/**
 * Members (ADR 0062): exact lookup by full email or member ID. Super admins also get a minimal,
 * audited list of all members when no search is open (ADR 0062 amendment); other roles never do. The URL
 * holds the state (`?q=&status=&role=&id=`), so the ⌘K palette and links from other sections
 * land on a search or an open account.
 */
export function MembersScreen() {
  const calm = useCalm();
  const canList = useStaff().has('SUPER_ADMIN');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const q = params.get('q') ?? '';
  const id = params.get('id');
  const filters: LookupFilters = useMemo(
    () => ({ status: parseStatus(params.get('status')), role: parseStaffRole(params.get('role')) }),
    [params],
  );

  const path = searchPath(q, filters, canList);
  const search = useQuietPages<AdminMemberRow>(path);
  const items = useMemo(() => search.data?.pages.flatMap((p) => p.items) ?? [], [search.data]);

  const href = useCallback(
    (next: { q?: string; filters?: LookupFilters; id?: string | null }) => {
      const p = new URLSearchParams();
      const nq = next.q ?? q;
      const f = next.filters ?? filters;
      if (nq) p.set('q', nq);
      if (f.status) p.set('status', f.status);
      if (f.role) p.set('role', f.role);
      const nid = next.id === undefined ? id : next.id;
      if (nid) p.set('id', nid);
      const s = p.toString();
      return s ? `${pathname}?${s}` : pathname;
    },
    [q, filters, id, pathname],
  );

  const openMember = (m: AdminMemberRow) => router.push(href({ id: m.id }), { scroll: false });
  const back = () => router.push(href({ id: null }), { scroll: false });

  const validId = id !== null && isUuid(id);
  const showing: 'detail' | 'bad-id' | 'results' | 'idle' = id !== null ? (validId ? 'detail' : 'bad-id') : path ? 'results' : 'idle';
  const seed = validId ? items.find((m) => m.id === id) : undefined;

  const fade = {
    initial: calm ? false : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    exit: calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -6, transition: { duration: 0.16 } },
    transition: { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] as const },
  };

  return (
    <Page
      title="Members"
      sub={canList ? 'Look someone up, or page through every member. Every look is recorded.' : 'Find the one account a ticket is about. Every look is recorded.'}
      chips={
        <>
          <Chip tone="accent">{canList ? 'Lookup or list' : 'Exact lookup only'}</Chip>
          <Chip>{canList ? 'Super admin: full view' : 'Names never searchable'}</Chip>
          {showing === 'results' && !search.isPending && !search.error && (
            <Chip tone={items.length ? 'ok' : 'neutral'} dot>
              {items.length} {items.length === 1 ? 'match' : 'matches'}
            </Chip>
          )}
        </>
      }
    >
      <SearchTile
        open={canList}
        query={q}
        filters={filters}
        compact={showing === 'detail'}
        onSearch={(nq, f) => router.replace(href({ q: nq, filters: f, id: null }), { scroll: false })}
      />

      <LayoutGroup>
        <AnimatePresence mode="popLayout" initial={false}>
          {showing === 'detail' && (
            <motion.div key={`detail-${id}`} {...fade} initial={false}>
              <MemberDetail id={id!} seed={seed} onBack={back} />
            </motion.div>
          )}
          {showing === 'bad-id' && (
            <motion.div key="bad-id" {...fade}>
              <Tile>
                <ErrorNote error={new Error('That link doesn’t hold a full member ID. Look the person up again above.')} />
              </Tile>
            </motion.div>
          )}
          {showing === 'results' && (
            <motion.div key="results" {...fade}>
              <Results
                items={items}
                loading={search.isPending}
                error={search.error}
                retry={() => void search.refetch()}
                onOpen={openMember}
                hasMore={!!search.hasNextPage}
                loadMore={() => void search.fetchNextPage()}
                loadingMore={search.isFetchingNextPage}
                staffList={!q && filters.role !== null}
              />
            </motion.div>
          )}
          {showing === 'idle' && (
            <motion.div key="idle" {...fade}>
              {canList ? <AllMembers status={filters.status} onOpen={(mid) => router.push(href({ id: mid }), { scroll: false })} /> : <IdleExplainer />}
            </motion.div>
          )}
        </AnimatePresence>
      </LayoutGroup>
    </Page>
  );
}
