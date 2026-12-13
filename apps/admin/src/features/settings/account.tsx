'use client';

import { KeyRound, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { Tile, TileHead } from '@/components/ui/tile';
import { Chip } from '@/components/ui/controls';
import { day, roleLabel } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { staffRoles } from './logic';

function Line({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-edge py-3.5 last:border-b-0">
      <span className="mt-0.5 text-fg-soft">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-medium text-fg-faint">{label}</div>
        <div className="mt-0.5 text-[14px] font-semibold">{children}</div>
      </div>
    </div>
  );
}

/** Read-only: who is signed in, and how staff sign-in is protected. */
export function AccountSettings() {
  const { me } = useStaff();
  const roles = staffRoles(me.roles);
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Tile className="lg:col-span-7">
        <TileHead title="Your account" sub={`Staff since ${day(me.createdAt)}`} />
        <Line icon={<UserRound className="size-[18px]" />} label="Preferred name">
          {me.preferredName ?? '—'}
        </Line>
        <Line icon={<Mail className="size-[18px]" />} label="Email">
          <span className="font-mono text-[13.5px]">{me.emailMasked ?? '—'}</span>
        </Line>
        <Line icon={<ShieldCheck className="size-[18px]" />} label="Roles">
          <span className="mt-1 flex flex-wrap gap-1.5">
            {roles.map((r) => (
              <Chip key={r} tone="accent">
                {roleLabel(r)}
              </Chip>
            ))}
          </span>
        </Line>
        <p className="mt-3 text-[12px] text-fg-faint">A super admin changes names and roles. Each change is recorded.</p>
      </Tile>

      <Tile tone="sky" className="lg:col-span-5">
        <KeyRound className="size-6" />
        <h3 className="mt-4 font-display text-[20px] font-bold tracking-tight">Authenticator, every session</h3>
        <p className="mt-2 text-[13.5px] leading-relaxed opacity-80">
          Staff tools ask for a code from your authenticator app once each time you sign in. It keeps member data safe even if
          someone learns your email.
        </p>
        <p className="mt-3 text-[13.5px] leading-relaxed opacity-80">New phone or lost it? A super admin can reset your authenticator, and you’ll set it up again at your next sign-in.</p>
      </Tile>
    </div>
  );
}
