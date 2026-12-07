import { router } from 'expo-router';
import { api } from './api';

/** Open (or start) your private chat with a friend (ADR 0036). Throws if you're not friends. */
export async function messageFriend(friendId: string): Promise<void> {
  const { conversationId } = await api<{ conversationId: string }>(`/conversations/friends/${friendId}`, { method: 'POST' });
  router.push(`/chats/${conversationId}`);
}

/** Open (or start) your chat with a fellow member of a circle (ADR 0053). */
export async function messageMember(circleId: string, userId: string): Promise<void> {
  const { conversationId } = await api<{ conversationId: string }>(`/circles/${circleId}/people/${userId}/message`, { method: 'POST' });
  router.push(`/chats/${conversationId}`);
}
