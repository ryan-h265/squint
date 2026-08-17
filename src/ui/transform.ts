import type { Transform } from '../state';

export const IDENTITY: Transform = { scale: 1, x: 0, y: 0 };
export const MIN_SCALE = 1;
export const MAX_SCALE = 8;

export function zoomAt(t: Transform, cx: number, cy: number, factor: number): Transform {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, t.scale * factor));
  const applied = scale / t.scale;
  return {
    scale,
    x: cx - (cx - t.x) * applied,
    y: cy - (cy - t.y) * applied,
  };
}

export function panBy(t: Transform, dx: number, dy: number): Transform {
  return { ...t, x: t.x + dx, y: t.y + dy };
}
