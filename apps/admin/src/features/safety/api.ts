'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CLIENT_HEADER, CLIENT_HEADER_VALUE } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';

/** Cache keys (the path is the key in useApi). */
export const REPORTS = '/admin/reports';
export const FLAGS = '/admin/safety-flags';
export const APPEALS = '/admin/appeals';

/**
 * A POST whose path carries an id. The API forbids unknown body fields, so the id stays in the
 * path and only the DTO goes in the body. Refreshes cached GETs under `invalidate` on success.
 */
export function useSafetyPost<Vars extends { id: string }, Res = unknown>(
  path: (id: string) => string,
  body: (v: Vars) => unknown,
  invalidate: string[],
) {
  const qc = useQueryClient();
  return useMutation<Res, Error, Vars>({
    mutationFn: (v) => api<Res>(path(v.id), { method: 'POST', body: body(v) }),
    onSuccess: () =>
      qc.invalidateQueries({
        predicate: (q) => typeof q.queryKey[0] === 'string' && invalidate.some((p) => (q.queryKey[0] as string).startsWith(p)),
      }),
  });
}

/**
 * One piece of report evidence, as a blob URL. Only works inside a case opened with a purpose;
 * every fetch is audited by the API, so it's fetched only when the reviewer asks to look, never
 * cached, and the caller must revoke the URL when done.
 */
export async function fetchEvidence(reportId: string, mediaId: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`/api/v1/admin/reports/${encodeURIComponent(reportId)}/media/${encodeURIComponent(mediaId)}`, {
      credentials: 'same-origin',
      headers: { [CLIENT_HEADER]: CLIENT_HEADER_VALUE },
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'NETWORK', "We couldn't reach MyAlárinà. Check your connection and try again.", {});
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new ApiError(
      res.status,
      typeof data.code === 'string' ? data.code : undefined,
      typeof data.message === 'string' ? data.message : 'We couldn’t load this item.',
      data,
    );
  }
  return URL.createObjectURL(await res.blob());
}
