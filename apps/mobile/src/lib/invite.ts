import { useEffect, useState } from 'react';
import type { FriendCodeView, InviteView } from '@alarina/shared';
import { api } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { shareMessage, type ShareResult } from '@/lib/share';
import { track } from './telemetry';

/**
 * Bring a friend (ADR 0071). One tap: the phone's share sheet (WhatsApp, iMessage, anywhere)
 * opens with a message already written for the moment and your own friend link. Whoever joins
 * with it and adds their photo, you both get extra Interested. No code to copy, no contacts read.
 */
export type InviteMoment = 'limit' | 'match' | 'milestone' | 'matchmaker' | 'founding' | 'general';

const MOMENTS: readonly InviteMoment[] = ['limit', 'match', 'milestone', 'matchmaker', 'founding', 'general'];
export const asMoment = (v: unknown): InviteMoment => (MOMENTS.includes(v as InviteMoment) ? (v as InviteMoment) : 'general');

let code: string | null = null;
let offer: { view: InviteView; at: number } | null = null;

/** Your friend link (the one in your QR, ADR 0070): opening it after signing up makes you friends. */
export async function myInviteLink(): Promise<string> {
  code ??= (await api<FriendCodeView>('/friends/code')).code;
  return `${WEB_URL}/f/${code}`;
}

/** After "New code" on Add a Friend: the old link stops working. */
export function forgetInviteLink(): void {
  code = null;
}

export async function loadInvite(fresh = false): Promise<InviteView> {
  if (!fresh && offer && Date.now() - offer.at < 60_000) return offer.view;
  const view = await api<InviteView>('/invite');
  offer = { view, at: Date.now() };
  return view;
}

/** The offer, or null until it has loaded (or if it couldn't). */
export function useInvite(): InviteView | null {
  const [view, setView] = useState<InviteView | null>(offer?.view ?? null);
  useEffect(() => {
    let live = true;
    loadInvite()
      .then((v) => live && setView(v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return view;
}

const PRIVATE = 'It’s private: you only meet singles your friends vouch for, and there are no public profiles.';

/**
 * The message, written for the moment. Honest: "I just matched" only right after a real match, and
 * it never names, shows or hints at who. The reward line only while the bonus is on.
 */
export function inviteMessage(moment: InviteMoment, link: string, bonus: number): string {
  const both = bonus > 0 ? `Join with my link and we both get ${bonus} extra Interested to send 🙌` : 'Join with my link:';
  switch (moment) {
    case 'match':
      return `I just matched with someone on MyAlárinà and we’re actually getting along 😄 ${PRIVATE}\n\n${both}\n${link}`;
    case 'limit':
      return `Okay, I’ve used all my Interested on MyAlárinà today 😅 ${PRIVATE}\n\n${both}\n${link}`;
    case 'milestone':
      return `I’ve been on MyAlárinà a week now and it’s honestly different: no strangers, no public profiles, only people your friends vouch for.\n\n${both}\n${link}`;
    case 'matchmaker':
      return `You know the best single people 😄 Be their alárinà on MyAlárinà: nobody is seen unless a friend vouches for them.\n\nJoin with my link:\n${link}`;
    case 'founding': // before the pool opens (ADR 0083): single or not, they're useful here
      return `MyAlárinà opens soon and friends are getting in first. Single? You only meet people friends vouch for. Not single? You know someone who is 😄 It’s private, with no public profiles.\n\n${both}\n${link}`;
    default:
      return `I’m on MyAlárinà, a private way to meet someone through friends. ${PRIVATE}\n\n${both}\n${link}`;
  }
}

/** Open the share sheet with the message for `moment`. */
export async function shareInvite(moment: InviteMoment): Promise<ShareResult> {
  const [link, view] = await Promise.all([myInviteLink(), loadInvite().catch(() => null)]);
  const result = await shareMessage(inviteMessage(moment, link, view?.bonus ?? 0));
  track('invite_shared', { moment, result });
  return result;
}
