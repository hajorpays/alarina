import type { Metadata } from 'next';
import { PageShell } from '@/components/page-shell';
import { ConversationThread } from './conversation-thread';

export const metadata: Metadata = { title: 'Conversation' };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageShell backHref="/messages" backLabel="Chats">
      <ConversationThread id={id} />
    </PageShell>
  );
}
