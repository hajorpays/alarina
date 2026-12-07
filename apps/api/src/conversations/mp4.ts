/**
 * Checks an MP4/MOV/M4A file and removes its metadata in place (ADR 0052).
 *
 * Phones write where and when a video or voice note was recorded into metadata boxes: `udta`
 * (QuickTime `©xyz` GPS), `meta` (Apple keys such as com.apple.quicktime.location.ISO6709) and
 * top-level `uuid` boxes (XMP). Each one found is renamed to `free`, a box every player skips, so
 * nothing else in the file has to move. The duration comes from the movie header (`mvhd`), never
 * from the client.
 */

export class InvalidMp4Error extends Error {}

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'edts', 'dinf', 'stbl', 'mvex', 'moof', 'traf']);
const METADATA = new Set(['udta', 'meta', 'uuid', 'XMP_']);
const FREE = Buffer.from('free', 'latin1');

export interface Mp4Info {
  durationMs: number;
  /** Has a video track (`vide` handler). */
  video: boolean;
  /** Has an audio track (`soun` handler). */
  audio: boolean;
}

/** Validates the box structure, strips metadata (mutates `buf`) and returns what it found. */
export function sanitiseMp4(buf: Buffer): Mp4Info {
  if (buf.length < 16 || buf.toString('latin1', 4, 8) !== 'ftyp') throw new InvalidMp4Error('Not an MP4 file');
  const info: Mp4Info = { durationMs: 0, video: false, audio: false };
  let boxes = 0;

  const walk = (start: number, end: number, depth: number) => {
    let at = start;
    while (at < end) {
      if (++boxes > 100_000 || depth > 12) throw new InvalidMp4Error('Too complex');
      if (end - at < 8) throw new InvalidMp4Error('Truncated box');
      let size = buf.readUInt32BE(at);
      const type = buf.toString('latin1', at + 4, at + 8);
      let header = 8;
      if (size === 1) {
        if (end - at < 16) throw new InvalidMp4Error('Truncated box');
        const big = buf.readBigUInt64BE(at + 8);
        if (big > BigInt(end - at)) throw new InvalidMp4Error('Box past the end');
        size = Number(big);
        header = 16;
      } else if (size === 0) {
        size = end - at;
      }
      if (size < header || at + size > end) throw new InvalidMp4Error('Box past the end');

      if (METADATA.has(type)) {
        FREE.copy(buf, at + 4);
      } else if (CONTAINERS.has(type)) {
        walk(at + header, at + size, depth + 1);
      } else if (type === 'mvhd') {
        info.durationMs = movieDuration(at + header, at + size);
      } else if (type === 'hdlr' && size >= header + 12) {
        const handler = buf.toString('latin1', at + header + 8, at + header + 12);
        if (handler === 'vide') info.video = true;
        if (handler === 'soun') info.audio = true;
      }
      at += size;
    }
  };

  const movieDuration = (from: number, to: number): number => {
    const version = buf[from];
    if (version === 1) {
      if (to - from < 32) throw new InvalidMp4Error('Bad movie header');
      const scale = buf.readUInt32BE(from + 20);
      const duration = Number(buf.readBigUInt64BE(from + 24));
      return scale ? Math.round((duration / scale) * 1000) : 0;
    }
    if (to - from < 20) throw new InvalidMp4Error('Bad movie header');
    const scale = buf.readUInt32BE(from + 12);
    const duration = buf.readUInt32BE(from + 16);
    return scale ? Math.round((duration / scale) * 1000) : 0;
  };

  walk(0, buf.length, 0);
  if (!info.durationMs) throw new InvalidMp4Error('No movie header');
  return info;
}
