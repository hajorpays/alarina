/**
 * Runs the photo check off the main thread (ADR 0058), so a check never holds up the API. An
 * open-source model (NSFWJS MobileNetV2, MIT) on TensorFlow.js's WebAssembly backend: everything
 * stays on our own server, nothing is sent anywhere.
 */
import { parentPort } from 'node:worker_threads';
import { dirname, join } from 'node:path';
import * as tf from '@tensorflow/tfjs';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import * as nsfwjs from 'nsfwjs';
import jpeg from 'jpeg-js';

type Job = { id: number; jpeg: Uint8Array };
export type ScreenReply = { id: number; scores: Record<string, number> } | { id: number; error: string } | { ready: true };

const port = parentPort!;

async function boot() {
  setWasmPaths(join(dirname(require.resolve('@tensorflow/tfjs-backend-wasm/package.json')), 'dist') + '/');
  await tf.setBackend('wasm');
  await tf.ready();
  // The model ships inside the package: nothing is downloaded.
  return nsfwjs.load('MobileNetV2');
}

const model = boot();
model.then(() => port.postMessage({ ready: true } satisfies ScreenReply)).catch(() => undefined);

port.on('message', (job: Job) => {
  void (async () => {
    try {
      const m = await model;
      const raw = jpeg.decode(Buffer.from(job.jpeg), { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 256 });
      const img = tf.tidy(() => tf.image.resizeBilinear(tf.tensor3d(raw.data, [raw.height, raw.width, 3], 'int32'), [224, 224]).toInt<tf.Tensor3D>());
      const out = await m.classify(img, 5);
      img.dispose();
      port.postMessage({ id: job.id, scores: Object.fromEntries(out.map((p) => [p.className, p.probability])) } satisfies ScreenReply);
    } catch (e) {
      port.postMessage({ id: job.id, error: e instanceof Error ? e.name : 'error' } satisfies ScreenReply);
    }
  })();
});
