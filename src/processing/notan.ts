import { luma } from './grayscale';

export function notanValue(l: number, levels: number): number {
  const bucketWidth = 256 / levels;
  const bucket = Math.min(levels - 1, Math.floor(l / bucketWidth));
  return Math.round((bucket + 0.5) * bucketWidth);
}

export function notanInPlace(data: Uint8ClampedArray, levels: number): void {
  for (let i = 0; i < data.length; i += 4) {
    const v = notanValue(luma(data[i], data[i + 1], data[i + 2]), levels);
    data[i] = data[i + 1] = data[i + 2] = v;
  }
}
