import { InvalidMp4Error, sanitiseMp4 } from './mp4';

const box = (type: string, ...children: Buffer[]) => {
  const body = Buffer.concat(children);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
const mvhd = (scale: number, duration: number) => {
  const b = Buffer.alloc(100);
  b.writeUInt32BE(scale, 12);
  b.writeUInt32BE(duration, 16);
  return box('mvhd', b);
};
const hdlr = (handler: string) => {
  const b = Buffer.alloc(24);
  b.write(handler, 8, 'latin1');
  return box('hdlr', b);
};

/** A tiny but well-formed file: ftyp, then moov with a header, GPS metadata and a video track. */
function sample(): Buffer {
  return Buffer.concat([
    box('ftyp', Buffer.from('qt  \0\0\0\0qt  ', 'latin1')),
    box(
      'moov',
      mvhd(600, 3000),
      box('udta', box('\xa9xyz', Buffer.from('+06.5244+003.3792/', 'latin1'))),
      box('meta', Buffer.from('com.apple.quicktime.location.ISO6709', 'latin1')),
      box('trak', box('mdia', hdlr('vide'))),
    ),
    box('mdat', Buffer.alloc(32)),
  ]);
}

describe('sanitiseMp4 (ADR 0052)', () => {
  it('reads the duration and tracks from the file, not the client', () => {
    expect(sanitiseMp4(sample())).toEqual({ durationMs: 5000, video: true, audio: false });
  });

  it('turns location metadata into free space without moving anything', () => {
    const buf = sample();
    const length = buf.length;
    sanitiseMp4(buf);
    expect(buf.length).toBe(length);
    const text = buf.toString('latin1');
    expect(text).not.toContain('udta');
    expect(text).not.toMatch(/moov.*meta/s);
    // The bytes are still there, but inside boxes players skip.
    expect(text.match(/free/g)?.length).toBe(2);
  });

  it('refuses anything that is not a well-formed MP4', () => {
    expect(() => sanitiseMp4(Buffer.from('not a video at all, just text'))).toThrow(InvalidMp4Error);
    const truncated = sample().subarray(0, 60);
    expect(() => sanitiseMp4(Buffer.from(truncated))).toThrow(InvalidMp4Error);
    const lying = sample();
    lying.writeUInt32BE(0x7fffffff, 0);
    expect(() => sanitiseMp4(lying)).toThrow(InvalidMp4Error);
  });

  it('needs a movie header', () => {
    const noHeader = Buffer.concat([box('ftyp', Buffer.alloc(8)), box('moov', box('trak'))]);
    expect(() => sanitiseMp4(noHeader)).toThrow(InvalidMp4Error);
  });
});
