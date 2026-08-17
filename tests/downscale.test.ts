import { expect, test } from 'vitest';
import { scaleFor, MAX_PROCESS_SIDE, THUMB_SIDE } from '../src/processing/downscale';

test('constants match the spec', () => {
  expect(MAX_PROCESS_SIDE).toBe(2048);
  expect(THUMB_SIDE).toBe(256);
});

test('images at or under the cap are untouched', () => {
  expect(scaleFor(2048, 1536, 2048)).toEqual({ w: 2048, h: 1536 });
  expect(scaleFor(100, 50, 2048)).toEqual({ w: 100, h: 50 });
});

test('oversized images scale down preserving aspect, longest side = cap', () => {
  expect(scaleFor(4096, 3072, 2048)).toEqual({ w: 2048, h: 1536 });
  expect(scaleFor(1000, 4000, 2048)).toEqual({ w: 512, h: 2048 });
});
