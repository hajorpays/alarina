import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import { MEDIA_LIMITS } from '@alarina/shared';

/** Longest side sent to the server; re-encoding as JPEG also drops location metadata. */
export const MAX_SIDE = 1080;
/** HD (chosen in the chat photo sheet): a larger longest side, as WhatsApp's HD. */
export const HD_SIDE = 2048;

/**
 * A picked photo as a JPEG ready to upload (phone: the system image tools). Returns its URI.
 * HD sends it larger; if that would pass the upload limit, it steps the quality down, then the
 * size, so an HD photo is never refused.
 */
export async function toUploadJpeg(asset: ImagePickerAsset, opts: { hd?: boolean } = {}): Promise<string> {
  if (!opts.hd) return encode(asset, MAX_SIDE, 0.82);
  const limit = MEDIA_LIMITS.PHOTO.bytes * 0.95;
  for (const [side, quality] of [
    [HD_SIDE, 0.86],
    [HD_SIDE, 0.72],
    [1600, 0.72],
  ] as const) {
    const uri = await encode(asset, side, quality);
    if ((new File(uri).size ?? Infinity) <= limit) return uri;
  }
  return encode(asset, MAX_SIDE, 0.82);
}

async function encode(asset: ImagePickerAsset, side: number, compress: number): Promise<string> {
  const ctx = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > side) {
    ctx.resize(asset.width >= asset.height ? { width: side, height: null } : { width: null, height: side });
  }
  const rendered = await ctx.renderAsync();
  return (await rendered.saveAsync({ format: SaveFormat.JPEG, compress })).uri;
}
