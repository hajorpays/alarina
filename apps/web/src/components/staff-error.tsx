'use client';

import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { FormError } from './form';

/** An error from a staff action. Step-up refusals get a sign-in link that returns here. */
export interface StaffError {
  message: string;
  reauth: boolean;
}

export function staffError(e: unknown): StaffError {
  if (e instanceof ApiError) return { message: e.message, reauth: e.code === 'REAUTH_REQUIRED' };
  return { message: 'Something went wrong.', reauth: false };
}

export function StaffErrorNote({ error, returnTo }: { error?: StaffError; returnTo: string }) {
  if (!error) return null;
  if (!error.reauth) return <FormError message={error.message} />;
  return (
    <p role="alert" className="rounded-xl bg-danger/10 p-3 text-subheadline text-danger">
      {error.message}{' '}
      <Link
        href={`/sign-in?next=${encodeURIComponent(returnTo)}`}
        className="font-medium underline underline-offset-4"
      >
        Sign in again
      </Link>
    </p>
  );
}
