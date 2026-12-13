import { HttpStatus, Injectable } from '@nestjs/common';
import type { MessageKind } from '@prisma/client';
import {
  DELETE_FOR_EVERYONE_HOURS,
  DISAPPEAR_AFTER_VIEWING,
  DISAPPEAR_OPTIONS,
  EDIT_MESSAGE_MINUTES,
  MAX_MESSAGE_LENGTH,
  MEDIA_LIMITS,
  MESSAGE_REACTIONS,
  REPLAY_WINDOW_SECONDS,
  STICKERS,
  VIEW_ONCE_EXPIRY_DAYS,
  VIEW_ONCE_WINDOW_SECONDS,
  type ConversationPrefs,
  type MediaKind,
  type MessageView,
  type StarredMessage,
} from '@alarina/shared';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { CryptoService } from '../crypto/crypto.service';
import { InvalidJpegError, sanitiseJpeg } from '../participants/jpeg';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { cleanMessage, conversationState, ConversationsService, MESSAGE_PARTS, MUTED_FOREVER, PHOTOS_BY_AGREEMENT, SENDABLE } from './conversations.service';
import { PhotoScreenService } from '../safety/photo-screen.service';
import { InvalidMp4Error, sanitiseMp4 } from './mp4';

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const gone = () => new AppError(HttpStatus.GONE, 'MEDIA_GONE', 'This has already been opened, or it has expired.');
const invalid = (message: string) => new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', message);
const WINDOW_MS = VIEW_ONCE_WINDOW_SECONDS * 1000;
const REPLAY_MS = REPLAY_WINDOW_SECONDS * 1000;
const closedChat = () => new AppError(HttpStatus.CONFLICT, 'CONVERSATION_CLOSED', 'This conversation has ended.');
/** Lets a phone's clock or encoder round a little past the limit. */
const DURATION_SLACK_MS = 1500;
/** One "took a screenshot" notice per person per chat in this time. */
const SCREENSHOT_GAP_MS = 10_000;
const MAX_BATCH = 100;

/**
 * The rich side of chats (ADR 0052): photos, videos and voice notes, view-once opening, screenshot
 * notices, delete for me / for everyone, stars, reactions, disappearing messages, archive,
 * favourites and clearing a chat. Every call starts from conversation membership, as reading does,
 * so nobody outside a chat reaches anything in it.
 */
@Injectable()
export class ChatActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimeService,
    private readonly screen: PhotoScreenService,
  ) {}

  private memberIds(c: { members: { userId: string }[] }) {
    return c.members.map((m) => m.userId);
  }

  // ─── Media ────────────────────────────────────────────────────────────────

  /** Checks the upload and strips its metadata. Never trusts the client's size, type or length. */
  private prepare(kind: MediaKind, mime: string, body: unknown) {
    const limits = MEDIA_LIMITS[kind];
    if (!(limits.types as readonly string[]).includes(mime)) throw invalid('That file type isn’t supported here.');
    if (!Buffer.isBuffer(body) || body.length === 0) throw invalid('Nothing was uploaded.');
    if (body.length > limits.bytes) throw invalid('That file is too large.');
    if (kind === 'PHOTO') {
      try {
        const img = sanitiseJpeg(body);
        if (Math.min(img.width, img.height) < 64 || Math.max(img.width, img.height) > 8000) throw invalid('That photo can’t be sent.');
        return { data: img.data, width: img.width, height: img.height, durationMs: null };
      } catch (e) {
        if (e instanceof InvalidJpegError) throw invalid('That doesn’t look like a photo.');
        throw e;
      }
    }
    let info;
    const copy = Buffer.from(body);
    try {
      info = sanitiseMp4(copy);
    } catch (e) {
      if (e instanceof InvalidMp4Error) throw invalid(kind === 'VIDEO' ? 'That doesn’t look like a video.' : 'That doesn’t look like a voice note.');
      throw e;
    }
    const max = ('seconds' in limits ? limits.seconds : 0) * 1000 + DURATION_SLACK_MS;
    if (info.durationMs > max) throw invalid(kind === 'VIDEO' ? 'Videos can be up to a minute long.' : 'Voice notes can be up to 5 minutes long.');
    if (kind === 'VIDEO' && !info.video) throw invalid('That doesn’t look like a video.');
    if (kind === 'VOICE' && (info.video || !info.audio)) throw invalid('That doesn’t look like a voice note.');
    return { data: copy, width: null, height: null, durationMs: info.durationMs };
  }

  /**
   * Sends a photo, video or voice note. Photos and videos are view-once in dating chats, always;
   * friends and check-ins may keep them in the chat. Voice notes stay, like text.
   */
  async sendMedia(
    userId: string,
    conversationId: string,
    kind: MediaKind,
    mime: string,
    body: unknown,
    opts: { viewOnce?: boolean; replyToId?: string | null } = {},
  ): Promise<MessageView> {
    // Membership first: someone outside the chat learns nothing, not even whether the file was fine.
    await this.conversations.membership(this.prisma, userId, conversationId);
    const file = this.prepare(kind, mime, body);
    // Our own check (ADR 0058): a photo or video that looks sexual arrives blurred, with a warning.
    const sensitive =
      kind === 'PHOTO' ? await this.screen.sexual(file.data) : kind === 'VIDEO' ? await this.screen.sexualVideo(file.data, file.durationMs ?? 0) : false;
    const sealed = this.crypto.encryptBytes(file.data);
    const out = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, to } = await this.conversations.sendGuard(tx, userId, conversationId);
      const me = c.members.find((m) => m.userId === userId)!;
      // Match and circle chats: photos and videos only once both have said yes (voice notes are fine).
      if (kind !== 'VOICE' && PHOTOS_BY_AGREEMENT.includes(c.kind) && !c.members.every((m) => m.photosOk)) {
        throw new AppError(HttpStatus.CONFLICT, 'PHOTOS_NOT_AGREED', 'Photos and videos open up once you both agree to share them.');
      }
      const replyToId = await this.conversations.replyTarget(tx, userId, c.id, me.clearedAt, opts.replyToId);
      const viewOnce = kind === 'VOICE' ? false : c.kind === 'MATCH' ? true : opts.viewOnce !== false;
      const m = await this.conversations.write(tx, c, userId, to, { kind, replyToId, viewOnce });
      await tx.messageMedia.create({
        data: { messageId: m.id, mime: kind === 'PHOTO' ? 'image/jpeg' : mime, sizeBytes: file.data.length, width: file.width, height: file.height, durationMs: file.durationMs, data: new Uint8Array(sealed), sensitive },
      });
      const full = await tx.message.findUniqueOrThrow({ where: { id: m.id }, include: MESSAGE_PARTS(userId) });
      return { m: full, members: [userId, ...to] };
    });
    this.realtime.messageSent(conversationId, out.members);
    if (sensitive) await this.screen.noteFlagged(this.prisma, userId);
    return this.conversations.toView(out.m, userId);
  }

  /**
   * The bytes of a photo, video or voice note. View-once: the sender can't reopen it, and each
   * recipient gets one look (a short window, so a video can buffer), then it's gone.
   */
  async media(userId: string, conversationId: string, messageId: string): Promise<{ data: Buffer; mime: string }> {
    const { c, me } = await this.conversations.membership(this.prisma, userId, conversationId);
    if (conversationState(c) === 'UNAVAILABLE') throw notFound();
    const m = await this.prisma.message.findFirst({
      where: { id: messageId, ...this.conversations.visibleTo(userId, c.id, me.clearedAt) },
      include: { media: true, opens: { where: { userId } } },
    });
    if (!m?.media) throw notFound();
    if (m.deletedAt || !m.media.data) throw gone();
    if (m.viewOnce) {
      if (m.senderId === userId) throw gone();
      const open = m.opens[0];
      const now = Date.now();
      if (open && (open.closedAt || now - open.openedAt.getTime() > WINDOW_MS)) {
        // The one replay (ADR 0057): soon after your look ended, if you haven't used it.
        const ended = open.closedAt?.getTime() ?? open.openedAt.getTime() + WINDOW_MS;
        if (open.replayedAt || now - ended > REPLAY_MS) throw gone();
        await this.prisma.messageOpen.update({
          where: { messageId_userId: { messageId: m.id, userId } },
          data: { replayedAt: new Date(now), openedAt: new Date(now), closedAt: null },
        });
        this.realtime.messagesChanged(c.id, this.memberIds(c));
      } else if (!open) {
        await this.prisma.messageOpen.createMany({ data: [{ messageId: m.id, userId }], skipDuplicates: true });
        this.realtime.messagesChanged(c.id, this.memberIds(c));
      }
    }
    return { data: this.crypto.decryptBytes(Buffer.from(m.media.data)), mime: m.media.mime };
  }

  /** Closing a view-once item ends your look. Once everyone has looked, the bytes are deleted. */
  async closeMedia(userId: string, conversationId: string, messageId: string): Promise<void> {
    const { c } = await this.conversations.membership(this.prisma, userId, conversationId);
    const m = await this.prisma.message.findFirst({ where: { id: messageId, conversationId: c.id }, select: { id: true, viewOnce: true, senderId: true } });
    if (!m) throw notFound();
    if (!m.viewOnce || m.senderId === userId) return;
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `message:${m.id}`);
      await tx.messageOpen.upsert({
        where: { messageId_userId: { messageId: m.id, userId } },
        create: { messageId: m.id, userId, closedAt: new Date() },
        update: { closedAt: new Date() },
      });
      await this.purgeIfSeen(tx, m.id);
    });
    this.realtime.messagesChanged(c.id, this.memberIds(c));
  }

  /** Deletes a view-once item's bytes when every recipient has had their look. */
  private async purgeIfSeen(tx: Db, messageId: string): Promise<boolean> {
    const m = await tx.message.findUnique({
      where: { id: messageId },
      select: { senderId: true, conversation: { select: { members: { select: { userId: true } } } }, opens: true, media: { select: { purgedAt: true } } },
    });
    if (!m?.media || m.media.purgedAt) return false;
    const cutoff = Date.now() - WINDOW_MS;
    const recipients = m.conversation.members.filter((x) => x.userId !== m.senderId);
    // Each recipient has looked, and either replayed or let the replay window pass (ADR 0057).
    const done = recipients.every((r) => {
      const o = m.opens.find((x) => x.userId === r.userId);
      if (!o || !(o.closedAt || o.openedAt.getTime() < cutoff)) return false;
      const ended = o.closedAt?.getTime() ?? o.openedAt.getTime() + WINDOW_MS;
      return !!o.replayedAt || Date.now() - ended > REPLAY_MS;
    });
    if (!done) return false;
    await tx.messageMedia.update({ where: { messageId }, data: { data: null, purgedAt: new Date() } });
    return true;
  }

  // ─── Screenshots ──────────────────────────────────────────────────────────

  /**
   * "X took a screenshot", posted in the chat for everyone in it (ADR 0052). The app sends this
   * when the phone reports a screenshot in a chat; view-once items also block capture outright.
   */
  async screenshot(userId: string, conversationId: string): Promise<void> {
    const out = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c } = await this.conversations.membership(tx, userId, conversationId);
      if (conversationState(c) !== 'OPEN') return null;
      const recent = await tx.message.count({
        where: { conversationId: c.id, senderId: userId, kind: 'SCREENSHOT', createdAt: { gt: new Date(Date.now() - SCREENSHOT_GAP_MS) } },
      });
      if (recent) return null;
      const to = c.members.filter((m) => m.userId !== userId && m.user.status === 'ACTIVE').map((m) => m.userId);
      await this.conversations.write(tx, c, userId, to, { kind: 'SCREENSHOT' });
      return [userId, ...to];
    });
    if (out) this.realtime.messageSent(conversationId, out);
  }

  // ─── Delete, star, react ──────────────────────────────────────────────────

  private ids(ids: string[]) {
    const unique = [...new Set(ids)];
    if (!unique.length || unique.length > MAX_BATCH) throw invalid(`Choose between 1 and ${MAX_BATCH} messages.`);
    return unique;
  }

  /**
   * Delete for me: gone from your view only. Delete for everyone: your own messages, within
   * DELETE_FOR_EVERYONE_HOURS; the text and media are wiped and "This message was deleted" shows.
   * A copy already attached to a safety report is the report's own and stays (ADRs 0016, 0052).
   */
  async remove(userId: string, conversationId: string, rawIds: string[], forEveryone: boolean): Promise<void> {
    const ids = this.ids(rawIds);
    const members = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, me } = await this.conversations.membership(tx, userId, conversationId);
      const rows = await tx.message.findMany({
        where: { id: { in: ids }, ...this.conversations.visibleTo(userId, c.id, me.clearedAt) },
        select: { id: true, senderId: true, kind: true, deletedAt: true, createdAt: true },
      });
      if (rows.length !== ids.length) throw notFound();
      if (!forEveryone) {
        await tx.messageHide.createMany({ data: ids.map((messageId) => ({ messageId, userId })), skipDuplicates: true });
        await tx.messageStar.deleteMany({ where: { userId, messageId: { in: ids } } });
        return null;
      }
      const cutoff = Date.now() - DELETE_FOR_EVERYONE_HOURS * 3_600_000;
      if (conversationState(c) === 'UNAVAILABLE' || rows.some((r) => r.senderId !== userId || r.deletedAt || !SENDABLE.includes(r.kind) || r.createdAt.getTime() < cutoff)) {
        throw new AppError(
          HttpStatus.CONFLICT,
          'CANNOT_DELETE_FOR_EVERYONE',
          `You can delete your own messages for everyone within ${DELETE_FOR_EVERYONE_HOURS} hours of sending.`,
        );
      }
      const now = new Date();
      await tx.message.updateMany({ where: { id: { in: ids } }, data: { deletedAt: now, bodyEncrypted: this.crypto.encrypt('') } });
      await tx.messageMedia.updateMany({ where: { messageId: { in: ids } }, data: { data: null, purgedAt: now } });
      await tx.messageReaction.deleteMany({ where: { messageId: { in: ids } } });
      await tx.messageStar.deleteMany({ where: { messageId: { in: ids } } });
      return this.memberIds(c);
    });
    if (members) this.realtime.messagesChanged(conversationId, members);
  }

  async star(userId: string, conversationId: string, rawIds: string[], starred: boolean): Promise<void> {
    const ids = this.ids(rawIds);
    const { c, me } = await this.conversations.membership(this.prisma, userId, conversationId);
    const rows = await this.prisma.message.findMany({
      where: { id: { in: ids }, deletedAt: null, kind: { in: SENDABLE }, ...this.conversations.visibleTo(userId, c.id, me.clearedAt) },
      select: { id: true },
    });
    if (rows.length !== ids.length) throw notFound();
    if (starred) await this.prisma.messageStar.createMany({ data: ids.map((messageId) => ({ messageId, userId })), skipDuplicates: true });
    else await this.prisma.messageStar.deleteMany({ where: { userId, messageId: { in: ids } } });
  }

  /** One reaction per person per message, from MESSAGE_REACTIONS; null takes yours away. */
  async react(userId: string, conversationId: string, messageId: string, emoji: string | null): Promise<void> {
    if (emoji !== null && !(MESSAGE_REACTIONS as readonly string[]).includes(emoji)) throw invalid('Choose one of the reactions.');
    const { c, me } = await this.conversations.membership(this.prisma, userId, conversationId);
    if (conversationState(c) !== 'OPEN') throw notFound();
    const m = await this.prisma.message.findFirst({
      where: { id: messageId, deletedAt: null, kind: { in: SENDABLE }, ...this.conversations.visibleTo(userId, c.id, me.clearedAt) },
      select: { id: true },
    });
    if (!m) throw notFound();
    if (emoji === null) await this.prisma.messageReaction.deleteMany({ where: { messageId, userId } });
    else
      await this.prisma.messageReaction.upsert({
        where: { messageId_userId: { messageId, userId } },
        create: { messageId, userId, emoji },
        update: { emoji, createdAt: new Date() },
      });
    this.realtime.messagesChanged(c.id, this.memberIds(c));
  }

  // ─── Chat settings ────────────────────────────────────────────────────────

  /** Disappearing messages for everyone in the chat; anyone in it can change it, and all see who did. */
  async setTimer(userId: string, conversationId: string, seconds: number): Promise<void> {
    if (!(DISAPPEAR_OPTIONS as readonly number[]).includes(seconds)) throw invalid('Choose after viewing, off, 24 hours or 7 days.');
    const out = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, to } = await this.conversations.sendGuard(tx, userId, conversationId);
      if ((c.disappearSeconds ?? 0) === seconds) return null;
      const updated = await tx.conversation.update({ where: { id: c.id }, data: { disappearSeconds: seconds || null } });
      // The notice itself follows the new setting.
      await this.conversations.write(tx, { ...c, disappearSeconds: updated.disappearSeconds }, userId, to, { kind: 'TIMER', text: String(seconds), notify: false });
      return [userId, ...to];
    });
    if (out) this.realtime.messageSent(conversationId, out);
  }

  /** Archive, favourites and mute: your own list only. */
  async setPrefs(userId: string, conversationId: string, prefs: ConversationPrefs): Promise<void> {
    const { me } = await this.conversations.membership(this.prisma, userId, conversationId);
    const now = Date.now();
    const mutedUntil =
      prefs.mute === undefined ? undefined
      : prefs.mute === 'OFF' ? null
      : prefs.mute === 'HOURS_8' ? new Date(now + 8 * 3_600_000)
      : prefs.mute === 'WEEK' ? new Date(now + 7 * 86_400_000)
      : MUTED_FOREVER;
    await this.prisma.conversationMember.update({
      where: { id: me.id },
      data: {
        ...(prefs.archived === undefined ? {} : { archived: prefs.archived }),
        ...(prefs.favourite === undefined ? {} : { favourite: prefs.favourite }),
        ...(mutedUntil === undefined ? {} : { mutedUntil }),
      },
    });
  }

  /**
   * Your yes (or no) to photos and videos in a match or circle chat. They unlock once everyone in
   * it has said yes; either can take theirs back at any time.
   */
  async setPhotos(userId: string, conversationId: string, allow: boolean): Promise<void> {
    const { c, me } = await this.conversations.membership(this.prisma, userId, conversationId);
    if (!PHOTOS_BY_AGREEMENT.includes(c.kind) || conversationState(c) !== 'OPEN') throw notFound();
    await this.prisma.conversationMember.update({ where: { id: me.id }, data: { photosOk: allow } });
    this.realtime.messagesChanged(c.id, this.memberIds(c));
  }

  // ─── Snap-style chat (ADR 0057) ───────────────────────────────────────────

  /** Change your own text within EDIT_MESSAGE_MINUTES; it then shows "Edited". */
  async edit(userId: string, conversationId: string, messageId: string, raw: string): Promise<MessageView> {
    const text = cleanMessage(raw);
    if (!text || text.length > MAX_MESSAGE_LENGTH) throw invalid(`Messages can be up to ${MAX_MESSAGE_LENGTH} characters.`);
    const out = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, me } = await this.conversations.membership(tx, userId, conversationId);
      if (conversationState(c) !== 'OPEN') throw closedChat();
      const m = await tx.message.findFirst({
        where: { id: messageId, senderId: userId, kind: 'TEXT', deletedAt: null, ...this.conversations.visibleTo(userId, c.id, me.clearedAt) },
        select: { id: true, createdAt: true },
      });
      if (!m) throw notFound();
      if (Date.now() - m.createdAt.getTime() > EDIT_MESSAGE_MINUTES * 60_000) {
        throw new AppError(HttpStatus.CONFLICT, 'EDIT_WINDOW_PASSED', `You can edit a message for ${EDIT_MESSAGE_MINUTES} minutes after sending it.`);
      }
      const updated = await tx.message.update({ where: { id: m.id }, data: { bodyEncrypted: this.crypto.encrypt(text), editedAt: new Date() }, include: MESSAGE_PARTS(userId) });
      return { m: updated, members: this.memberIds(c) };
    });
    this.realtime.messagesChanged(conversationId, out.members);
    return this.conversations.toView(out.m, userId);
  }

  /**
   * Save a message in the chat: it stays whatever the disappearing setting, for everyone in it,
   * until someone unsaves it (then the setting applies again). Not view-once items or notices.
   */
  async save(userId: string, conversationId: string, messageId: string, saved: boolean): Promise<void> {
    const members = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, me } = await this.conversations.membership(tx, userId, conversationId);
      if (conversationState(c) === 'UNAVAILABLE') throw notFound();
      const m = await tx.message.findFirst({
        where: { id: messageId, deletedAt: null, viewOnce: false, kind: { in: SENDABLE }, ...this.conversations.visibleTo(userId, c.id, me.clearedAt) },
        select: { id: true },
      });
      if (!m) throw notFound();
      const seconds = c.disappearSeconds ?? 0;
      await tx.message.update({
        where: { id: m.id },
        data: saved
          ? { savedAt: new Date(), expiresAt: null }
          : { savedAt: null, expiresAt: seconds > 0 ? new Date(Date.now() + seconds * 1000) : null },
      });
      return this.memberIds(c);
    });
    this.realtime.messagesChanged(conversationId, members);
  }

  /**
   * You've left the chat screen. With "after viewing" on, messages everyone has seen are deleted
   * once everyone has left the chat since (unless saved), like Snapchat. View-once items go once
   * everyone has opened them.
   */
  async away(userId: string, conversationId: string): Promise<void> {
    const changed = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, me } = await this.conversations.membership(tx, userId, conversationId);
      const now = new Date();
      await tx.conversationMember.update({ where: { id: me.id }, data: { leftAt: now } });
      if (c.disappearSeconds !== DISAPPEAR_AFTER_VIEWING) return null;
      const members = await tx.conversationMember.findMany({ where: { conversationId: c.id }, select: { userId: true, lastReadAt: true, leftAt: true } });
      const candidates = await tx.message.findMany({
        where: { conversationId: c.id, savedAt: null, deletedAt: null, expiresAt: null, kind: { in: SENDABLE } },
        select: { id: true, senderId: true, createdAt: true, viewOnce: true, media: { select: { purgedAt: true } } },
        take: 2000,
      });
      const ids = candidates
        .filter((m) => (m.viewOnce ? !!m.media?.purgedAt : true))
        .filter((m) =>
          members.every((x) => !!x.leftAt && x.leftAt >= m.createdAt && (x.userId === m.senderId || (!!x.lastReadAt && x.lastReadAt >= m.createdAt))),
        )
        .map((m) => m.id);
      if (!ids.length) return null;
      await tx.message.updateMany({ where: { id: { in: ids } }, data: { expiresAt: now } });
      return members.map((m) => m.userId);
    });
    if (changed) this.realtime.messagesChanged(conversationId, changed);
  }

  /** One of our own stickers. */
  async sticker(userId: string, conversationId: string, key: string, replyToId?: string | null): Promise<MessageView> {
    if (!(key in STICKERS)) throw invalid('Choose one of the stickers.');
    const out = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, to } = await this.conversations.sendGuard(tx, userId, conversationId);
      const me = c.members.find((m) => m.userId === userId)!;
      const reply = await this.conversations.replyTarget(tx, userId, c.id, me.clearedAt, replyToId);
      const m = await this.conversations.write(tx, c, userId, to, { kind: 'STICKER', text: key, replyToId: reply });
      return { m, members: [userId, ...to] };
    });
    this.realtime.messageSent(conversationId, out.members);
    return this.conversations.toView(out.m, userId);
  }

  /**
   * "Delete chat" for you: its messages are gone from your view and it leaves your list until
   * someone writes again. The other person keeps their copy, as on WhatsApp.
   */
  async clear(userId: string, rawIds: string[]): Promise<void> {
    const ids = [...new Set(rawIds)];
    if (!ids.length || ids.length > MAX_BATCH) throw invalid(`Choose between 1 and ${MAX_BATCH} chats.`);
    await this.prisma.$transaction(async (tx) => {
      const mine = await tx.conversationMember.findMany({ where: { userId, conversationId: { in: ids } }, select: { id: true, conversationId: true } });
      if (mine.length !== ids.length) throw notFound();
      await tx.conversationMember.updateMany({ where: { id: { in: mine.map((m) => m.id) } }, data: { clearedAt: new Date(), archived: false, favourite: false } });
      await tx.messageStar.deleteMany({ where: { userId, message: { conversationId: { in: ids } } } });
    });
  }

  /** Your starred messages, newest star first, from chats you can still see. */
  async starred(userId: string): Promise<StarredMessage[]> {
    const chats = new Map((await this.conversations.list(userId)).map((c) => [c.id, c]));
    const now = new Date();
    const stars = await this.prisma.messageStar.findMany({
      where: { userId, message: { deletedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }], hides: { none: { userId } } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { message: { include: { ...MESSAGE_PARTS(userId), conversation: { select: { members: { where: { userId }, select: { clearedAt: true } } } } } } },
    });
    const out: StarredMessage[] = [];
    for (const s of stars) {
      const chat = chats.get(s.message.conversationId);
      const cleared = s.message.conversation.members[0]?.clearedAt;
      if (!chat || chat.state === 'UNAVAILABLE' || (cleared && s.message.createdAt <= cleared)) continue;
      out.push({ conversationId: chat.id, name: chat.name, kind: chat.kind, message: this.conversations.toView(s.message, userId) });
    }
    return out;
  }

  // ─── Housekeeping (maintenance sweep) ─────────────────────────────────────

  /**
   * Deletes disappearing messages past their time, ends view-once looks left open, and deletes
   * view-once bytes once everyone has looked or after VIEW_ONCE_EXPIRY_DAYS unopened.
   */
  async sweep(now = new Date()): Promise<{ disappeared: number; mediaPurged: number }> {
    const expired = await this.prisma.message.findMany({ where: { expiresAt: { lte: now } }, select: { id: true, conversationId: true } });
    const { count: disappeared } = await this.prisma.message.deleteMany({ where: { id: { in: expired.map((m) => m.id) } } });
    await this.prisma.messageOpen.updateMany({ where: { closedAt: null, openedAt: { lt: new Date(now.getTime() - WINDOW_MS) } }, data: { closedAt: now } });
    let mediaPurged = 0;
    const pending = await this.prisma.message.findMany({
      where: { viewOnce: true, media: { is: { purgedAt: null } }, opens: { some: {} } },
      select: { id: true },
      take: 1000,
    });
    for (const m of pending) if (await this.prisma.$transaction((tx) => this.purgeIfSeen(tx, m.id))) mediaPurged++;
    const old = await this.prisma.messageMedia.updateMany({
      where: { purgedAt: null, message: { viewOnce: true }, createdAt: { lt: new Date(now.getTime() - VIEW_ONCE_EXPIRY_DAYS * 86_400_000) } },
      data: { data: null, purgedAt: now },
    });
    mediaPurged += old.count;
    const touched = new Set(expired.map((m) => m.conversationId));
    for (const id of touched) {
      const members = await this.prisma.conversationMember.findMany({ where: { conversationId: id }, select: { userId: true } });
      this.realtime.messagesChanged(id, members.map((m) => m.userId));
    }
    return { disappeared, mediaPurged };
  }
}

/** For DTO validation. */
export const MEDIA_KINDS: MediaKind[] = ['PHOTO', 'VIDEO', 'VOICE'];
export type { MessageKind };
