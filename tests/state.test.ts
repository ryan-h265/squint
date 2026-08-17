import { expect, test } from 'vitest';
import { initialSettings } from '../src/state';
import { DEFAULT_ADJUST } from '../src/processing/levels';

test('a fresh session starts at the blurriest stage with everything off', () => {
  const s = initialSettings('img-1');
  expect(s).toEqual({
    imageId: 'img-1',
    blurPct: 4,
    grayscale: false,
    notanLevels: 0,
    gridLines: 0,
    rotated: false,
    transform: { scale: 1, x: 0, y: 0 },
    adjust: DEFAULT_ADJUST,
    clipPreview: false,
  });
});
