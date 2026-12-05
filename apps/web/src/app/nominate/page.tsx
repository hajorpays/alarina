import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { NominateForm } from './nominate-form';

export const metadata: Metadata = { title: 'Nominate a friend' };

export default function NominatePage() {
  return (
    <PageShell>
      <NominateForm />
    </PageShell>
  );
}
