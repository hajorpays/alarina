import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSession } from './session';

const reply = (status: number, body: unknown = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Like the gate: shows one screen for the session it's watching. */
function Screen() {
  const { session, signOut } = useSession();
  return <button onClick={() => void signOut()}>{session.state}</button>;
}

function open(logout: () => Response | Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/auth/logout') ? logout() : reply(200, { id: 'm1', roles: [] }))));
  const qc = new QueryClient();
  qc.setQueryData(['members'], ['someone']);
  render(<QueryClientProvider client={qc}><Screen /></QueryClientProvider>);
  return qc;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('signing out', () => {
  it('leaves the "for the team" screen straight away, and clears what was loaded', async () => {
    const qc = open(() => reply(204));
    await screen.findByText('not-staff');
    await act(async () => screen.getByRole('button').click());
    await waitFor(() => expect(screen.getByRole('button').textContent).toBe('signed-out'));
    expect(qc.getQueryData(['members'])).toBeUndefined();
  });
  it('works when the session had already ended', async () => {
    open(() => reply(401, { message: 'Please sign in to continue.' }));
    await screen.findByText('not-staff');
    await act(async () => screen.getByRole('button').click());
    await waitFor(() => expect(screen.getByRole('button').textContent).toBe('signed-out'));
  });
  it("doesn't claim you're out when the server couldn't be reached", async () => {
    open(() => Promise.reject(new TypeError('offline')));
    await screen.findByText('not-staff');
    await act(async () => screen.getByRole('button').click());
    expect(screen.getByRole('button').textContent).toBe('not-staff');
  });
});
