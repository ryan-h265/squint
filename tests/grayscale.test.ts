import { expect, test } from 'vitest';
import { luma, grayscaleInPlace } from '../src/processing/grayscale';

test('luma follows Rec. 709 weights', () => {
  expect(luma(255, 0, 0)).toBeCloseTo(54.213);
  expect(luma(0, 255, 0)).toBeCloseTo(182.376);
  expect(luma(255, 255, 255)).toBeCloseTo(255);
});

test('grayscaleInPlace sets r=g=b to rounded luma and preserves alpha', () => {
  const data = new Uint8ClampedArray([100, 150, 50, 123]);
  grayscaleInPlace(data);
  expect([...data]).toEqual([132, 132, 132, 123]);
});
