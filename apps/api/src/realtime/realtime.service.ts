import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { Server } from 'socket.io';
import type Redis from 'ioredis';
import type { ClientToServerEvents, RealtimeTicket, ServerToClientEvents } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';

export interface SocketData {
  userId: string;
  sessionId: string;
}
export type RealtimeServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export const userRoom = (userId: string) => `user:${userId}`;
export const sessionRoom = (sessionId: string) => `session:${sessionId}`;

/**
 * Real-time signals (ADR 0017). Other modules call this after their transaction commits; every
 * method is best-effort and never throws, because a missed signal only delays the UI — access is
 * always enforced by the REST API the client then calls.
 */
@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeService.name);
  private server?: RealtimeServer;
  /** Shared store for single-use tickets when running several API instances. */
  private redis?: Redis;
  private readonly usedTickets = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  attach(server: RealtimeServer, redis?: Redis) {
    this.server = server;
    this.redis = redis;
  }

  get io(): RealtimeServer | undefined {
    return this.server;
  }

  /**
   * Whether the person has a live connection on any instance (the Redis adapter makes this
   * cluster-wide). Without a server attached (a CLI or a worker-only process) the answer is false.
   */
  async isOnline(userId: string): Promise<boolean> {
    if (!this.server) return false;
    try {
      return (await this.server.in(userRoom(userId)).fetchSockets()).length > 0;
    } catch {
      return false;
    }
  }

  onModuleDestroy() {
    this.usedTickets.clear();
  }

  // ─── Connection tickets ───────────────────────────────────────────────────

  /** A short-lived, encrypted, single-use ticket bound to this session. */
  issueTicket(sessionId: string): RealtimeTicket {
    const exp = Date.now() + this.config.realtime.ticketSeconds * 1000;
    const nonce = this.crypto.randomToken(16);
    return {
      ticket: this.crypto.encrypt(JSON.stringify({ s: sessionId, e: exp, n: nonce })),
      expiresAt: new Date(exp).toISOString(),
    };
  }

  /** Returns the session id for a valid, unexpired, unused ticket; null otherwise. */
  async redeemTicket(ticket: unknown): Promise<string | null> {
    if (typeof ticket !== 'string' || ticket.length > 512) return null;
    let parsed: { s?: unknown; e?: unknown };
    try {
      parsed = JSON.parse(this.crypto.decrypt(ticket)) as { s?: unknown; e?: unknown };
    } catch {
      return null;
    }
    const { s, e } = parsed;
    if (typeof s !== 'string' || typeof e !== 'number' || e <= Date.now()) return null;
    const key = this.crypto.sha256(ticket);
    const ttl = e - Date.now();
    if (this.redis) {
      const ok = await this.redis
        .set(`alarina:realtime:ticket:${key}`, '1', 'PX', ttl, 'NX')
        .catch(() => null);
      if (ok !== 'OK') return null;
    } else {
      const now = Date.now();
      for (const [k, exp] of this.usedTickets) if (exp <= now) this.usedTickets.delete(k);
      if (this.usedTickets.has(key)) return null;
      this.usedTickets.set(key, e);
    }
    return s;
  }

  // ─── Signals ──────────────────────────────────────────────────────────────

  /** Both members: a new message to fetch. */
  messageSent(conversationId: string, memberIds: string[]) {
    this.safely(() => {
      for (const id of memberIds)
        this.server?.to(userRoom(id)).emit('message:new', { conversationId });
    });
  }

  /** Messages changed in place (deleted, reacted to, opened, disappeared): members refetch (ADR 0052). */
  messagesChanged(conversationId: string, memberIds: string[]) {
    this.safely(() => {
      for (const id of memberIds) this.server?.to(userRoom(id)).emit('messages:changed', { conversationId });
    });
  }

  /** The other member: you've read their messages (for read ticks). */
  messagesRead(conversationId: string, otherId: string) {
    this.safely(() => {
      this.server?.to(userRoom(otherId)).emit('conversation:read', { conversationId });
    });
  }

  /** Something about an introduction's conversation changed (opened, ended, blocked). */
  async proposalChanged(proposalId: string) {
    await this.safelyAsync(async () => {
      if (!this.server) return;
      const c = await this.prisma.conversation.findUnique({
        where: { proposalId },
        select: { id: true, status: true, members: { select: { userId: true } } },
      });
      if (c)
        this.conversationChanged(
          c.id,
          c.members.map((m) => m.userId),
          c.status === 'OPEN',
        );
    });
  }

  /** Every conversation a person is in changed (suspension, account deletion). */
  async userConversationsChanged(userId: string) {
    await this.safelyAsync(async () => {
      if (!this.server) return;
      const rows = await this.prisma.conversation.findMany({
        where: { members: { some: { userId } } },
        select: { id: true, status: true, members: { select: { userId: true } } },
      });
      for (const c of rows) {
        this.conversationChanged(
          c.id,
          c.members.map((m) => m.userId),
          c.status === 'OPEN',
        );
      }
    });
  }

  private conversationChanged(conversationId: string, memberIds: string[], open: boolean) {
    for (const id of memberIds) {
      const to = this.server!.to(userRoom(id));
      to.emit('conversation:changed', { conversationId });
      // A closed conversation stops sharing presence and typing straight away.
      if (!open) {
        to.emit('presence', { conversationId, online: false });
        to.emit('typing', { conversationId, typing: false });
      }
    }
  }

  // ─── Disconnects ──────────────────────────────────────────────────────────

  disconnectSession(sessionId: string) {
    this.safely(() => {
      const room = this.server?.in(sessionRoom(sessionId));
      room?.emit('session:ended');
      room?.disconnectSockets(true);
    });
  }

  disconnectUser(userId: string) {
    this.safely(() => {
      const room = this.server?.in(userRoom(userId));
      room?.emit('session:ended');
      room?.disconnectSockets(true);
    });
  }

  private safely(fn: () => void) {
    try {
      fn();
    } catch (e) {
      this.logger.warn({ err: (e as Error).name }, 'Realtime signal failed');
    }
  }

  private async safelyAsync(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (e) {
      this.logger.warn({ err: (e as Error).name }, 'Realtime signal failed');
    }
  }
}
