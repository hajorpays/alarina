import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { APP_CONFIG, type AppConfig } from '../config/env';
import type { Db } from '../prisma/prisma.service';
import type { ScreenReply } from './photo-screen.worker';

/** A check that takes longer than this lets the photo through unflagged (it never blocks sending). */
const TIMEOUT_MS = 5000;
/** This many flagged photos from one person in REPEAT_DAYS raises a flag for the safety team. */
export const REPEAT_COUNT = 3;
const REPEAT_DAYS = 30;
/** Frames taken from a video, spread across its length. */
const VIDEO_FRAMES = 4;
/** Taking the frames: longer than this and the video goes through unchecked. */
const FFMPEG_TIMEOUT_MS = 10_000;
const FRAMES_MAX_BYTES = 2 * 1024 * 1024;

/** Splits ffmpeg's stream of JPEGs (image2pipe) into separate images. */
export function splitJpegs(buf: Buffer): Buffer[] {
  const out: Buffer[] = [];
  let start = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  while (start >= 0) {
    // In JPEG data every 0xFF byte is followed by 0x00, so FF D9 only ever ends an image.
    const end = buf.indexOf(Buffer.from([0xff, 0xd9]), start + 3);
    if (end < 0) break;
    out.push(buf.subarray(start, end + 2));
    start = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]), end + 2);
  }
  return out;
}

/**
 * Sexual content: explicit (porn, hentai) at even odds, or very likely "sexy". Tuned to blur and
 * warn, never to block a chat photo outright, so a false alarm costs a tap.
 */
export function looksSexual(scores: Record<string, number>): boolean {
  return (scores.Porn ?? 0) + (scores.Hentai ?? 0) >= 0.5 || (scores.Sexy ?? 0) >= 0.8;
}

/**
 * Our own photo check (ADR 0058): an open-source model on our own server, so photos are never
 * sent to anyone else. Chat photos it flags arrive blurred; profile photos it flags are refused;
 * someone who keeps sending flagged photos raises a flag for the safety team (never the photos).
 * Off in tests (PHOTO_SCREENING=off); a check that fails or is slow lets the photo through.
 */
@Injectable()
export class PhotoScreenService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('PhotoScreen');
  private worker: Worker | null = null;
  private next = 1;
  private readonly waiting = new Map<number, (scores: Record<string, number> | null) => void>();
  /** Test hook: decide without the model. */
  classifier: ((jpeg: Buffer) => Promise<Record<string, number> | null>) | null = null;
  /** Test hook: frames without ffmpeg. */
  frameGrabber: ((mp4: Buffer, durationMs: number) => Promise<Buffer[]>) | null = null;
  private ffmpegMissing = false;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  onModuleInit() {
    if (!this.config.safety.photoScreening) return;
    // The compiled worker sits next to this file (dist). Running from TypeScript sources (tests),
    // there's no compiled worker: the check stays off unless a classifier is set.
    const file = join(__dirname, 'photo-screen.worker.js');
    if (!existsSync(file)) return;
    this.worker = new Worker(file);
    this.worker.unref();
    this.worker.on('message', (msg: ScreenReply) => {
      if ('ready' in msg) return this.log.log('Photo check ready');
      const done = this.waiting.get(msg.id);
      this.waiting.delete(msg.id);
      done?.('scores' in msg ? msg.scores : null);
    });
    this.worker.on('error', (e) => {
      this.log.warn(`Photo check stopped: ${e.name}`);
      this.worker = null;
    });
  }

  async onModuleDestroy() {
    await this.worker?.terminate();
  }

  /** True when the photo looks sexual; false when not, or when it couldn't be checked in time. */
  async sexual(jpeg: Buffer): Promise<boolean> {
    const scores = this.classifier ? await this.classifier(jpeg) : await this.ask(jpeg);
    return !!scores && looksSexual(scores);
  }

  /**
   * A video: a few frames spread across it (ffmpeg, on our own server), each through the same
   * check. Any frame that looks sexual flags the whole video. Fails open like photos.
   */
  async sexualVideo(mp4: Buffer, durationMs: number): Promise<boolean> {
    if (!this.worker && !this.classifier) return false;
    const frames = await (this.frameGrabber ?? ((v, d) => this.frames(v, d)))(mp4, durationMs).catch(() => [] as Buffer[]);
    for (const frame of frames) if (await this.sexual(frame)) return true;
    return false;
  }

  private async frames(mp4: Buffer, durationMs: number): Promise<Buffer[]> {
    if (this.ffmpegMissing) return [];
    // ffmpeg needs to seek, so the video goes in a private temporary folder, removed straight after.
    const dir = await mkdtemp(join(tmpdir(), 'alarina-v-'));
    try {
      const file = join(dir, 'v.mp4');
      await writeFile(file, mp4, { mode: 0o600 });
      const fps = VIDEO_FRAMES / Math.max(1, durationMs / 1000);
      const out = await new Promise<Buffer>((resolve, reject) => {
        const ff = spawn(
          'ffmpeg',
          ['-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file', '-i', file, '-an', '-vf', `fps=${fps.toFixed(4)},scale=224:224`, '-frames:v', String(VIDEO_FRAMES), '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '4', 'pipe:1'],
          { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
        );
        const chunks: Buffer[] = [];
        let size = 0;
        const timer = setTimeout(() => ff.kill('SIGKILL'), FFMPEG_TIMEOUT_MS);
        ff.stdout.on('data', (c: Buffer) => {
          size += c.length;
          if (size > FRAMES_MAX_BYTES) ff.kill('SIGKILL');
          else chunks.push(c);
        });
        ff.on('error', (e: NodeJS.ErrnoException) => {
          clearTimeout(timer);
          if (e.code === 'ENOENT') {
            this.ffmpegMissing = true;
            this.log.warn('ffmpeg is not installed: videos are not checked');
          }
          reject(e);
        });
        ff.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0) resolve(Buffer.concat(chunks));
          else reject(new Error('ffmpeg failed'));
        });
      });
      return splitJpegs(out).slice(0, VIDEO_FRAMES);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  private ask(jpeg: Buffer): Promise<Record<string, number> | null> {
    const worker = this.worker;
    if (!worker) return Promise.resolve(null);
    const id = this.next++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        resolve(null);
      }, TIMEOUT_MS);
      this.waiting.set(id, (s) => {
        clearTimeout(timer);
        resolve(s);
      });
      worker.postMessage({ id, jpeg: new Uint8Array(jpeg) });
    });
  }

  /**
   * After a flagged chat photo: once someone has sent REPEAT_COUNT in REPEAT_DAYS, the safety team
   * gets a flag (one open flag per person at a time). Counts only; the photos stay in the chats.
   */
  async noteFlagged(db: Db, senderId: string): Promise<void> {
    const since = new Date(Date.now() - REPEAT_DAYS * 86_400_000);
    const count = await db.messageMedia.count({ where: { sensitive: true, createdAt: { gt: since }, message: { senderId } } });
    if (count < REPEAT_COUNT) return;
    const open = await db.safetyFlag.count({ where: { subjectUserId: senderId, kind: 'SENSITIVE_PHOTOS', resolvedAt: null } });
    if (!open) await db.safetyFlag.create({ data: { subjectUserId: senderId, kind: 'SENSITIVE_PHOTOS', count } });
  }
}
