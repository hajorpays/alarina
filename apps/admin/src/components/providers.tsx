'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { ApiError } from '@/lib/api';
import { AppearanceProvider } from '@/lib/appearance';

export function Providers({ nonce, children }: { nonce?: string; children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Performance (and fewer audited reads): a figure stays fresh for a minute, and coming
            // back to the window doesn't refetch everything on screen. Sections that need live
            // figures set their own refetchInterval.
            staleTime: 60_000,
            refetchOnWindowFocus: false,
            // Don't retry refusals (signed out, wrong role, step-up needed); do retry blips.
            retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
          },
        },
      }),
  );
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem nonce={nonce} disableTransitionOnChange>
      <AppearanceProvider>
        <QueryClientProvider client={client}>
          {children}
          <Toaster
            position="bottom-right"
            toastOptions={{ className: '!glass-strong !text-fg !rounded-[var(--radius-card)] !border-edge' }}
          />
        </QueryClientProvider>
      </AppearanceProvider>
    </ThemeProvider>
  );
}
