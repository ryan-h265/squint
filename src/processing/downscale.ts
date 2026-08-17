import { makeCanvas, get2d, canvasToJpeg } from './canvas';

export const MAX_PROCESS_SIDE = 2048;
export const THUMB_SIDE = 256;

export function scaleFor(w: number, h: number, maxSide: number): { w: number; h: number } {
  const longest = Math.max(w, h);
  if (longest <= maxSide) return { w, h };
  const f = maxSide / longest;
  return { w: Math.round(w * f), h: Math.round(h * f) };
}

// Decodes a blob to an ImageBitmap whose longest side is <= maxSide.
// Throws (rejects) on undecodable input.
export async function decodeScaled(blob: Blob, maxSide: number): Promise<ImageBitmap> {
  const full = await createImageBitmap(blob);
  const { w, h } = scaleFor(full.width, full.height, maxSide);
  if (w === full.width && h === full.height) return full;
  const scaled = await createImageBitmap(full, {
    resizeWidth: w,
    resizeHeight: h,
    resizeQuality: 'high',
  });
  full.close();
  return scaled;
}

export async function makeThumbnail(blob: Blob): Promise<Blob> {
  const bmp = await decodeScaled(blob, THUMB_SIDE);
  const canvas = makeCanvas(bmp.width, bmp.height);
  get2d(canvas).drawImage(bmp, 0, 0);
  bmp.close();
  return canvasToJpeg(canvas, 0.8);
}
