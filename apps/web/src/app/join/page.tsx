import type { Metadata } from 'next';
import Link from 'next/link';
import { FlowShell } from '@/components/flow-shell';
import { SiteHeader } from '@/components/ui';
import { JoinFlow } from './join-flow';

export const metadata: Metadata = { title: 'Join matchmaking' };

export default function JoinPage() {
  return (
    <>
      <SiteHeader
        right={
          <Link
            href="/home"
            className="text-subheadline font-semibold text-ink-soft underline-offset-4 hover:text-ink hover:underline"
          >
            Back to home
          </Link>
        }
      />
      <FlowShell
        title={
          <>
            Let love find you through <em>your people.</em>
          </>
        }
        photos={['womanLocs', 'manSmile']}
      >
        <JoinFlow />
      </FlowShell>
    </>
  );
}
