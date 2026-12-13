import { looksSexual, splitJpegs } from './photo-screen.service';

describe('photo check', () => {
  it('flags explicit images at even odds and "sexy" only when very likely', () => {
    expect(looksSexual({ Porn: 0.3, Hentai: 0.25 })).toBe(true);
    expect(looksSexual({ Porn: 0.2, Neutral: 0.8 })).toBe(false);
    expect(looksSexual({ Sexy: 0.79 })).toBe(false);
    expect(looksSexual({ Sexy: 0.8 })).toBe(true);
    expect(looksSexual({})).toBe(false);
  });

  it('splits a stream of JPEGs from ffmpeg into separate images', () => {
    const jpeg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, n, 0xff, 0x00, n, 0xff, 0xd9]);
    const frames = splitJpegs(Buffer.concat([jpeg(1), jpeg(2), jpeg(3), Buffer.from([0xff, 0xd8, 0xff])]));
    expect(frames.map((f) => f[4])).toEqual([1, 2, 3]);
    expect(frames.every((f) => f.length === 10)).toBe(true);
    expect(splitJpegs(Buffer.alloc(0))).toEqual([]);
  });
});
