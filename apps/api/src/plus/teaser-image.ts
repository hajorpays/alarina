import jpeg from 'jpeg-js';

/** The teaser is made from a picture this many pixels wide, so nobody can be recognised. */
const TEASER_SOURCE_WIDTH = 10;
/** …then smoothly enlarged to this width so it reads as a soft blur, not as pixels. */
const TEASER_WIDTH = 60;

/**
 * Shrinks a photo to a few pixels (area average) and enlarges it again smoothly: colour and
 * light survive, a face does not. Exported for tests.
 */
export function blurredTeaser(source: Buffer, sourceWidth = TEASER_SOURCE_WIDTH, outWidth = TEASER_WIDTH): Buffer {
  let img: { width: number; height: number; data: Uint8Array };
  try {
    img = jpeg.decode(source, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 });
  } catch {
    // A photo this decoder can't read: a soft neutral tone instead, never the photo itself.
    img = { width: 4, height: 5, data: new Uint8Array(4 * 5 * 4).fill(150) };
  }
  const sw = sourceWidth;
  const sh = Math.max(1, Math.round((img.height / img.width) * sw));
  const small = new Float32Array(sw * sh * 3);
  for (let y = 0; y < sh; y++) {
    const y0 = Math.floor((y * img.height) / sh);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / sh));
    for (let x = 0; x < sw; x++) {
      const x0 = Math.floor((x * img.width) / sw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / sw));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      // Every other pixel is plenty for an average.
      for (let yy = y0; yy < y1; yy += 2) {
        for (let xx = x0; xx < x1; xx += 2) {
          const i = (yy * img.width + xx) * 4;
          r += img.data[i]!;
          g += img.data[i + 1]!;
          b += img.data[i + 2]!;
          n++;
        }
      }
      const o = (y * sw + x) * 3;
      small[o] = r / n;
      small[o + 1] = g / n;
      small[o + 2] = b / n;
    }
  }
  const w = outWidth;
  const h = Math.max(1, Math.round((sh / sw) * w));
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / h - 0.5));
    const ya = Math.floor(fy);
    const yb = Math.min(sh - 1, ya + 1);
    const ty = fy - ya;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / w - 0.5));
      const xa = Math.floor(fx);
      const xb = Math.min(sw - 1, xa + 1);
      const tx = fx - xa;
      for (let ch = 0; ch < 3; ch++) {
        const p = (yy: number, xx: number) => small[(yy * sw + xx) * 3 + ch]!;
        const top = p(ya, xa) * (1 - tx) + p(ya, xb) * tx;
        const bottom = p(yb, xa) * (1 - tx) + p(yb, xb) * tx;
        out[(y * w + x) * 4 + ch] = Math.round(top * (1 - ty) + bottom * ty);
      }
      out[(y * w + x) * 4 + 3] = 255;
    }
  }
  return Buffer.from(jpeg.encode({ data: out, width: w, height: h }, 70).data);
}
