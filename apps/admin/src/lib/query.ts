'use client';

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { api } from './api';

type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** GET an API path (under /api/v1). The path is the cache key, so equal paths share data. */
export function useApi<T>(path: string | null, opts: Omit<UseQueryOptions<T>, 'queryKey' | 'queryFn'> = {}) {
  return useQuery<T>({
    queryKey: [path],
    queryFn: () => api<T>(path!),
    enabled: path !== null && (opts.enabled ?? true),
    ...opts,
  });
}

/**
 * Cursor pagination: the API returns `{ items, nextCursor }`. `path` must not already contain
 * `cursor`; it is appended.
 */
export function useApiPages<Item>(path: string | null) {
  return useInfiniteQuery({
    queryKey: [path, 'pages'],
    enabled: path !== null,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const sep = path!.includes('?') ? '&' : '?';
      return api<{ items: Item[]; nextCursor: string | null }>(pageParam ? `${path}${sep}cursor=${encodeURIComponent(pageParam)}` : path!);
    },
    getNextPageParam: (last) => last.nextCursor ?? null,
  });
}

function useInvalidate(prefixes: string[]) {
  const qc = useQueryClient();
  return () =>
    qc.invalidateQueries({
      predicate: (q) => typeof q.queryKey[0] === 'string' && prefixes.some((p) => (q.queryKey[0] as string).startsWith(p)),
    });
}

/**
 * A staff action on a fixed path: the variables are the JSON body. On success it refreshes every
 * cached GET whose path starts with one of `invalidate` (e.g. ['/admin/reports']).
 */
export function useApiAction<Body = unknown, Res = unknown>(method: Method, path: string, invalidate: string[] = []) {
  const refresh = useInvalidate(invalidate);
  return useMutation<Res, Error, Body>({
    mutationFn: (body) => api<Res>(path, { method, body }),
    onSuccess: () => refresh(),
  });
}

/**
 * A staff action whose path depends on the variables (ids in the path). `build` returns the path
 * and the body separately, because the API refuses unknown body fields (forbidNonWhitelisted):
 * an id must never ride along in the body.
 */
export function useApiRequest<V, Res = unknown>(build: (v: V) => { method: Method; path: string; body?: unknown }, invalidate: string[] = []) {
  const refresh = useInvalidate(invalidate);
  return useMutation<Res, Error, V>({
    mutationFn: (v) => {
      const r = build(v);
      return api<Res>(r.path, { method: r.method, body: r.body });
    },
    onSuccess: () => refresh(),
  });
}
