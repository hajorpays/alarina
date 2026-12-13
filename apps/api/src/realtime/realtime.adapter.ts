import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import type { IncomingMessage } from 'node:http';
import type { Server, ServerOptions } from 'socket.io';
import { REALTIME_PATH } from '@alarina/shared';
import type { AppConfig } from '../config/env';

/** Holder for the Redis client used by the adapter (and for single-use tickets). */
export const REALTIME_REDIS = Symbol('REALTIME_REDIS');

/**
 * Socket.IO server set-up (ADR 0017):
 * - fixed path outside the REST routes, no bundled client, tiny message size;
 * - browser origins must be on the WEB_ORIGINS allow-list (cross-site WebSocket hijacking needs a
 *   browser, and browsers always send Origin). The API's own origin is also accepted: React Native
 *   sends `Origin: <the URL it connects to>` on every WebSocket, and a same-origin request can't be
 *   a cross-site one. The single-use ticket is still required either way;
 * - Redis pub/sub adapter when REALTIME_REDIS_ADAPTER is on, so signals reach sockets on every
 *   API instance.
 */
export class RealtimeIoAdapter extends IoAdapter {
  private pub?: Redis;
  private sub?: Redis;

  constructor(
    app: INestApplicationContext,
    private readonly config: AppConfig,
    private readonly holder: { client?: Redis },
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const origins = new Set(this.config.webOrigins);
    const server = super.createIOServer(port, {
      ...options,
      path: REALTIME_PATH,
      // The web app reaches this through the Next.js rewrite, which strips trailing slashes.
      addTrailingSlash: false,
      serveClient: false,
      maxHttpBufferSize: 4_096,
      pingInterval: 25_000,
      pingTimeout: 20_000,
      cors: { origin: this.config.webOrigins, credentials: false },
      allowRequest: (req: IncomingMessage, cb: (err: string | null, ok: boolean) => void) => {
        const origin = req.headers.origin;
        cb(null, origin === undefined || origins.has(origin) || sameOrigin(origin, req.headers.host));
      },
    }) as Server;

    if (this.config.realtime.redisAdapter) {
      this.pub = new Redis(this.config.redisUrl, { maxRetriesPerRequest: null, family: 0 });
      this.sub = this.pub.duplicate();
      server.adapter(createAdapter(this.pub, this.sub));
      this.holder.client = this.pub;
    }
    return server;
  }

  override async close(server: Server): Promise<void> {
    await super.close(server);
    await Promise.allSettled([this.pub?.quit(), this.sub?.quit()]);
  }
}

/** True when Origin names this very server (the host the request was sent to). */
function sameOrigin(origin: string, host: string | undefined): boolean {
  if (!host) return false;
  try {
    const o = new URL(origin);
    return (o.protocol === 'http:' || o.protocol === 'https:') && o.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}
