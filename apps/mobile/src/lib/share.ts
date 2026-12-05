import { Share } from 'react-native';

export type ShareResult = 'shared' | 'copied' | 'dismissed';

/** The phone's share sheet. (The web build copies instead when there is no share sheet.) */
export async function shareMessage(message: string): Promise<ShareResult> {
  const r = await Share.share({ message });
  return r.action === Share.dismissedAction ? 'dismissed' : 'shared';
}
