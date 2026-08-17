import { expect, test } from 'vitest';
import {
  DEFAULT_ADJUST,
  isIdentityAdjust,
  buildLut,
  applyLutInPlace,
  type Adjust,
} from '../src/processing/levels';

test('identity adjust produces an identity LUT', () => {
  const lut = buildLut(DEFAULT_ADJUST);
  for (let v = 0; v < 256; v++) expect(lut[v]).toBe(v);
});

test('isIdentityAdjust is strict equality with the defaults', () => {
  expect(isIdentityAdjust(DEFAULT_ADJUST)).toBe(true);
  expect(isIdentityAdjust({ ...DEFAULT_ADJUST })).toBe(true);
  expect(isIdentityAdjust({ ...DEFAULT_ADJUST, brightness: 1.01 })).toBe(false);
  expect(isIdentityAdjust({ ...DEFAULT_ADJUST, gamma: 1.0001 })).toBe(false);
});

test('blackPoint raises the floor: everything at or below it maps to 0, the ceiling stays at 255', () => {
  const a: Adjust = { ...DEFAULT_ADJUST, blackPoint: 51 };
  const lut = buildLut(a);
  expect(lut[51]).toBe(0);
  expect(lut[255]).toBe(255);
});

test('whitePoint lowers the ceiling: it maps to 255, the floor stays at 0', () => {
  const a: Adjust = { ...DEFAULT_ADJUST, whitePoint: 204 };
  const lut = buildLut(a);
  expect(lut[204]).toBe(255);
  expect(lut[0]).toBe(0);
});

test('gamma 2 brightens midtones while leaving black and white pinned', () => {
  const a: Adjust = { ...DEFAULT_ADJUST, gamma: 2 };
  const lut = buildLut(a);
  expect(lut[128]).toBeGreaterThan(128);
  expect(lut[0]).toBe(0);
  expect(lut[255]).toBe(255);
});

test('contrast 1.5 pivots around the midpoint: midtones roughly unchanged, shadows darker, highlights brighter', () => {
  const a: Adjust = { ...DEFAULT_ADJUST, contrast: 1.5 };
  const lut = buildLut(a);
  expect(lut[128]).toBeCloseTo(128, 0);
  expect(lut[64]).toBeLessThan(64);
  expect(lut[192]).toBeGreaterThan(192);
});

test('brightness 1.2 scales the whole curve up (clamped at 255)', () => {
  const a: Adjust = { ...DEFAULT_ADJUST, brightness: 1.2 };
  const lut = buildLut(a);
  // Verified by hand from the algorithm: v=128 normalizes to 128/255 (not
  // exactly 0.5), so the expected value is derived from that exact fraction,
  // not the idealized midpoint.
  expect(lut[128]).toBe(Math.round(Math.min(1, (128 / 255) * 1.2) * 255));
  expect(lut[128]).toBe(154);
});

test('applyLutInPlace maps r,g,b through the LUT and preserves alpha', () => {
  const lut = buildLut({ ...DEFAULT_ADJUST, gamma: 2 });
  const data = new Uint8ClampedArray([0, 128, 255, 200, 64, 64, 64, 10]);
  applyLutInPlace(data, lut);
  expect([...data]).toEqual([lut[0], lut[128], lut[255], 200, lut[64], lut[64], lut[64], 10]);
});
