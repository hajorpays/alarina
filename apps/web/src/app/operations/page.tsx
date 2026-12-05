import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { PauseSwitches } from './pause-switches';

export const metadata: Metadata = { title: 'Pause switches' };

export default function OperationsPage() {
  return (
    <PageShell wide>
      <PauseSwitches />
    </PageShell>
  );
}
