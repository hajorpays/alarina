import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { VerificationPanel } from '@/components/verification-panel';

export const metadata: Metadata = { title: 'Identity verification' };

export default function VerificationPage() {
  return (
    <PageShell backHref="/matchmaking" backLabel="Matchmaking">
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="font-title text-[2.75rem] leading-[1.02] sm:text-5xl text-ink">
            Identity verification
          </h1>
          <p className="mt-2 leading-relaxed text-ink-soft">
            Everyone is verified before introductions. Nobody sees your documents, only that you are
            verified.
          </p>
        </div>
        <VerificationPanel />
      </div>
    </PageShell>
  );
}
