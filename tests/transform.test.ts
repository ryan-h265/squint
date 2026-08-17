import { expect, test } from 'vitest';
import { IDENTITY, MAX_SCALE, zoomAt, panBy } from '../src/ui/transform';

test('zoomAt keeps the anchor image point fixed', () => {
  const t = { scale: 2, x: -50, y: -30 };
  const cx = 120, cy = 80;
  const before = { x: (cx - t.x) / t.scale, y: (cy - t.y) / t.scale };
  const t2 = zoomAt(t, cx, cy, 1.5);
  expect(t2.scale).toBeCloseTo(3);
  expect((cx - t2.x) / t2.scale).toBeCloseTo(before.x);
  expect((cy - t2.y) / t2.scale).toBeCloseTo(before.y);
});

test('scale clamps to [1, MAX_SCALE] and clamped zoom-out leaves position alone', () => {
  expect(zoomAt(IDENTITY, 10, 10, 0.5)).toEqual(IDENTITY);
  const t = zoomAt({ scale: MAX_SCALE, x: 0, y: 0 }, 0, 0, 2);
  expect(t.scale).toBe(MAX_SCALE);
});

test('panBy offsets translation only', () => {
  expect(panBy({ scale: 2, x: 5, y: 5 }, 3, -2)).toEqual({ scale: 2, x: 8, y: 3 });
});
