import { blurPxFor } from './stages';
import { grayscaleInPlace } from './grayscale';
import { notanInPlace } from './notan';
import { boxBlurInPlace } from './boxblur';
import { makeCanvas, get2d, canvasToBitmap, type AnyCanvas } from './canvas';
import { isIdentityAdjust, buildLut, applyLutInPlace, type Adjust } from './levels';
import { lumaHistogram, clipThresholds, clipTintInPlace } from './clip';
import type { NotanLevels } from '../state';

export interface ProcessSettings {
  blurPct: number;
  grayscale: boolean;
  notanLevels: NotanLevels;
  adjust: Adjust;
  clipPreview: boolean;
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

// Compose order per spec: adjust -> blur -> grayscale/notan -> clip tint.
export async function processBitmap(
  src: ImageBitmap,
  s: ProcessSettings,
): Promise<ImageBitmap> {
  // Adjust (levels/brightness/contrast) runs first, on its own temp canvas,
  // so the blurred layer below composites already-adjusted pixels. Skipped
  // entirely at identity settings for zero regression on the common case.
  let drawSrc: ImageBitmap | AnyCanvas = src;
  if (!isIdentityAdjust(s.adjust)) {
    const adjustCanvas = makeCanvas(src.width, src.height);
    const actx = get2d(adjustCanvas);
    actx.drawImage(src, 0, 0);
    const aimg = actx.getImageData(0, 0, src.width, src.height);
    applyLutInPlace(aimg.data, buildLut(s.adjust));
    actx.putImageData(aimg, 0, 0);
    drawSrc = adjustCanvas;
  }

  const canvas = makeCanvas(src.width, src.height);
  const ctx = get2d(canvas);
  const blurPx = blurPxFor(s.blurPct, Math.max(src.width, src.height));
  const useFilter = blurPx > 0 && supportsCanvasFilter();

  // Base draw fills the canvas so the blurred layer's transparent edge
  // fringe composites over real pixels instead of black.
  ctx.drawImage(drawSrc, 0, 0);
  if (useFilter) {
    ctx.filter = `blur(${blurPx}px)`;
    ctx.drawImage(drawSrc, 0, 0);
    ctx.filter = 'none';
  }

  const needsPixels =
    s.grayscale || s.notanLevels !== 0 || s.clipPreview || (blurPx > 0 && !useFilter);
  if (needsPixels) {
    const img = ctx.getImageData(0, 0, src.width, src.height);
    if (blurPx > 0 && !useFilter) boxBlurInPlace(img.data, img.width, img.height, blurPx);
    if (s.notanLevels !== 0) notanInPlace(img.data, s.notanLevels);
    else if (s.grayscale) grayscaleInPlace(img.data);
    if (s.clipPreview) {
      const hist = lumaHistogram(img.data);
      const { lo, hi } = clipThresholds(hist, img.width * img.height);
      clipTintInPlace(img.data, lo, hi);
    }
    ctx.putImageData(img, 0, 0);
  }
  return canvasToBitmap(canvas);
}
