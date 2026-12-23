/**
 * Finds faces in a photo, off the main thread (ADR 0074). Detection only: where faces are and how
 * sure the model is. It never computes a face print or compares faces, so no biometric template
 * exists anywhere. An open-source model (face-api's SSD MobileNet v1, MIT) on TensorFlow.js's
 * WebAssembly backend; the model ships inside the package and nothing is sent anywhere.
 */
import { parentPort } from 'node:worker_threads';
import { dirname, join } from 'node:path';
import * as tf from '@tensorflow/tfjs';
import jpeg from 'jpeg-js';

type Job = { id: number; jpeg: Uint8Array };
/** Each face as fractions of the image: left, top, width, height, and the model's confidence. */
export type FoundFace = { x: number; y: number; w: number; h: number; score: number };
export type FaceReply = { id: number; faces: FoundFace[] } | { id: number; error: string } | { ready: true };

const port = parentPort!;
/** Photos are scaled down to this longest side first: plenty for a face, and much quicker. */
const LONG_SIDE = 640;
/** A face the model is this sure of needs no second look. */
const SURE = 0.6;
/** A tilted head scores low: with no sure face, the photo is tried turned this much each way. */
const TILTS = [0.44, -0.44]; // radians, about 25 degrees

// face-api's WebAssembly build uses these same TensorFlow.js packages (one copy, as the photo check).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const faceapi = require('@vladmandic/face-api/dist/face-api.node-wasm.js') as typeof import('@vladmandic/face-api');

async function boot() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const wasm = require('@tensorflow/tfjs-backend-wasm') as typeof import('@tensorflow/tfjs-backend-wasm');
  wasm.setWasmPaths(join(dirname(require.resolve('@tensorflow/tfjs-backend-wasm/package.json')), 'dist') + '/');
  await tf.setBackend('wasm');
  await tf.ready();
  await faceapi.nets.ssdMobilenetv1.loadFromDisk(join(dirname(require.resolve('@vladmandic/face-api/package.json')), 'model'));
}

const ready = boot();
ready.then(() => port.postMessage({ ready: true } satisfies FaceReply)).catch(() => undefined);

port.on('message', (job: Job) => {
  void (async () => {
    try {
      await ready;
      const raw = jpeg.decode(Buffer.from(job.jpeg), { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 256 });
      const scale = Math.min(1, LONG_SIDE / Math.max(raw.width, raw.height));
      const w = Math.max(1, Math.round(raw.width * scale));
      const h = Math.max(1, Math.round(raw.height * scale));
      const img = tf.tidy(() => tf.image.resizeBilinear(tf.tensor3d(raw.data, [raw.height, raw.width, 3], 'int32'), [h, w]));
      const options = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 });
      const find = async (t: tf.Tensor3D) => {
        const ints = t.toInt();
        try {
          const found = await faceapi.detectAllFaces(ints, options);
          return found.map((f) => ({ x: f.box.x / w, y: f.box.y / h, w: f.box.width / w, h: f.box.height / h, score: f.score }));
        } finally {
          ints.dispose();
        }
      };
      let faces: FoundFace[] = await find(img);
      for (const angle of TILTS) {
        if (faces.some((f) => f.score >= SURE)) break;
        const turned = tf.tidy(() => tf.image.rotateWithOffset(img.expandDims<tf.Tensor4D>(0), angle, 0).squeeze<tf.Tensor3D>([0]));
        const more = await find(turned);
        turned.dispose();
        if (more.some((f) => f.score >= SURE)) faces = more;
      }
      img.dispose();
      port.postMessage({ id: job.id, faces } satisfies FaceReply);
    } catch (e) {
      port.postMessage({ id: job.id, error: e instanceof Error ? e.name : 'error' } satisfies FaceReply);
    }
  })();
});
