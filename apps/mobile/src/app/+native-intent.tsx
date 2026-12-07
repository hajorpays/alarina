import { circleLinkToken, friendCodeFromLink, inviteToken, passLinkToken, referralToken, rememberCircleLink, rememberInvite, rememberPassLink, rememberReferral } from '@/lib/pending-link';

/**
 * Incoming links (Expo Router native intent). The Google sign-in return link
 * (`alarina://google-auth?...`) is read by the sign-in screen from the browser session result,
 * so the router stays where it is instead of navigating to a route that doesn't exist.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  try {
    if (/(^|\/)(--\/)?google-auth(\?|$)/.test(path.replace(/^[a-z+]+:\/\/[^/]*\//, ''))) return null;
    // A referral link: hold on to it so it still opens if you have to sign in first.
    const token = referralToken(path);
    if (token) {
      rememberReferral(token);
      return `/r/${token}`;
    }
    // A circle invite link (ADR 0037): kept too, so it still opens after signing up.
    const invite = inviteToken(path);
    if (invite) {
      rememberInvite(invite);
      return `/i/${invite}`;
    }
    // A circle join link (ADR 0041): kept, so it still works after signing up.
    const circle = circleLinkToken(path);
    if (circle) {
      rememberCircleLink(circle);
      return `/c/${circle}`;
    }
    // A pass link (ADR 0049): kept, so it still works after signing up.
    const pass = passLinkToken(path);
    if (pass) {
      rememberPassLink(pass);
      return `/p/${pass}`;
    }
    // A friend code link: opens Add Friends with the code filled in.
    const code = friendCodeFromLink(path);
    if (code) return `/friends/add?code=${code}`;
    return path;
  } catch {
    return path;
  }
}
