/** Fictional JPEG bytes for photo tests (no real image content). */
/** Builds a structurally valid JPEG: SOI, optional extra segments, SOF0, SOS, data, EOI. */
export function fakeJpeg(width = 640, height = 800, extra: Buffer[] = []): Buffer {
  const seg = (marker: number, body: Buffer) => {
    const len = Buffer.alloc(2);
    len.writeUInt16BE(body.length + 2);
    return Buffer.concat([Buffer.from([0xff, marker]), len, body]);
  };
  const jfif = seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'binary'));
  const sofBody = Buffer.alloc(15);
  sofBody[0] = 8;
  sofBody.writeUInt16BE(height, 1);
  sofBody.writeUInt16BE(width, 3);
  sofBody[5] = 3;
  const sos = seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0]));
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    jfif,
    ...extra,
    seg(0xc0, sofBody),
    sos,
    Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56]),
    Buffer.from([0xff, 0xd9]),
  ]);
}

export function exifSegment(text = 'GPS 6.5244N 3.3792E iPhone'): Buffer {
  const body = Buffer.from(`Exif\0\0${text}`, 'binary');
  const len = Buffer.alloc(2);
  len.writeUInt16BE(body.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xe1]), len, body]);
}
