import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';

/** Longest side sent to the server; re-encoding as JPEG also drops location metadata. */
export const MAX_SIDE = 1080;

/** A picked photo as a JPEG ready to upload (phone: the system image tools). Returns its URI. */
export async function toUploadJpeg(asset: ImagePickerAsset): Promise<string> {
  const ctx = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_SIDE) {
    ctx.resize(asset.width >= asset.height ? { width: MAX_SIDE, height: null } : { width: null, height: MAX_SIDE });
  }
  const rendered = await ctx.renderAsync();
  return (await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 })).uri;
}
