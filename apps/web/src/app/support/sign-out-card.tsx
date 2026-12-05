'use client';

import { useState, type FormEvent } from 'react';
import {
  normalizeEmail,
  normalizeNigerianPhone,
  SIGN_OUT_REASONS,
  type SignOutReason,
} from '@alarina/shared';
import { api } from '@/lib/api';
import { Button, Card, TextField } from '@/components/ui';
import { SelectField } from '@/components/form';
import { staffError, StaffErrorNote, type StaffError } from '@/components/staff-error';

/**
 * Sign a member out on every device, by phone number or email (ADRs 0020, 0023). The answer is
 * the same whether or not an account uses it, so this cannot be used to look anyone up.
 */
export function SignOutCard() {
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState<SignOutReason | ''>('');
  const [done, setDone] = useState<string>();
  const [error, setError] = useState<StaffError>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setDone(undefined);
    setError(undefined);
    if (!normalizeNigerianPhone(phone) && !normalizeEmail(phone)) {
      setError({ message: 'Enter a Nigerian mobile number or an email address.', reauth: false });
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ message: string }>('/admin/support/sign-out-everywhere', {
        method: 'POST',
        body: { phone, reason },
      });
      setDone(res.message);
      setPhone('');
      setReason('');
    } catch (err) {
      setError(staffError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">Sign a member out everywhere</h2>
          <p className="mt-1 text-subheadline text-ink-soft">
            For a lost phone or a suspected takeover, after you have confirmed you are speaking to
            the member. They can sign in again with a code sent to their email or number.
          </p>
        </div>
        <TextField
          id="signout-phone"
          label="Member's mobile number or email"
          type="text"
          autoCapitalize="none"
          spellCheck={false}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <SelectField
          id="signout-reason"
          label="Reason"
          value={reason}
          onChange={(v) => setReason(v as SignOutReason | '')}
        >
          <option value="">Choose a reason</option>
          {Object.entries(SIGN_OUT_REASONS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <StaffErrorNote error={error} returnTo="/support" />
        {done && (
          <p role="status" className="rounded-xl bg-sand p-3 text-subheadline text-ink">
            {done}
          </p>
        )}
        <Button type="submit" busy={busy} disabled={!reason || !phone}>
          Sign out everywhere
        </Button>
      </form>
    </Card>
  );
}
