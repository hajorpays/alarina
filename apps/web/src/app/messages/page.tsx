import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { MessagesView } from './messages-view';

export const metadata: Metadata = { title: 'Messages' };

export default function MessagesPage() {
  return (
    <PageShell>
      <MessagesView />
    </PageShell>
  );
}
