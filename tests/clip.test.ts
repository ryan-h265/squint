import { expect, test } from 'vitest';
import {
  CLIP_FRACTION,
  CLIP_HIGHLIGHT,
  CLIP_SHADOW,
  lumaHistogram,
  clipThresholds,
  clipTintInPlace,
} from '../src/processing/clip';

function makePixels(values: number[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(values.length * 4);
  values.forEach((v, i) => {
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  });
  return data;
}

test('CLIP_FRACTION defaults to 10%', () => {
  expect(CLIP_FRACTION).toBe(0.1);
});

test('lumaHistogram buckets rounded luma into 256 bins', () => {
  const data = makePixels([0, 0, 255, 255, 128]);
  const hist = lumaHistogram(data);
  expect(hist.length).toBe(256);
  expect(hist[0]).toBe(2);
  expect(hist[255]).toBe(2);
  expect(hist[128]).toBe(1);
  expect([...hist].reduce((a, b) => a + b, 0)).toBe(5);
});

test('a uniform (single-value) image is degenerate: nothing tinted', () => {
  const data = makePixels(new Array(500).fill(128));
  const hist = lumaHistogram(data);
  const { lo, hi } = clipThresholds(hist, 500);
  expect({ lo, hi }).toEqual({ lo: -1, hi: 256 });
  clipTintInPlace(data, lo, hi);
  for (let i = 0; i < data.length; i += 4) {
    expect([data[i], data[i + 1], data[i + 2]]).toEqual([128, 128, 128]);
  }
});

test('100 black + 900 white px at frac 0.1: the black bin fits the shadow budget exactly and gets tinted', () => {
  const values = [...new Array(100).fill(0), ...new Array(900).fill(255)];
  const data = makePixels(values);
  const hist = lumaHistogram(data);
  const { lo, hi } = clipThresholds(hist, 1000, 0.1);
  // Verified by hand: the black bin (100px) exactly consumes the 100px
  // shadow budget (0.1 * 1000), so lo lands just below the white bin (254).
  // The white bin alone (900px) blows the highlight budget, so no whole
  // bin fits from the top and hi stays at the untouched sentinel (256).
  expect(lo).toBe(254);
  expect(hi).toBe(256);
  clipTintInPlace(data, lo, hi);
  for (let i = 0; i < 100 * 4; i += 4) {
    expect([data[i], data[i + 1], data[i + 2]]).toEqual(CLIP_SHADOW);
  }
  for (let i = 100 * 4; i < data.length; i += 4) {
    expect([data[i], data[i + 1], data[i + 2]]).toEqual([255, 255, 255]);
  }
});

test('a ramp image tints ~10% of pixels at each end', () => {
  // 256 gray levels, 10px each = 2560px total; budget is 256px (10%) at
  // each end.
  const values: number[] = [];
  for (let v = 0; v < 256; v++) for (let k = 0; k < 10; k++) values.push(v);
  const data = makePixels(values);
  const hist = lumaHistogram(data);
  const { lo, hi } = clipThresholds(hist, values.length, 0.1);
  expect(lo).toBeLessThan(hi);
  // Verified by hand against the histogram: lo=24, hi=231.
  expect(lo).toBe(24);
  expect(hi).toBe(231);
  clipTintInPlace(data, lo, hi);
  let shadowCount = 0;
  let highlightCount = 0;
  for (let i = 0; i < data.length; i += 4) {
    const px = [data[i], data[i + 1], data[i + 2]];
    if (px[0] === CLIP_SHADOW[0] && px[1] === CLIP_SHADOW[1] && px[2] === CLIP_SHADOW[2]) shadowCount++;
    if (px[0] === CLIP_HIGHLIGHT[0] && px[1] === CLIP_HIGHLIGHT[1] && px[2] === CLIP_HIGHLIGHT[2]) highlightCount++;
  }
  expect(shadowCount / values.length).toBeCloseTo(0.0977, 3);
  expect(highlightCount / values.length).toBeCloseTo(0.0977, 3);
});

test('clipTintInPlace preserves alpha and leaves mid-range pixels untouched', () => {
  const data = new Uint8ClampedArray([0, 0, 0, 10, 255, 255, 255, 20, 128, 128, 128, 30]);
  clipTintInPlace(data, 50, 200);
  expect([...data]).toEqual([...CLIP_SHADOW, 10, ...CLIP_HIGHLIGHT, 20, 128, 128, 128, 30]);
});
