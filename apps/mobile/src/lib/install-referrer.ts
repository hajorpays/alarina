import * as SecureStore from 'expo-secure-store';
import { application } from '@/lib/native';
import {
  circleLinkToken,
  friendCodeFromLink,
  inviteToken,
  passLinkToken,
  referralToken,
  rememberCircleLink,
  rememberFriendCode,
  rememberInvite,
  rememberPassLink,
  rememberReferral,
} from '@/lib/pending-link';

const USED = 'install-referrer-used';

/** The shared link in a Play Store referrer ("link=f%2FABCD1234"), or null for an ordinary install. */
export function linkFromReferrer(referrer: string): string | null {
  for (const part of referrer.split('&')) {
    const [key, value] = part.split('=');
    if (key !== 'link' || !value) continue;
    try {
      return decodeURIComponent(value);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Android: someone who installed from a shared link's Google Play button (ADR 0070) gets that link
 * back here, so it opens once they've signed up instead of needing a second tap. Read once per
 * install; the link stays in memory only, like any other link opened before signing in, and is
 * never logged.
 */
export const installReferrer: Promise<void> = (async () => {
  if (!application) return;
  if (await SecureStore.getItemAsync(USED)) return;
  const link = linkFromReferrer(await application.getInstallReferrerAsync());
  if (!link) return;
  const referral = referralToken(link);
  const invite = inviteToken(link);
  const circle = circleLinkToken(link);
  const pass = passLinkToken(link);
  const friend = friendCodeFromLink(link);
  if (referral) rememberReferral(referral);
  else if (invite) rememberInvite(invite);
  else if (circle) rememberCircleLink(circle);
  else if (pass) rememberPassLink(pass);
  else if (friend) rememberFriendCode(friend);
})().catch(() => undefined);

/** Once signed in and the link has opened, an install's referrer is never used again. */
export async function markInstallReferrerUsed(): Promise<void> {
  if (application) await SecureStore.setItemAsync(USED, '1').catch(() => undefined);
}
