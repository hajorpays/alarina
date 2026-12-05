import { exifSegment, fakeJpeg } from '../../test/jpeg-fixtures';
import { InvalidJpegError, sanitiseJpeg } from './jpeg';

describe('sanitiseJpeg', () => {
  it('reads the frame size and keeps the image data', () => {
    const out = sanitiseJpeg(fakeJpeg(1080, 1350));
    expect(out).toMatchObject({ width: 1080, height: 1350 });
    expect(out.data.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(out.data.subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
  });

  it('strips EXIF (location) and comments but keeps JFIF', () => {
    const comment = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x07]), Buffer.from('hello')]);
    const input = fakeJpeg(800, 800, [exifSegment(), comment]);
    const out = sanitiseJpeg(input);
    const text = out.data.toString('binary');
    expect(text).not.toContain('Exif');
    expect(text).not.toContain('GPS');
    expect(text).not.toContain('hello');
    expect(text).toContain('JFIF');
    expect(out.data.length).toBeLessThan(input.length);
  });

  it('refuses things that are not JPEGs', () => {
    expect(() => sanitiseJpeg(Buffer.from('\x89PNG\r\n\x1a\n0000', 'binary'))).toThrow(InvalidJpegError);
    expect(() => sanitiseJpeg(Buffer.from('<svg></svg>'))).toThrow(InvalidJpegError);
    expect(() => sanitiseJpeg(Buffer.alloc(0))).toThrow(InvalidJpegError);
  });

  it('refuses truncated or malformed files', () => {
    const good = fakeJpeg();
    expect(() => sanitiseJpeg(good.subarray(0, good.length - 2))).toThrow(InvalidJpegError);
    expect(() => sanitiseJpeg(good.subarray(0, 30))).toThrow(InvalidJpegError);
  });
});
