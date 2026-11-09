import type { Metadata } from 'next';
import { SiteHeader } from '@/components/ui';
import { SignInFlow } from './sign-in-flow';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6 sm:pt-12">
        <SignInFlow showDevHint={process.env.NODE_ENV === 'development'} />
      </main>
    </>
  );
}
