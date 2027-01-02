import { Linking, Platform } from 'react-native';
import type { CircleLinkView, PassLinkView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { shareMessage } from '@/lib/share';
import { confirm } from '@/ui/action-sheet';
import { haptic } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';

/**
 * Share a link to a circle (ADR 0041, 0056). It opens the app, or the app store page for someone
 * new. Opening it makes them your friend, and the circle invite then waits for their yes.
 */
export async function shareCircleLink(circleId: string): Promise<void> {
  try {
    const link = await api<CircleLinkView>(`/circles/${circleId}/link`, { method: 'POST' });
    const url = `${WEB_URL}/c/${link.token}`;
    const r = await shareMessage(`Be my friend on MyAlárinà and join my circle: ${url}`);
    if (r === 'copied') toast.success('Link copied. Paste it to a friend.');
  } catch (e) {
    toast.error(errorMessage(e));
  }
}

/**
 * The circle link straight into WhatsApp (ADR 0083), where you pick who gets it. The share sheet
 * instead where WhatsApp can't be opened, and on the web.
 */
export async function shareCircleOnWhatsApp(circleId: string): Promise<void> {
  try {
    const link = await api<CircleLinkView>(`/circles/${circleId}/link`, { method: 'POST' });
    const message = `I’m putting together a small circle of people I trust on MyAlárinà, and I’d like you in it. It’s private: no public profiles, and you only meet people friends vouch for.\n\n${WEB_URL}/c/${link.token}`;
    if (Platform.OS !== 'web') {
      try {
        await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`);
        return;
      } catch {
        // No WhatsApp and no browser: the share sheet below.
      }
    }
    if ((await shareMessage(message)) === 'copied') toast.success('Link copied. Paste it to a friend.');
  } catch (e) {
    toast.error(errorMessage(e));
  }
}

/**
 * Share a one-use pass link (ADR 0049) with a friend who isn't on MyAlárinà yet. They sign up, open
 * it, and the pass starts on their yes. Returns true once shared or copied.
 */
export async function sharePassLink(circleId: string, days: number): Promise<boolean> {
  try {
    const link = await api<PassLinkView>('/circles/mine/pass-links', { method: 'POST', body: { circleId, days } });
    const url = `${WEB_URL}/p/${link.token}`;
    const r = await shareMessage(`I saved you a pass to my circle on MyAlárinà: ${url}`);
    if (r === 'copied') toast.success('Link copied. Paste it to your friend.');
    return true;
  } catch (e) {
    toast.error(errorMessage(e));
    return false;
  }
}

/** Every link you shared for this circle stops working. Asks first. */
export function stopCircleLinks(circleId: string): void {
  haptic.tap();
  confirm('Stop your links?', 'Links you’ve already shared stop working. Anyone who joined stays in.', 'Stop Links', () => {
    api(`/circles/${circleId}/link`, { method: 'DELETE' })
      .then(() => {
        haptic.success();
        toast.success('Your links have stopped working.');
      })
      .catch((e: unknown) => toast.error(errorMessage(e)));
  });
}
