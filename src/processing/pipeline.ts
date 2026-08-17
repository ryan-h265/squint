import { blurPxFor } from './stages';
import { grayscaleInPlace } from './grayscale';
import { notanInPlace } from './notan';
import { boxBlurInPlace } from './boxblur';
import { makeCanvas, get2d, canvasToBitmap } from './canvas';
import type { NotanLevels } from '../state';

export interface ProcessSettings {
  blurPct: number;
  grayscale: boolean;
  notanLevels: NotanLevels;
}

let filterSupport: boolean | null = null;
export function supportsCanvasFilter(): boolean {
  if (filterSupport === null) {
    const ctx = get2d(makeCanvas(1, 1));
    try {
      ctx.filter = 'blur(1px)';
      filterSupport = typeof ctx.filter === 'string' && ctx.filter !== 'none';
    } catch {
      filterSupport = false;
    }
  }
  return filterSupport;
}

// Compose order per spec: blur -> grayscale -> notan.
export async function processBitmap(
  src: ImageBitmap,
  s: ProcessSettings,
): Promise<ImageBitmap> {
  const canvas = makeCanvas(src.width, src.height);
  const ctx = get2d(canvas);
  const blurPx = blurPxFor(s.blurPct, Math.max(src.width, src.height));
  const useFilter = blurPx > 0 && supportsCanvasFilter();

  // Base draw fills the canvas so the blurred layer's transparent edge
  // fringe composites over real pixels instead of black.
  ctx.drawImage(src, 0, 0);
  if (useFilter) {
    ctx.filter = `blur(${blurPx}px)`;
    ctx.drawImage(src, 0, 0);
    ctx.filter = 'none';
  }

  const needsPixels = s.grayscale || s.notanLevels !== 0 || (blurPx > 0 && !useFilter);
  if (needsPixels) {
    const img = ctx.getImageData(0, 0, src.width, src.height);
    if (blurPx > 0 && !useFilter) boxBlurInPlace(img.data, img.width, img.height, blurPx);
    if (s.notanLevels !== 0) notanInPlace(img.data, s.notanLevels);
    else if (s.grayscale) grayscaleInPlace(img.data);
    ctx.putImageData(img, 0, 0);
  }
  return canvasToBitmap(canvas);
}
