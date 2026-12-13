'use client';

import { useQueries } from '@tanstack/react-query';
import { Check, KeyRound, Plus, Search, ShieldCheck, UserRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ADMIN_ROLES, type AdminMemberRow, type AdminPage, type AdminRole, type Role } from '@alarina/shared';
import { api } from '@/lib/api';
import { day, roleLabel, shortId } from '@/lib/format';
import { useApi } from '@/lib/query';
import { useStaff } from '@/lib/session';
import { Button, Chip, Input } from '@/components/ui/controls';
import { CountUp, ErrorNote, Skeleton } from '@/components/ui/data';
import { Sheet } from '@/components/ui/sheet';
import { Tile, TileHead } from '@/components/ui/tile';
import { Stagger } from '@/motion/stagger';
import { ConfirmSheet } from '@/components/ui/confirm';
import { useApiRequest } from '@/lib/query';
import { adminRolesOf, blockedReason, changeEffect, lookupProblem, mergeRoster, ROLE_ACCESS, type RoleChange } from './logic';

const rosterPath = (role: AdminRole) => `/admin/users?role=${role}&limit=100`;

/** Roles, grants and authenticator resets (SUPER_ADMIN). Each list read is audited by the API. */
export function Staff() {
  const { me } = useStaff();
  const lists = useQueries({
    queries: ADMIN_ROLES.map((role) => ({ queryKey: [rosterPath(role)], queryFn: () => api<AdminPage<AdminMemberRow>>(rosterPath(role)) })),
  });
  const loading = lists.some((l) => l.isLoading);
  const error = lists.find((l) => l.error)?.error;
  const roster = mergeRoster(lists.map((l) => l.data?.items));
  const supers = roster.filter((r) => r.roles.includes('SUPER_ADMIN')).length;
  const [selected, setSelected] = useState<AdminMemberRow | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <Stagger className="grid gap-4 sm:grid-cols-3">
        <Tile tone="sky">
          <div className="text-[12.5px] font-medium opacity-75">Staff</div>
          <CountUp value={loading ? null : roster.length} className="mt-1 block font-display text-[40px] font-bold leading-none tracking-tight" />
          <div className="mt-1.5 text-[12px] opacity-70">Accounts with any staff role</div>
        </Tile>
        <Tile tone={supers > 3 ? 'sand' : 'glass'}>
          <div className="text-[12.5px] font-medium opacity-75">Super admins</div>
          <CountUp value={loading ? null : supers} className="mt-1 block font-display text-[40px] font-bold leading-none tracking-tight" />
          <div className="mt-1.5 text-[12px] opacity-70">{supers > 3 ? 'Worth trimming to the few who need it' : 'Kept to the few who need it'}</div>
        </Tile>
        <Tile className="flex flex-col justify-between gap-2">
          <ShieldCheck className="size-6 text-accent" />
          <p className="text-[13px] text-fg-soft">Give each person only the role their work needs. Staff accounts can’t use the member app.</p>
        </Tile>
      </Stagger>

      <Tile>
        <TileHead title="Team" sub="Tap someone to manage their roles" />
        {error ? (
          <ErrorNote error={error} onRetry={() => lists.forEach((l) => void l.refetch())} />
        ) : loading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-24 rounded-card" />
            ))}
          </div>
        ) : (
          <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {roster.map((r) => (
              <PersonTile key={r.id} row={r} self={r.id === me.id} onOpen={() => setSelected(r)} />
            ))}
          </Stagger>
        )}
      </Tile>

      <Lookup onOpen={setSelected} />

      <PersonSheet row={selected} onClose={() => setSelected(null)} onChanged={setSelected} />
    </div>
  );
}

function PersonTile({ row, self, onOpen }: { row: AdminMemberRow; self: boolean; onOpen: () => void }) {
  return (
    <Tile interactive onClick={onOpen} className="flex flex-col gap-3 !p-4" role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <UserRound className="size-4 shrink-0 text-fg-faint" />
            <span className="truncate text-[15px] font-semibold">{row.firstName ?? 'No name yet'}</span>
            {self && <Chip tone="accent">You</Chip>}
          </div>
          <div className="mt-0.5 truncate text-[12px] text-fg-faint">{row.emailMasked ?? shortId(row.id)}</div>
        </div>
        {row.status !== 'ACTIVE' && <Chip tone="warn">{row.status.replace('_', ' ').toLowerCase()}</Chip>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {adminRolesOf(row.roles).map((r) => (
          <Chip key={r} tone={r === 'SUPER_ADMIN' ? 'accent' : 'neutral'}>
            {roleLabel(r)}
          </Chip>
        ))}
      </div>
    </Tile>
  );
}

/** Find an account to grant a first role: whole email or id prefix only (the API refuses names). */
function Lookup({ onOpen }: { onOpen: (r: AdminMemberRow) => void }) {
  const [text, setText] = useState('');
  const [path, setPath] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const q = useApi<AdminPage<AdminMemberRow>>(path);

  function submit(e: FormEvent) {
    e.preventDefault();
    const p = lookupProblem(text);
    setProblem(p);
    if (!p) setPath(`/admin/users?q=${encodeURIComponent(text.trim())}&limit=10`);
  }

  return (
    <Tile>
      <TileHead title="Add someone" sub="Find their account by whole email address or account id" />
      <form onSubmit={submit} className="flex flex-wrap gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="name@company.com or a1b2c3d4…" aria-label="Email or account id" maxLength={254} className="h-10 max-w-md flex-1" />
        <Button type="submit" variant="primary" icon={<Search className="size-4" />} busy={q.isFetching}>
          Find
        </Button>
      </form>
      <div className="mt-3 flex flex-col gap-2">
        {problem && <p className="text-[12.5px] text-warn">{problem}</p>}
        {q.error ? <ErrorNote error={q.error} /> : null}
        {q.data && !q.data.items.length && <p className="text-[13px] text-fg-soft">No account matches that exactly. Check the address or id.</p>}
        {q.data?.items.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onOpen(r)}
            className="glass flex items-center justify-between gap-3 rounded-ctl px-3 py-2.5 text-left text-[13px] transition hover:bg-[var(--glass-hover)]"
          >
            <span className="min-w-0">
              <span className="font-semibold">{r.firstName ?? 'No name yet'}</span>{' '}
              <span className="text-fg-faint">· {r.emailMasked ?? shortId(r.id)}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {adminRolesOf(r.roles).length ? <Chip tone="accent">Staff</Chip> : <Chip>Member</Chip>}
              <Plus className="size-4 text-fg-soft" />
            </span>
          </button>
        ))}
        <p className="text-[12px] text-fg-faint">Tip: account ids appear in the audit log and member lookup.</p>
      </div>
    </Tile>
  );
}

function PersonSheet({ row, onClose, onChanged }: { row: AdminMemberRow | null; onClose: () => void; onChanged: (r: AdminMemberRow) => void }) {
  const { me } = useStaff();
  const [change, setChange] = useState<RoleChange | null>(null);
  const [resetting, setResetting] = useState(false);
  const invalidate = ['/admin/users', '/admin/audit-logs'];
  const grant = useApiRequest<{ userId: string; role: AdminRole }>((v) => ({ method: 'POST', path: `/admin/users/${v.userId}/roles`, body: { role: v.role } }), invalidate);
  const revoke = useApiRequest<{ userId: string; role: AdminRole }>((v) => ({ method: 'DELETE', path: `/admin/users/${v.userId}/roles/${v.role}` }), invalidate);
  const reset = useApiRequest<{ userId: string }>((v) => ({ method: 'POST', path: `/admin/staff/${v.userId}/reset-2fa` }), ['/admin/audit-logs']);

  const self = row?.id === me.id;
  const name = row ? (self ? 'You' : (row.firstName ?? 'This person')) : '';
  const held = row ? adminRolesOf(row.roles) : [];
  const roleAction = change?.kind === 'grant' ? grant : revoke;

  function confirmChange() {
    if (!row || !change) return;
    const vars = { userId: row.id, role: change.role };
    (change.kind === 'grant' ? grant.mutateAsync(vars) : revoke.mutateAsync(vars))
      .then(() => {
        const roles: Role[] = change.kind === 'grant' ? [...row.roles.filter((r) => r !== change.role), change.role] : row.roles.filter((r) => r !== change.role);
        onChanged({ ...row, roles });
        toast.success(`${ROLE_ACCESS[change.role].title} ${change.kind === 'grant' ? 'granted' : 'removed'}`);
        setChange(null);
      })
      .catch(() => undefined);
  }

  function confirmReset() {
    if (!row) return;
    reset.mutate(
      { userId: row.id },
      {
        onSuccess: () => {
          toast.success('Authenticator reset');
          setResetting(false);
        },
      },
    );
  }

  return (
    <>
      <Sheet open={row !== null} onOpenChange={(v) => !v && onClose()} title={row ? (row.firstName ?? 'No name yet') : ''} description={row ? (row.emailMasked ?? 'No email on file') : undefined}>
        {row && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-fg-soft">
              {self && <Chip tone="accent">You</Chip>}
              <Chip>{row.status.replace('_', ' ').toLowerCase()}</Chip>
              <span>Joined {day(row.createdAt)}</span>
              <span className="select-all font-mono text-[11.5px] text-fg-faint">{row.id}</span>
            </div>

            <section className="flex flex-col gap-2">
              <h4 className="text-[12px] font-semibold uppercase tracking-wider text-fg-faint">Roles</h4>
              {ADMIN_ROLES.map((role) => {
                const has = held.includes(role);
                const blocked = has ? blockedReason({ kind: 'revoke', role }, row.id, me.id) : null;
                return (
                  <div key={role} className={`rounded-card p-4 transition-colors ${has ? 'bg-accent-soft' : 'glass'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[14px] font-semibold">
                          {has && <Check className="size-4 text-accent" />}
                          {ROLE_ACCESS[role].title}
                        </div>
                        <p className="mt-1 text-[12.5px] text-fg-soft">{ROLE_ACCESS[role].can}</p>
                        <p className="mt-0.5 text-[12px] text-fg-faint">{ROLE_ACCESS[role].never}</p>
                        {blocked && <p className="mt-1 text-[12px] text-warn">{blocked}</p>}
                      </div>
                      <Button
                        size="sm"
                        variant={has ? 'ghost' : 'glass'}
                        disabled={Boolean(blocked)}
                        onClick={() => {
                          grant.reset();
                          revoke.reset();
                          setChange({ kind: has ? 'revoke' : 'grant', role });
                        }}
                      >
                        {has ? 'Remove' : 'Grant'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </section>

            {held.length > 0 && (
              <section className="glass flex items-start justify-between gap-3 rounded-card p-4">
                <div>
                  <div className="flex items-center gap-2 text-[14px] font-semibold">
                    <KeyRound className="size-4 text-fg-soft" />
                    Authenticator app
                  </div>
                  <p className="mt-1 text-[12.5px] text-fg-soft">{self ? 'Another super admin has to reset yours.' : 'Lost their phone? Reset it so they can set up a new one.'}</p>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={self}
                  onClick={() => {
                    reset.reset();
                    setResetting(true);
                  }}
                >
                  Reset
                </Button>
              </section>
            )}
          </div>
        )}
      </Sheet>

      <ConfirmSheet
        open={change !== null}
        onOpenChange={(v) => !v && !roleAction.isPending && setChange(null)}
        title={change ? `${change.kind === 'grant' ? 'Grant' : 'Remove'} ${ROLE_ACCESS[change.role].title}?` : ''}
        effect={change && row ? changeEffect(change, row.roles, name) : ''}
        confirmLabel={change?.kind === 'grant' ? 'Grant role' : 'Remove role'}
        tone={change?.kind === 'revoke' ? 'danger' : 'primary'}
        busy={roleAction.isPending}
        error={roleAction.error}
        onConfirm={confirmChange}
      >
        <p className="text-[12.5px] text-fg-faint">Needs a recent sign-in. Recorded in the audit log.</p>
      </ConfirmSheet>

      <ConfirmSheet
        open={resetting}
        onOpenChange={(v) => !reset.isPending && setResetting(v)}
        title="Reset their authenticator?"
        effect={`${name}’s authenticator app is removed and every session they have ends now. They set up a new one when they next sign in.`}
        confirmLabel="Reset authenticator"
        tone="danger"
        busy={reset.isPending}
        error={reset.error}
        onConfirm={confirmReset}
      >
        <p className="text-[12.5px] text-fg-faint">Only do this once you’re sure it’s really them asking. Recorded in the audit log.</p>
      </ConfirmSheet>
    </>
  );
}
