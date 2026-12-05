import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import {
  REALTIME_PATH,
  type ClientToServerEvents,
  type RealtimeTicket,
  type ServerToClientEvents,
} from '@alarina/shared';
import { api } from './api';
import { API_URL } from './config';

export type RealtimeSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * One shared signals connection for the app (ADR 0017). It never carries message text; screens
 * re-fetch through the checked REST API. Every connection attempt fetches a fresh single-use ticket
 * with the Bearer session, so the socket itself holds no credentials. The connection closes while
 * the app is in the background, so "online" means the app is actually open.
 */
let socket: RealtimeSocket | null = null;
let users = 0;
let appStateSub: { remove: () => void } | null = null;

function acquire(): RealtimeSocket {
  users += 1;
  if (socket) {
    if (socket.disconnected && AppState.currentState === 'active') socket.connect();
    return socket;
  }
  const s: RealtimeSocket = io(API_URL, {
    path: REALTIME_PATH,
    addTrailingSlash: false,
    transports: ['websocket'],
    reconnectionDelay: 2_000,
    reconnectionDelayMax: 30_000,
    auth: (cb) => {
      api<RealtimeTicket>('/realtime/ticket', { method: 'POST' })
        .then((t) => cb({ ticket: t.ticket }))
        .catch(() => cb({}));
    },
  });
  s.on('session:ended', () => s.disconnect());
  appStateSub = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      if (s.disconnected) s.connect();
    } else if (s.connected) s.disconnect();
  });
  socket = s;
  return s;
}

function release() {
  users = Math.max(0, users - 1);
  if (users === 0 && socket) {
    appStateSub?.remove();
    appStateSub = null;
    socket.disconnect();
    socket = null;
  }
}

/** The shared socket while this component is mounted, and whether it is connected. */
export function useRealtime(): { socket: RealtimeSocket | null; connected: boolean } {
  const [state, setState] = useState<{ socket: RealtimeSocket | null; connected: boolean }>({ socket: null, connected: false });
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

/** Disconnect immediately, e.g. on sign-out. */
export function closeRealtime() {
  appStateSub?.remove();
  appStateSub = null;
  socket?.disconnect();
  socket = null;
  users = 0;
}
