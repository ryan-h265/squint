import { expect, test } from 'vitest';
import { initialSettings, cycleNotan } from '../src/state';

test('a fresh session starts at the blurriest stage with everything off', () => {
  const s = initialSettings('img-1');
  expect(s).toEqual({
    imageId: 'img-1',
    blurPct: 4,
    grayscale: false,
    notanLevels: 0,
    gridOn: false,
    transform: { scale: 1, x: 0, y: 0 },
  });
});

test('notan cycles 0 → 2 → 3 → 4 → 0', () => {
  expect(cycleNotan(0)).toBe(2);
  expect(cycleNotan(2)).toBe(3);
  expect(cycleNotan(3)).toBe(4);
  expect(cycleNotan(4)).toBe(0);
});
