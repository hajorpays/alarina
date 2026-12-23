import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { APP_CONFIG, type AppConfig } from '../config/env';
import type { FaceReply, FoundFace } from './face-check.worker';

export type { FoundFace } from './face-check.worker';

/** Longer than this and the photo goes through unchecked (a slow check never blocks anyone). */
const TIMEOUT_MS = 12_000;
/** A face the model is at least this sure of counts. */
const MIN_SCORE = 0.6;
/** The face must be at least this wide, as a share of the photo's shorter side. */
const MIN_FACE_SHARE = 0.08;
/** Another face at least this big next to the largest one makes it a group photo. */
const SECOND_FACE_SHARE = 0.5;

export type FaceVerdict = 'ONE_FACE' | 'NO_FACE' | 'FACE_TOO_SMALL' | 'MORE_THAN_ONE_FACE';

/**
 * What a photo shows, from the faces found. `aspect` is width / height, so face widths can be
 * measured against the shorter side whatever the orientation.
 */
export function faceVerdict(faces: FoundFace[], aspect: number): FaceVerdict {
  const shortSide = (f: FoundFace) => (aspect >= 1 ? f.w * aspect : f.w);
  const sure = faces.filter((f) => f.score >= MIN_SCORE).sort((a, b) => b.w - a.w);
  const biggest = sure[0];
  if (!biggest) return 'NO_FACE';
  if (sure.filter((f) => f.w >= biggest.w * SECOND_FACE_SHARE).length > 1) return 'MORE_THAN_ONE_FACE';
  if (shortSide(biggest) < MIN_FACE_SHARE) return 'FACE_TOO_SMALL';
  return 'ONE_FACE';
}

/** What the member reads when a main photo doesn't show one clear face. */
export const FACE_MESSAGES: Record<Exclude<FaceVerdict, 'ONE_FACE'>, string> = {
  NO_FACE: 'Choose a photo where we can see your face. Your main photo is how people recognise you.',
  FACE_TOO_SMALL: 'Choose a closer photo, where your face is easy to see.',
  MORE_THAN_ONE_FACE: 'Choose a photo of just you. Group photos can go after your main one.',
};

/**
 * Our own face check (ADR 0074): finds faces in profile photos on our own server, so the main
 * photo always shows one clear face. Detection only, never recognition. Off in tests
 * (FACE_CHECK=off) unless a detector is set; a check that fails or is slow lets the photo through.
 */
@Injectable()
export class FaceCheckService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('FaceCheck');
  private worker: Worker | null = null;
  private next = 1;
  private readonly waiting = new Map<number, (faces: FoundFace[] | null) => void>();
  /** Test hook: find faces without the model. */
  detector: ((jpeg: Buffer) => Promise<FoundFace[] | null>) | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  onModuleInit() {
    if (!this.config.safety.faceCheck) return;
    // The compiled worker sits next to this file (dist); from TypeScript sources there's none.
    const file = join(__dirname, 'face-check.worker.js');
    if (!existsSync(file)) return;
    this.worker = new Worker(file);
    this.worker.unref();
    this.worker.on('message', (msg: FaceReply) => {
      if ('ready' in msg) return this.log.log('Face check ready');
      const done = this.waiting.get(msg.id);
      this.waiting.delete(msg.id);
      done?.('faces' in msg ? msg.faces : null);
    });
    this.worker.on('error', (e) => {
      this.log.warn(`Face check stopped: ${e.name}`);
      this.worker = null;
    });
  }

  async onModuleDestroy() {
    await this.worker?.terminate();
  }

  /** The verdict for a photo, or null when it couldn't be checked (then nothing is refused). */
  async check(jpeg: Buffer, width: number, height: number): Promise<FaceVerdict | null> {
    const faces = this.detector ? await this.detector(jpeg) : await this.ask(jpeg);
    return faces ? faceVerdict(faces, width / height) : null;
  }

  private ask(jpeg: Buffer): Promise<FoundFace[] | null> {
    const worker = this.worker;
    if (!worker) return Promise.resolve(null);
    const id = this.next++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        resolve(null);
      }, TIMEOUT_MS);
      this.waiting.set(id, (f) => {
        clearTimeout(timer);
        resolve(f);
      });
      worker.postMessage({ id, jpeg: new Uint8Array(jpeg) });
    });
  }
}
