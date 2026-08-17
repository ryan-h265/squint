import { luma } from './grayscale';

export const CLIP_FRACTION = 0.1;
export const CLIP_HIGHLIGHT: [number, number, number] = [239, 68, 68]; // red
export const CLIP_SHADOW: [number, number, number] = [59, 130, 246]; // blue

export function lumaHistogram(data: Uint8ClampedArray): Uint32Array {
  const hist = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const l = Math.round(luma(data[i], data[i + 1], data[i + 2]));
    hist[l]++;
  }
  return hist;
}

// Threshold semantics:
//
// `lo` is the largest luma value L such that the cumulative pixel count of
// bins [0..L] is <= frac * totalPx ("the darkest ~frac of the image, taken
// in whole histogram bins"). `hi` is the smallest luma value H such that the
// cumulative count of bins [H..255] is <= frac * totalPx. Bins are only ever
// included whole — a bin whose own count already exceeds the remaining
// budget is excluded entirely rather than partially, since individual pixels
// within a bin are indistinguishable. `lo` starts at the sentinel -1 (no
// shadow bins qualify) and only grows as whole low bins fit under budget;
// `hi` starts at the sentinel 256 (no highlight bins qualify) and only
// shrinks the same way. Because the two scans advance from opposite ends
// under the same budget and can only include disjoint bins, lo < hi holds
// for any image with 2+ distinct luma values.
//
// Degenerate case: an image with a single distinct luma value has no spread
// to find highlights/shadows in (tinting it would tint the entire image),
// so it explicitly returns the "nothing qualifies" sentinel pair
// { lo: -1, hi: 256 } rather than whatever the scan would otherwise compute.
export function clipThresholds(
  hist: Uint32Array,
  totalPx: number,
  frac: number = CLIP_FRACTION,
): { lo: number; hi: number } {
  let nonZeroBins = 0;
  for (let l = 0; l < 256; l++) if (hist[l] > 0) nonZeroBins++;
  if (nonZeroBins <= 1) return { lo: -1, hi: 256 };

  const budget = frac * totalPx;

  let lo = -1;
  let cumLow = 0;
  for (let l = 0; l <= 255; l++) {
    const next = cumLow + hist[l];
    if (next > budget) break;
    cumLow = next;
    lo = l;
  }

  let hi = 256;
  let cumHigh = 0;
  for (let l = 255; l >= 0; l--) {
    const next = cumHigh + hist[l];
    if (next > budget) break;
    cumHigh = next;
    hi = l;
  }

  return { lo, hi };
}

export function clipTintInPlace(data: Uint8ClampedArray, lo: number, hi: number): void {
  for (let i = 0; i < data.length; i += 4) {
    const l = Math.round(luma(data[i], data[i + 1], data[i + 2]));
    if (l <= lo) {
      data[i] = CLIP_SHADOW[0];
      data[i + 1] = CLIP_SHADOW[1];
      data[i + 2] = CLIP_SHADOW[2];
    } else if (l >= hi) {
      data[i] = CLIP_HIGHLIGHT[0];
      data[i + 1] = CLIP_HIGHLIGHT[1];
      data[i + 2] = CLIP_HIGHLIGHT[2];
    }
  }
}
