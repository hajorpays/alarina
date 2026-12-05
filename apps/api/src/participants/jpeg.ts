/**
 * Minimal, dependency-free JPEG check and metadata strip for member photos (ADR 0027).
 *
 * - Accepts baseline or progressive JPEG only (the apps re-encode before upload).
 * - Drops every APPn segment except APP0 (JFIF) and APP14 (Adobe colour transform), and all
 *   comments. That removes EXIF (including GPS location and device details), XMP, IPTC and
 *   embedded thumbnails, which could otherwise reveal where or on what a photo was taken.
 * - Reads the frame size so tiny or absurd images are refused.
 */
export interface SanitisedJpeg {
  data: Buffer;
  width: number;
  height: number;
}

export class InvalidJpegError extends Error {}

const SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2]);
const KEEP_APP = new Set([0xe0, 0xee]);

export function sanitiseJpeg(input: Buffer): SanitisedJpeg {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) {
    throw new InvalidJpegError('not a JPEG');
  }
  const out: Buffer[] = [input.subarray(0, 2)];
  let i = 2;
  let width = 0;
  let height = 0;
  while (i < input.length) {
    if (input[i] !== 0xff) throw new InvalidJpegError('bad marker');
    // Fill bytes before a marker are allowed.
    while (i < input.length && input[i] === 0xff) i++;
    if (i >= input.length) throw new InvalidJpegError('truncated');
    const marker = input[i]!;
    const start = i - 1;
    i++;
    if (marker === 0xd9) throw new InvalidJpegError('no image data');
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      throw new InvalidJpegError('unexpected marker');
    }
    if (i + 2 > input.length) throw new InvalidJpegError('truncated');
    const len = input.readUInt16BE(i);
    if (len < 2 || i + len > input.length) throw new InvalidJpegError('bad segment length');
    const segEnd = i + len;
    if (SOF_MARKERS.has(marker)) {
      if (len < 7) throw new InvalidJpegError('bad frame header');
      height = input.readUInt16BE(i + 3);
      width = input.readUInt16BE(i + 5);
    } else if (marker >= 0xc3 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      throw new InvalidJpegError('unsupported JPEG encoding');
    }
    if (marker === 0xda) {
      // Start of scan: the rest is entropy-coded image data (plus later scans and EOI).
      if (!width || !height) throw new InvalidJpegError('scan before frame header');
      out.push(input.subarray(start, input.length));
      const data = Buffer.concat(out);
      if (data[data.length - 2] !== 0xff || data[data.length - 1] !== 0xd9) {
        throw new InvalidJpegError('missing end of image');
      }
      return { data, width, height };
    }
    const isApp = marker >= 0xe0 && marker <= 0xef;
    const drop = (isApp && !KEEP_APP.has(marker)) || marker === 0xfe;
    if (!drop) out.push(input.subarray(start, segEnd));
    i = segEnd;
  }
  throw new InvalidJpegError('no image data');
}
