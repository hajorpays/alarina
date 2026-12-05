import { Inject, Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents, TypingSignal } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { ConsentService } from '../consent/consent.service';
import { PrismaService } from '../prisma/prisma.service';
import { SessionService } from '../auth/session.service';
import {
  RealtimeService,
  sessionRoom,
  userRoom,
  type RealtimeServer,
  type SocketData,
} from './realtime.service';
import { REALTIME_REDIS } from './realtime.adapter';
import type Redis from 'ioredis';

type AppSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** At most one typing signal per conversation per this interval, per socket. */
const TYPING_MIN_INTERVAL_MS = 1_000;

/**
 * Conversation signals over Socket.IO (ADR 0017). Path, CORS, origin checks and the Redis adapter
 * are configured in RealtimeIoAdapter. Authentication is a single-use ticket from
 * POST /realtime/ticket; the session is rechecked periodically and on every revocation.
 *
 * Presence and typing are shared only with the other member of an OPEN conversation whose account
 * is active — never with matchmakers, facilitators, admins or anyone else — and are never stored.
 */
@WebSocketGateway()
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  private readonly logger = new Logger(RealtimeGateway.name);
  private server!: RealtimeServer;
  private recheck?: NodeJS.Timeout;
  private readonly lastTyping = new WeakMap<AppSocket, Map<string, number>>();

  constructor(
    private readonly realtime: RealtimeService,
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
    private readonly consent: ConsentService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(REALTIME_REDIS) private readonly redis: { client?: Redis },
  ) {}

  afterInit(server: RealtimeServer) {
    this.server = server;
    this.realtime.attach(server, this.redis.client);
    server.use((socket, next) => {
      void (async () => {
        const auth = socket.handshake.auth as { ticket?: unknown } | undefined;
        const sessionId = await this.realtime.redeemTicket(auth?.ticket);
        const ctx = sessionId ? await this.sessions.resolveId(sessionId) : null;
        if (!ctx) return next(new Error('unauthorized'));
        socket.data = { userId: ctx.userId, sessionId: ctx.sessionId };
        next();
      })().catch(() => next(new Error('unauthorized')));
    });
    // Backstop for any revocation path that did not signal (expiry, idle timeout, direct DB change).
    this.recheck = setInterval(
      () => void this.recheckSessions(),
      this.config.realtime.recheckSeconds * 1000,
    );
    this.recheck.unref();
  }

  onModuleDestroy() {
    if (this.recheck) clearInterval(this.recheck);
  }

  async recheckSessions() {
    const sockets = await this.server.local.fetchSockets();
    for (const s of sockets) {
      const ok = await this.sessions.resolveId(s.data.sessionId).catch(() => null);
      if (!ok) {
        s.emit('session:ended');
        s.disconnect(true);
      }
    }
  }

  async handleConnection(socket: AppSocket) {
    const { userId, sessionId } = socket.data;
    if (!userId) return socket.disconnect(true);
    await socket.join([userRoom(userId), sessionRoom(sessionId)]);
    const counterparts = await this.openCounterparts(userId);
    const mine = await this.server.in(userRoom(userId)).fetchSockets();
    for (const { conversationId, otherId } of counterparts) {
      // Tell the other person I'm here (only on my first connection), and tell me about them.
      if (mine.length === 1) {
        this.server.to(userRoom(otherId)).emit('presence', { conversationId, online: true });
      }
      const theirs = await this.server.in(userRoom(otherId)).fetchSockets();
      socket.emit('presence', { conversationId, online: theirs.length > 0 });
    }
  }

  async handleDisconnect(socket: AppSocket) {
    const { userId } = socket.data ?? {};
    if (!userId) return;
    try {
      const remaining = await this.server.in(userRoom(userId)).fetchSockets();
      if (remaining.length > 0) return;
      for (const { conversationId, otherId } of await this.openCounterparts(userId)) {
        this.server.to(userRoom(otherId)).emit('presence', { conversationId, online: false });
        this.server.to(userRoom(otherId)).emit('typing', { conversationId, typing: false });
      }
    } catch (e) {
      this.logger.warn({ err: (e as Error).name }, 'Presence update failed');
    }
  }

  /**
   * Relays "typing" to the other member only. Invalid, unauthorised or too-frequent signals are
   * dropped silently, so the socket cannot be used to probe which conversations exist.
   */
  @SubscribeMessage('typing')
  async typing(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown) {
    const b = body as Partial<TypingSignal> | null;
    if (!b || typeof b.conversationId !== 'string' || !UUID.test(b.conversationId)) return;
    if (typeof b.typing !== 'boolean') return;
    const { userId } = socket.data;

    const seen = this.lastTyping.get(socket) ?? new Map<string, number>();
    this.lastTyping.set(socket, seen);
    const now = Date.now();
    if (b.typing && now - (seen.get(b.conversationId) ?? 0) < TYPING_MIN_INTERVAL_MS) return;
    seen.set(b.conversationId, now);

    const c = await this.prisma.conversation.findFirst({
      where: { id: b.conversationId, status: 'OPEN', members: { some: { userId } } },
      select: { members: { select: { userId: true, user: { select: { status: true } } } } },
    });
    const other = c?.members.find((m) => m.userId !== userId);
    if (!other || other.user.status !== 'ACTIVE') return;
    // Typing is part of messaging: only someone who may send can signal it.
    if (b.typing && !(await this.consent.isActive(this.prisma, userId, 'MESSAGING'))) return;
    this.server
      .to(userRoom(other.userId))
      .emit('typing', { conversationId: b.conversationId, typing: b.typing });
  }

  private async openCounterparts(userId: string) {
    const rows = await this.prisma.conversation.findMany({
      where: { status: 'OPEN', members: { some: { userId } } },
      select: {
        id: true,
        members: { select: { userId: true, user: { select: { status: true } } } },
      },
    });
    const out: { conversationId: string; otherId: string }[] = [];
    for (const c of rows) {
      const other = c.members.find((m) => m.userId !== userId);
      if (other && other.user.status === 'ACTIVE') {
        out.push({ conversationId: c.id, otherId: other.userId });
      }
    }
    return out;
  }
}
