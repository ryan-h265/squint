import { expect, test } from 'vitest';
import { boxBlurInPlace } from '../src/processing/boxblur';

test('uniform image stays uniform', () => {
  const w = 8, h = 8;
  const data = new Uint8ClampedArray(w * h * 4).fill(200);
  boxBlurInPlace(data, w, h, 2);
  for (const v of data) expect(Math.abs(v - 200)).toBeLessThanOrEqual(1);
});

test('an impulse spreads to its neighbours', () => {
  const w = 9, h = 9;
  const data = new Uint8ClampedArray(w * h * 4);
  const center = (4 * w + 4) * 4;
  data[center] = 255;
  boxBlurInPlace(data, w, h, 1);
  const right = (4 * w + 5) * 4;
  expect(data[center]).toBeLessThan(255);
  expect(data[center]).toBeGreaterThan(0);
  expect(data[right]).toBeGreaterThan(0);
});

test('sigma below 0.5 is a no-op', () => {
  const data = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
  const copy = [...data];
  boxBlurInPlace(data, 2, 1, 0.4);
  expect([...data]).toEqual(copy);
});
