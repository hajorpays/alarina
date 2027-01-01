import type { ImagePickerAsset } from 'expo-image-picker';
import { ApiError, PHOTO_UNREADABLE } from '@/lib/api';

/** Longest side sent to the server; re-encoding as JPEG also drops location metadata. */
export const MAX_SIDE = 1080;

/**
 * Web build: the same JPEG as the phone makes, drawn with the browser's own canvas. (The picker's
 * temporary link can't be opened by the phone's image tools in a browser.) Returns a blob: URL.
 */
// HD is phone-only (the gallery it comes from is), so the web build accepts and ignores it.
export async function toUploadJpeg(asset: ImagePickerAsset, _opts: { hd?: boolean } = {}): Promise<string> {
  const source: Blob = asset.file ?? (await (await fetch(asset.uri)).blob());
  // Honours the photo's own rotation, then forgets its metadata when re-encoded.
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' }).catch(() => {
    throw new ApiError(0, 'PHOTO_UNREADABLE', PHOTO_UNREADABLE);
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const g = canvas.getContext('2d');
  if (!g) throw new Error('This browser cannot prepare photos.');
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const jpeg = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
  if (!jpeg) throw new Error('This photo could not be prepared. Try another one.');
  return URL.createObjectURL(jpeg);
}
