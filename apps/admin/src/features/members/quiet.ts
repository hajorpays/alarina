'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useApi } from '@/lib/query';

/**
 * Every read on these screens writes an audit row (ADR 0062), so they must not refetch on each
 * window focus or remount. The kit's `useApiPages` takes no options, so this is a local copy
 * with focus refetching off (same cache key shape: `[path, 'pages']`).
 */
export function useQuietPages<Item>(path: string | null) {
  return useInfiniteQuery({
    queryKey: [path, 'pages'],
    enabled: path !== null,
    initialPageParam: null as string | null,
    refetchOnWindowFocus: false,
    staleTime: 5 * 60_000,
    queryFn: ({ pageParam }) => {
      const sep = path!.includes('?') ? '&' : '?';
      return api<{ items: Item[]; nextCursor: string | null }>(pageParam ? `${path}${sep}cursor=${encodeURIComponent(pageParam)}` : path!);
    },
    getNextPageParam: (last) => last.nextCursor ?? null,
  });
}

/** A single audited GET, fetched once per open (no focus refetch). */
export function useQuietApi<T>(path: string | null) {
  return useApi<T>(path, { refetchOnWindowFocus: false, staleTime: 5 * 60_000 });
}
