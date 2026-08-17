import type { Transform, GridLines } from '../state';
import { IDENTITY, zoomAt, panBy } from './transform';

export interface Viewport {
  el: HTMLElement;
  setBitmap(b: ImageBitmap): void;
  setGrid(lines: GridLines): void;
  setRotated(on: boolean): void;
  setTransform(t: Transform): void;
  getTransform(): Transform;
  destroy(): void;
}

interface Callbacks {
  onTap: () => void;
  onTransformChange: (t: Transform) => void;
}

const TAP_MAX_MS = 250;
const TAP_MAX_PX = 8;
const DOUBLE_TAP_MS = 300;

// Main lines sit on integer positions; sub lines halve each cell so the
// effective density doubles (4×4 grid → 8×8 with the sub-grid).
export function gridPathData(lines: GridLines): { main: string; sub: string } {
  const main: string[] = [];
  for (let i = 1; i < lines; i++) {
    main.push(`M${i} 0V${lines}`, `M0 ${i}H${lines}`);
  }
  const sub: string[] = [];
  for (let i = 0; i < lines; i++) {
    sub.push(`M${i + 0.5} 0V${lines}`, `M0 ${i + 0.5}H${lines}`);
  }
  return { main: main.join(' '), sub: sub.join(' ') };
}

export function createViewport(callbacks: Callbacks): Viewport {
  const el = document.createElement('div');
  el.className = 'viewport';
  const inner = document.createElement('div');
  inner.className = 'vp-inner';
  const canvas = document.createElement('canvas');
  inner.append(canvas);
  const grid = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  grid.setAttribute('class', 'grid-overlay hidden');
  grid.setAttribute('viewBox', '0 0 3 3');
  grid.setAttribute('preserveAspectRatio', 'none');
  inner.append(grid);
  el.append(inner);

  let bitmap: ImageBitmap | null = null;
  let t: Transform = { ...IDENTITY };
  let baseLeft = 0;
  let baseTop = 0;

  function layout(): void {
    if (!bitmap) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    const fit = Math.min(cw / bitmap.width, ch / bitmap.height);
    const w = bitmap.width * fit;
    const h = bitmap.height * fit;
    baseLeft = (cw - w) / 2;
    baseTop = (ch - h) / 2;
    inner.style.width = `${w}px`;
    inner.style.height = `${h}px`;
    inner.style.left = `${baseLeft}px`;
    inner.style.top = `${baseTop}px`;
    apply();
  }

  function apply(): void {
    inner.style.transform = `translate(${t.x}px, ${t.y}px) scale(${t.scale})`;
  }

  function update(next: Transform): void {
    t = next;
    apply();
    callbacks.onTransformChange(t);
  }

  // Pointer coords relative to the wrapper's untransformed origin.
  function toLocal(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left - baseLeft, y: e.clientY - r.top - baseTop };
  }

  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  let tapStart: { x: number; y: number; time: number; moved: boolean } | null = null;
  let lastTapTime = 0;
  let tapTimer: ReturnType<typeof setTimeout> | undefined;

  function onPointerDown(e: PointerEvent): void {
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      tapStart = { x: e.clientX, y: e.clientY, time: performance.now(), moved: false };
    } else {
      tapStart = null;
    }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }

  function onPointerMove(e: PointerEvent): void {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    if (tapStart && Math.hypot(cur.x - tapStart.x, cur.y - tapStart.y) > TAP_MAX_PX) {
      tapStart.moved = true;
    }
    if (pointers.size === 1) {
      update(panBy(t, cur.x - prev.x, cur.y - prev.y));
    } else if (pointers.size === 2) {
      pointers.set(e.pointerId, cur);
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) {
        const r = el.getBoundingClientRect();
        const cx = (a.x + b.x) / 2 - r.left - baseLeft;
        const cy = (a.y + b.y) / 2 - r.top - baseTop;
        update(zoomAt(t, cx, cy, dist / pinchDist));
      }
      pinchDist = dist;
      return;
    }
    pointers.set(e.pointerId, cur);
  }

  function onPointerUp(e: PointerEvent): void {
    pointers.delete(e.pointerId);
    pinchDist = 0;
    if (tapStart && !tapStart.moved && performance.now() - tapStart.time < TAP_MAX_MS) {
      const now = performance.now();
      if (now - lastTapTime < DOUBLE_TAP_MS) {
        lastTapTime = 0;
        update({ ...IDENTITY });
      } else {
        lastTapTime = now;
        tapTimer = setTimeout(() => {
          if (lastTapTime !== 0) {
            lastTapTime = 0;
            callbacks.onTap();
          }
        }, DOUBLE_TAP_MS);
      }
    }
    tapStart = null;
  }

  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    const p = toLocal(e);
    update(zoomAt(t, p.x, p.y, e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }

  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerup', onPointerUp);
  el.addEventListener('pointercancel', onPointerUp);
  el.addEventListener('wheel', onWheel, { passive: false });
  const ro = new ResizeObserver(layout);
  ro.observe(el);

  return {
    el,
    setBitmap(b) {
      bitmap?.close();
      bitmap = b;
      canvas.width = b.width;
      canvas.height = b.height;
      canvas.getContext('2d')!.drawImage(b, 0, 0);
      layout();
    },
    setGrid(lines: GridLines) {
      if (lines === 0) {
        grid.classList.add('hidden');
        return;
      }
      grid.classList.remove('hidden');
      grid.setAttribute('viewBox', `0 0 ${lines} ${lines}`);
      const d = gridPathData(lines);
      grid.innerHTML = `<path class="subgrid" d="${d.sub}"/><path d="${d.main}"/>`;
    },
    setRotated(on: boolean) {
      canvas.classList.toggle('rotated', on);
    },
    setTransform(next) {
      t = next;
      apply();
    },
    getTransform: () => t,
    destroy() {
      clearTimeout(tapTimer);
      ro.disconnect();
      bitmap?.close();
      el.remove();
    },
  };
}
