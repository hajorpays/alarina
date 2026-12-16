'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { MeResponse } from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { homeFor } from '@/lib/member-app';

export function Forward() {
  const router = useRouter();
  useEffect(() => {
    api<MeResponse>('/auth/me')
      .then((me) => {
        const to = homeFor(me.roles);
        if (to.startsWith('/')) router.replace(to);
        else window.location.replace(to);
      })
      .catch((e) => router.replace(e instanceof ApiError && e.status === 401 ? '/sign-in' : '/'));
  }, [router]);
  return <p className="p-8 text-center text-ink-soft">Opening MyAlárinà…</p>;
}
