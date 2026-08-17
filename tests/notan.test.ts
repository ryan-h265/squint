import { expect, test } from 'vitest';
import { notanValue, notanInPlace } from '../src/processing/notan';

test('2 levels: buckets [0,128) and [128,256) render at midpoints 64 and 192', () => {
  expect(notanValue(0, 2)).toBe(64);
  expect(notanValue(127.9, 2)).toBe(64);
  expect(notanValue(128, 2)).toBe(192);
  expect(notanValue(255, 2)).toBe(192);
});

test('4 levels: midpoints 32, 96, 160, 224', () => {
  expect(notanValue(0, 4)).toBe(32);
  expect(notanValue(64, 4)).toBe(96);
  expect(notanValue(130, 4)).toBe(160);
  expect(notanValue(255, 4)).toBe(224);
});

test('notanInPlace quantizes via luma and preserves alpha', () => {
  const data = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 123]);
  notanInPlace(data, 2);
  expect([...data]).toEqual([192, 192, 192, 255, 64, 64, 64, 123]);
});
