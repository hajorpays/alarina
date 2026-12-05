'use client';

import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  REALTIME_PATH,
  type ClientToServerEvents,
  type RealtimeTicket,
  type ServerToClientEvents,
} from '@alarina/shared';
import { api } from './api';

export type RealtimeSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * One shared connection per tab (ADR 0017). It carries signals only; pages re-fetch through the
 * REST API. Each connection attempt fetches a fresh single-use ticket through the normal, checked
 * same-origin API, so the socket never relies on the cookie alone.
 */
let socket: RealtimeSocket | null = null;
let users = 0;

function acquire(): RealtimeSocket {
  users += 1;
  if (socket) {
    if (socket.disconnected) socket.connect();
    return socket;
  }
  // Same origin by default (through the Next.js rewrite); a deployment may point straight at the API.
  const origin = process.env.NEXT_PUBLIC_REALTIME_ORIGIN || undefined;
  const s: RealtimeSocket = io(origin as string, {
    path: REALTIME_PATH,
    addTrailingSlash: false,
    withCredentials: false,
    reconnectionDelay: 2_000,
    reconnectionDelayMax: 30_000,
    auth: (cb) => {
      api<RealtimeTicket>('/realtime/ticket', { method: 'POST' })
        .then((t) => cb({ ticket: t.ticket }))
        .catch(() => cb({}));
    },
  });
  // Signed out or account unavailable: stop reconnecting. The next API call redirects to sign-in.
  s.on('session:ended', () => s.disconnect());
  socket = s;
  return s;
}

function release() {
  users = Math.max(0, users - 1);
  if (users === 0 && socket) {
    socket.disconnect();
    socket = null;
  }
}

/** The shared socket while this component is mounted, and whether it is connected. */
export function useRealtime(): { socket: RealtimeSocket | null; connected: boolean } {
  const [state, setState] = useState<{ socket: RealtimeSocket | null; connected: boolean }>({
    socket: null,
    connected: false,
  });
  useEffect(() => {
    const s = acquire();
    const update = () => setState({ socket: s, connected: s.connected });
    update();
    s.on('connect', update);
    s.on('disconnect', update);
    return () => {
      s.off('connect', update);
      s.off('disconnect', update);
      release();
    };
  }, []);
  return state;
}
