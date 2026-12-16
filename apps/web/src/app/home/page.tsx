import type { Metadata } from 'next';
import { Forward } from './forward';

export const metadata: Metadata = { title: 'MyAlárinà' };

/**
 * No page here any more: members use the app. Sign-in (including Google's return) and old links
 * land on /home, which forwards staff to their tools and members to the app.
 */
export default function HomePage() {
  return <Forward />;
}
