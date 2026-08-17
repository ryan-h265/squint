# mobile_draw Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mobile-first static website that shows an uploaded photo at five blur stages (plus grayscale/notan/grid treatments) as a progressive drawing reference, with an on-device image library.

**Architecture:** Fully client-side vanilla TypeScript + Vite. Pure pixel/math modules (TDD, run in node) are wrapped by thin browser glue: an OffscreenCanvas processing pipeline in a Web Worker, an IndexedDB image store, and two DOM views (Library, Session) driven by a single state object → `render()`.

**Tech Stack:** TypeScript, Vite, Vitest, fake-indexeddb (test only). Zero runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-08-17-mobile-draw-design.md`

## Global Constraints

- Zero runtime npm dependencies. Dev dependencies only: `typescript`, `vite`, `vitest`, `fake-indexeddb`.
- Blur stage radii: **4 / 2 / 1 / 0.5 / 0** percent of the image's longest side. Slider range **0–5%**. These are fixed in v1.
- Treatments compose in fixed order: **blur → grayscale → notan**. Notan output is grayscale regardless of the grayscale toggle.
- Notan = luminance quantization into 2–4 **equal-width buckets**, each rendered at its **midpoint** value. Grayscale = **Rec. 709** luma.
- Processing copy: longest side ≤ **2048px**. Thumbnails: ~**256px JPEG** (quality 0.8).
- Library cap: **20 images**; adding a 21st evicts the least-recently-opened, with a toast.
- Session state persists to `localStorage` under key `mobile_draw.session`; images to IndexedDB db `mobile_draw`, store `images`.
- Vite `base` is `/mobile_draw/` (GitHub Pages project subpath).
- Everything stays on-device; no network calls anywhere in app code.
- All test commands are `npx vitest run <file>`; the full suite must pass before every commit.

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `index.html`, `src/style.css` (skeleton), `src/main.ts` (placeholder), `tests/smoke.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: a repo where `npm run dev`, `npm run build`, and `npm test` all work. Later tasks assume `npx vitest run` and `npm run build` exist exactly as configured here.

- [ ] **Step 1: Create package.json**

```json
{
  "name": "mobile_draw",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite --host",
    "build": "tsc && vite build",
    "preview": "vite preview --host",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

- [ ] **Step 2: Install dev dependencies**

Run: `npm install -D typescript vite vitest fake-indexeddb`
Expected: versions written into `package.json`, lockfile created.

- [ ] **Step 3: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vite/client"],
    "strict": true,
    "noUnusedLocals": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src", "tests"]
}
```

- [ ] **Step 4: Create vite.config.ts**

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/mobile_draw/',
  test: { environment: 'node' },
});
```

- [ ] **Step 5: Create .gitignore**

```
node_modules/
dist/
```

- [ ] **Step 6: Create index.html**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
  <meta name="theme-color" content="#111111">
  <title>mobile_draw</title>
  <link rel="stylesheet" href="/src/style.css">
</head>
<body>
  <div id="app"></div>
  <script type="module" src="/src/main.ts"></script>
</body>
</html>
```

- [ ] **Step 7: Create src/style.css skeleton and src/main.ts placeholder**

`src/style.css`:
```css
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { height: 100%; background: #111; color: #eee; }
```

`src/main.ts`:
```ts
document.getElementById('app')!.textContent = 'mobile_draw';
```

- [ ] **Step 8: Create tests/smoke.test.ts**

```ts
import { expect, test } from 'vitest';

test('test runner works', () => {
  expect(1 + 1).toBe(2);
});
```

- [ ] **Step 9: Verify everything runs**

Run: `npm test` → Expected: 1 passing.
Run: `npm run build` → Expected: `dist/` produced, no type errors.

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "chore: scaffold vite + typescript + vitest project"
```

---

### Task 2: Stage math (`processing/stages.ts`)

**Files:**
- Create: `src/processing/stages.ts`
- Test: `tests/stages.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `STAGE_PCTS: readonly number[]` (`[4, 2, 1, 0.5, 0]`), `SLIDER_MAX_PCT = 5`, `blurPxFor(pct: number, longestSidePx: number): number`, `activeStageIndex(blurPct: number): number | null`.

- [ ] **Step 1: Write the failing test**

`tests/stages.test.ts`:
```ts
import { expect, test } from 'vitest';
import { STAGE_PCTS, SLIDER_MAX_PCT, blurPxFor, activeStageIndex } from '../src/processing/stages';

test('five stages from blurriest to sharp', () => {
  expect(STAGE_PCTS).toEqual([4, 2, 1, 0.5, 0]);
});

test('slider max slightly exceeds the blurriest preset', () => {
  expect(SLIDER_MAX_PCT).toBe(5);
});

test('blur px is percent of longest side', () => {
  expect(blurPxFor(4, 2048)).toBeCloseTo(81.92);
  expect(blurPxFor(0, 2048)).toBe(0);
  expect(blurPxFor(0.5, 1000)).toBeCloseTo(5);
});

test('activeStageIndex matches presets and rejects in-between values', () => {
  expect(activeStageIndex(4)).toBe(0);
  expect(activeStageIndex(0.5)).toBe(3);
  expect(activeStageIndex(0)).toBe(4);
  expect(activeStageIndex(2.3)).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/stages.test.ts`
Expected: FAIL — cannot resolve `../src/processing/stages`.

- [ ] **Step 3: Write the implementation**

`src/processing/stages.ts`:
```ts
export const STAGE_PCTS: readonly number[] = [4, 2, 1, 0.5, 0];
export const SLIDER_MAX_PCT = 5;

export function blurPxFor(pct: number, longestSidePx: number): number {
  return (pct / 100) * longestSidePx;
}

export function activeStageIndex(blurPct: number): number | null {
  const i = STAGE_PCTS.findIndex((p) => Math.abs(p - blurPct) < 1e-9);
  return i === -1 ? null : i;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/stages.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/processing/stages.ts tests/stages.test.ts
git commit -m "feat: blur stage constants and math"
```

---

### Task 3: Grayscale (`processing/grayscale.ts`)

**Files:**
- Create: `src/processing/grayscale.ts`
- Test: `tests/grayscale.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `luma(r: number, g: number, b: number): number` (float, Rec. 709), `grayscaleInPlace(data: Uint8ClampedArray): void` (RGBA, alpha untouched).

- [ ] **Step 1: Write the failing test**

`tests/grayscale.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/grayscale.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

`src/processing/grayscale.ts`:
```ts
export function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function grayscaleInPlace(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const y = Math.round(luma(data[i], data[i + 1], data[i + 2]));
    data[i] = data[i + 1] = data[i + 2] = y;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/grayscale.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/processing/grayscale.ts tests/grayscale.test.ts
git commit -m "feat: rec709 grayscale pixel pass"
```

---

### Task 4: Notan quantization (`processing/notan.ts`)

**Files:**
- Create: `src/processing/notan.ts`
- Test: `tests/notan.test.ts`

**Interfaces:**
- Consumes: `luma` from `src/processing/grayscale.ts`.
- Produces: `notanValue(l: number, levels: number): number`, `notanInPlace(data: Uint8ClampedArray, levels: number): void`.

- [ ] **Step 1: Write the failing test**

`tests/notan.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/notan.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

`src/processing/notan.ts`:
```ts
import { luma } from './grayscale';

export function notanValue(l: number, levels: number): number {
  const bucketWidth = 256 / levels;
  const bucket = Math.min(levels - 1, Math.floor(l / bucketWidth));
  return Math.round((bucket + 0.5) * bucketWidth);
}

export function notanInPlace(data: Uint8ClampedArray, levels: number): void {
  for (let i = 0; i < data.length; i += 4) {
    const v = notanValue(luma(data[i], data[i + 1], data[i + 2]), levels);
    data[i] = data[i + 1] = data[i + 2] = v;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/notan.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/processing/notan.ts tests/notan.test.ts
git commit -m "feat: notan luminance quantization"
```

---

### Task 5: Box-blur fallback (`processing/boxblur.ts`)

Only used when the browser lacks canvas `filter` support; approximates a Gaussian of standard deviation `sigma` with three box-blur passes (central-limit theorem — one box pass of radius r has per-axis variance ≈ r²/3, so three passes ≈ r², i.e. σ ≈ r).

**Files:**
- Create: `src/processing/boxblur.ts`
- Test: `tests/boxblur.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `boxBlurInPlace(data: Uint8ClampedArray, width: number, height: number, sigma: number): void`.

- [ ] **Step 1: Write the failing test**

`tests/boxblur.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/boxblur.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

`src/processing/boxblur.ts`:
```ts
function clampI(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// One box pass along one axis, edge-clamped, all 4 channels.
function boxPass(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  r: number,
  horizontal: boolean,
): void {
  const lineCount = horizontal ? h : w;
  const lineLen = horizontal ? w : h;
  const win = 2 * r + 1;
  for (let line = 0; line < lineCount; line++) {
    for (let c = 0; c < 4; c++) {
      const idx = (i: number): number => {
        const p = clampI(i, 0, lineLen - 1);
        return 4 * (horizontal ? line * w + p : p * w + line) + c;
      };
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[idx(i)];
      for (let i = 0; i < lineLen; i++) {
        dst[idx(i)] = sum / win;
        sum += src[idx(i + r + 1)] - src[idx(i - r)];
      }
    }
  }
}

export function boxBlurInPlace(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sigma: number,
): void {
  const r = Math.round(sigma);
  if (r < 1) return;
  const a = Float32Array.from(data);
  const b = new Float32Array(data.length);
  for (let pass = 0; pass < 3; pass++) {
    boxPass(a, b, width, height, r, true);
    boxPass(b, a, width, height, r, false);
  }
  for (let i = 0; i < data.length; i++) data[i] = a[i];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/boxblur.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/processing/boxblur.ts tests/boxblur.test.ts
git commit -m "feat: triple box-blur gaussian fallback"
```

---

### Task 6: Settings model & transitions (`state.ts`)

**Files:**
- Create: `src/state.ts`
- Test: `tests/state.test.ts`

**Interfaces:**
- Consumes: `STAGE_PCTS` from `src/processing/stages.ts`.
- Produces (used by store, processing, and all UI tasks):
  - `type NotanLevels = 0 | 2 | 3 | 4` (0 = off)
  - `interface Transform { scale: number; x: number; y: number }`
  - `interface SessionSettings { imageId: string; blurPct: number; grayscale: boolean; notanLevels: NotanLevels; gridOn: boolean; transform: Transform }`
  - `initialSettings(imageId: string): SessionSettings` (starts at the blurriest stage, identity transform, all treatments off)
  - `cycleNotan(levels: NotanLevels): NotanLevels` (0→2→3→4→0)

- [ ] **Step 1: Write the failing test**

`tests/state.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/state.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

`src/state.ts`:
```ts
import { STAGE_PCTS } from './processing/stages';

export type NotanLevels = 0 | 2 | 3 | 4;

export interface Transform {
  scale: number;
  x: number;
  y: number;
}

export interface SessionSettings {
  imageId: string;
  blurPct: number;
  grayscale: boolean;
  notanLevels: NotanLevels;
  gridOn: boolean;
  transform: Transform;
}

export function initialSettings(imageId: string): SessionSettings {
  return {
    imageId,
    blurPct: STAGE_PCTS[0],
    grayscale: false,
    notanLevels: 0,
    gridOn: false,
    transform: { scale: 1, x: 0, y: 0 },
  };
}

export function cycleNotan(levels: NotanLevels): NotanLevels {
  switch (levels) {
    case 0: return 2;
    case 2: return 3;
    case 3: return 4;
    case 4: return 0;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/state.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/state.ts tests/state.test.ts
git commit -m "feat: session settings model and transitions"
```

---

### Task 7: Session persistence (`store/session.ts`)

**Files:**
- Create: `src/store/session.ts`
- Test: `tests/session.test.ts`

**Interfaces:**
- Consumes: `SessionSettings` from `src/state.ts`, `SLIDER_MAX_PCT` from `src/processing/stages.ts`.
- Produces:
  - `interface StringStorage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }` (injected so tests run in plain node; the app passes `localStorage`)
  - `saveSession(storage: StringStorage, s: SessionSettings): void`
  - `loadSession(storage: StringStorage): SessionSettings | null` (null on missing/corrupt/invalid)
  - `clearSession(storage: StringStorage): void`

- [ ] **Step 1: Write the failing test**

`tests/session.test.ts`:
```ts
import { expect, test } from 'vitest';
import { saveSession, loadSession, clearSession, type StringStorage } from '../src/store/session';
import { initialSettings } from '../src/state';

function memStorage(): StringStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

test('round-trips session settings', () => {
  const storage = memStorage();
  const s = { ...initialSettings('img-1'), blurPct: 2, grayscale: true };
  saveSession(storage, s);
  expect(loadSession(storage)).toEqual(s);
});

test('returns null when nothing saved', () => {
  expect(loadSession(memStorage())).toBeNull();
});

test('returns null on corrupt JSON', () => {
  const storage = memStorage();
  storage.setItem('mobile_draw.session', '{not json');
  expect(loadSession(storage)).toBeNull();
});

test('rejects out-of-range or malformed fields', () => {
  const storage = memStorage();
  const good = initialSettings('img-1');
  for (const bad of [
    { ...good, blurPct: 99 },
    { ...good, notanLevels: 1 },
    { ...good, imageId: 7 },
    { ...good, transform: null },
  ]) {
    storage.setItem('mobile_draw.session', JSON.stringify(bad));
    expect(loadSession(storage)).toBeNull();
  }
});

test('clearSession removes the entry', () => {
  const storage = memStorage();
  saveSession(storage, initialSettings('img-1'));
  clearSession(storage);
  expect(loadSession(storage)).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/session.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

`src/store/session.ts`:
```ts
import type { SessionSettings } from '../state';
import { SLIDER_MAX_PCT } from '../processing/stages';

export interface StringStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

const KEY = 'mobile_draw.session';

export function saveSession(storage: StringStorage, s: SessionSettings): void {
  storage.setItem(KEY, JSON.stringify(s));
}

export function loadSession(storage: StringStorage): SessionSettings | null {
  const raw = storage.getItem(KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (typeof s.imageId !== 'string') return null;
    if (typeof s.blurPct !== 'number' || s.blurPct < 0 || s.blurPct > SLIDER_MAX_PCT) return null;
    if (typeof s.grayscale !== 'boolean' || typeof s.gridOn !== 'boolean') return null;
    if (![0, 2, 3, 4].includes(s.notanLevels)) return null;
    const t = s.transform;
    if (!t || typeof t.scale !== 'number' || typeof t.x !== 'number' || typeof t.y !== 'number') {
      return null;
    }
    return s as SessionSettings;
  } catch {
    return null;
  }
}

export function clearSession(storage: StringStorage): void {
  storage.removeItem(KEY);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/session.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/store/session.ts tests/session.test.ts
git commit -m "feat: validated localStorage session persistence"
```

---

### Task 8: Image store with LRU eviction (`store/db.ts`)

**Files:**
- Create: `src/store/db.ts`
- Test: `tests/db.test.ts`

**Interfaces:**
- Consumes: global `indexedDB` (real in browser, `fake-indexeddb/auto` in tests), `crypto.randomUUID()`.
- Produces:
  - `interface StoredImage { id: string; original: Blob; thumbnail: Blob; addedAt: number; lastOpenedAt: number }`
  - `MAX_IMAGES = 20`
  - `openDb(): Promise<IDBDatabase>`
  - `addImage(db, original: Blob, thumbnail: Blob, now?: number): Promise<{ added: StoredImage; evicted: StoredImage | null }>`
  - `listImages(db): Promise<StoredImage[]>` (sorted `lastOpenedAt` desc)
  - `getImage(db, id: string): Promise<StoredImage | null>`
  - `deleteImage(db, id: string): Promise<void>`
  - `touchImage(db, id: string, now?: number): Promise<void>`

- [ ] **Step 1: Write the failing test**

`tests/db.test.ts`:
```ts
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  MAX_IMAGES, openDb, addImage, listImages, getImage, deleteImage, touchImage,
} from '../src/store/db';

const blob = (s: string) => new Blob([s]);

let db: IDBDatabase;
beforeEach(async () => {
  // deleteDatabase blocks while a connection is open, so afterEach below
  // closes it; await the deletion before reopening.
  await new Promise((resolve) => {
    const del = indexedDB.deleteDatabase('mobile_draw');
    del.onsuccess = del.onerror = del.onblocked = () => resolve(null);
  });
  db = await openDb();
});
afterEach(() => db.close());

test('addImage stores and listImages returns newest-opened first', async () => {
  const a = (await addImage(db, blob('a'), blob('ta'), 1000)).added;
  const b = (await addImage(db, blob('b'), blob('tb'), 2000)).added;
  const list = await listImages(db);
  expect(list.map((i) => i.id)).toEqual([b.id, a.id]);
  expect(await (list[1].original.text())).toBe('a');
});

test('getImage returns null for unknown id', async () => {
  expect(await getImage(db, 'nope')).toBeNull();
});

test('deleteImage removes the record', async () => {
  const { added } = await addImage(db, blob('a'), blob('t'), 1000);
  await deleteImage(db, added.id);
  expect(await getImage(db, added.id)).toBeNull();
});

test('touchImage moves an image to the front', async () => {
  const a = (await addImage(db, blob('a'), blob('t'), 1000)).added;
  await addImage(db, blob('b'), blob('t'), 2000);
  await touchImage(db, a.id, 3000);
  const list = await listImages(db);
  expect(list[0].id).toBe(a.id);
});

test('adding beyond the cap evicts the least-recently-opened', async () => {
  const first = (await addImage(db, blob('first'), blob('t'), 1)).added;
  for (let i = 2; i <= MAX_IMAGES; i++) {
    await addImage(db, blob(`i${i}`), blob('t'), i);
  }
  const { evicted } = await addImage(db, blob('overflow'), blob('t'), 999);
  expect(evicted?.id).toBe(first.id);
  expect((await listImages(db)).length).toBe(MAX_IMAGES);
  expect(await getImage(db, first.id)).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/db.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

`src/store/db.ts`:
```ts
export interface StoredImage {
  id: string;
  original: Blob;
  thumbnail: Blob;
  addedAt: number;
  lastOpenedAt: number;
}

export const MAX_IMAGES = 20;

const DB_NAME = 'mobile_draw';
const STORE = 'images';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const store = (db: IDBDatabase, mode: IDBTransactionMode = 'readonly') =>
  db.transaction(STORE, mode).objectStore(STORE);

export async function listImages(db: IDBDatabase): Promise<StoredImage[]> {
  const all = await req(store(db).getAll() as IDBRequest<StoredImage[]>);
  return all.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function getImage(db: IDBDatabase, id: string): Promise<StoredImage | null> {
  return (await req(store(db).get(id) as IDBRequest<StoredImage | undefined>)) ?? null;
}

export async function deleteImage(db: IDBDatabase, id: string): Promise<void> {
  await req(store(db, 'readwrite').delete(id));
}

export async function touchImage(db: IDBDatabase, id: string, now = Date.now()): Promise<void> {
  const img = await getImage(db, id);
  if (!img) return;
  await req(store(db, 'readwrite').put({ ...img, lastOpenedAt: now }));
}

export async function addImage(
  db: IDBDatabase,
  original: Blob,
  thumbnail: Blob,
  now = Date.now(),
): Promise<{ added: StoredImage; evicted: StoredImage | null }> {
  const added: StoredImage = {
    id: crypto.randomUUID(),
    original,
    thumbnail,
    addedAt: now,
    lastOpenedAt: now,
  };
  await req(store(db, 'readwrite').add(added));
  const all = await listImages(db);
  let evicted: StoredImage | null = null;
  if (all.length > MAX_IMAGES) {
    evicted = all[all.length - 1];
    await deleteImage(db, evicted.id);
  }
  return { added, evicted };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/db.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/store/db.ts tests/db.test.ts
git commit -m "feat: indexeddb image store with 20-image LRU cap"
```

---

### Task 9: Viewport transform math (`ui/transform.ts`)

Screen-space model: `screen = image_display_point * scale + (x, y)`, transform-origin top-left.

**Files:**
- Create: `src/ui/transform.ts`
- Test: `tests/transform.test.ts`

**Interfaces:**
- Consumes: `Transform` type from `src/state.ts`.
- Produces: `IDENTITY: Transform`, `MIN_SCALE = 1`, `MAX_SCALE = 8`, `zoomAt(t: Transform, cx: number, cy: number, factor: number): Transform` (anchor point stays fixed; scale clamped), `panBy(t: Transform, dx: number, dy: number): Transform`.

- [ ] **Step 1: Write the failing test**

`tests/transform.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/transform.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

`src/ui/transform.ts`:
```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/transform.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/ui/transform.ts tests/transform.test.ts
git commit -m "feat: pan/zoom transform math"
```

---

### Task 10: Canvas helpers, downscaling, thumbnails (`processing/canvas.ts`, `processing/downscale.ts`)

Browser glue around `createImageBitmap`; only `scaleFor` is pure and unit-tested. The rest is verified interactively in Task 16.

**Files:**
- Create: `src/processing/canvas.ts`, `src/processing/downscale.ts`
- Test: `tests/downscale.test.ts`

**Interfaces:**
- Consumes: browser globals (`OffscreenCanvas`, `createImageBitmap`, `document`).
- Produces:
  - `makeCanvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement`
  - `get2d(canvas): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D` (throws if unavailable)
  - `canvasToBitmap(canvas): Promise<ImageBitmap>` and `canvasToJpeg(canvas, quality: number): Promise<Blob>`
  - `MAX_PROCESS_SIDE = 2048`, `THUMB_SIDE = 256`
  - `scaleFor(w: number, h: number, maxSide: number): { w: number; h: number }`
  - `decodeScaled(blob: Blob, maxSide: number): Promise<ImageBitmap>` (throws on undecodable input — callers surface "couldn't read this image")
  - `makeThumbnail(blob: Blob): Promise<Blob>` (~256px JPEG q0.8)

- [ ] **Step 1: Write the failing test (pure part only)**

`tests/downscale.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/downscale.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementations**

`src/processing/canvas.ts`:
```ts
export type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
export type Any2d = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function get2d(canvas: AnyCanvas): Any2d {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Any2d | null;
  if (!ctx) throw new Error('2d canvas context unavailable');
  return ctx;
}

export function canvasToBitmap(canvas: AnyCanvas): Promise<ImageBitmap> {
  if ('transferToImageBitmap' in canvas) {
    return Promise.resolve(canvas.transferToImageBitmap());
  }
  return createImageBitmap(canvas);
}

export function canvasToJpeg(canvas: AnyCanvas, quality: number): Promise<Blob> {
  if ('convertToBlob' in canvas) {
    return canvas.convertToBlob({ type: 'image/jpeg', quality });
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('toBlob failed'))),
      'image/jpeg',
      quality,
    );
  });
}
```

`src/processing/downscale.ts`:
```ts
import { makeCanvas, get2d, canvasToJpeg } from './canvas';

export const MAX_PROCESS_SIDE = 2048;
export const THUMB_SIDE = 256;

export function scaleFor(w: number, h: number, maxSide: number): { w: number; h: number } {
  const longest = Math.max(w, h);
  if (longest <= maxSide) return { w, h };
  const f = maxSide / longest;
  return { w: Math.round(w * f), h: Math.round(h * f) };
}

// Decodes a blob to an ImageBitmap whose longest side is <= maxSide.
// Throws (rejects) on undecodable input.
export async function decodeScaled(blob: Blob, maxSide: number): Promise<ImageBitmap> {
  const full = await createImageBitmap(blob);
  const { w, h } = scaleFor(full.width, full.height, maxSide);
  if (w === full.width && h === full.height) return full;
  const scaled = await createImageBitmap(full, {
    resizeWidth: w,
    resizeHeight: h,
    resizeQuality: 'high',
  });
  full.close();
  return scaled;
}

export async function makeThumbnail(blob: Blob): Promise<Blob> {
  const bmp = await decodeScaled(blob, THUMB_SIDE);
  const canvas = makeCanvas(bmp.width, bmp.height);
  get2d(canvas).drawImage(bmp, 0, 0);
  bmp.close();
  return canvasToJpeg(canvas, 0.8);
}
```

- [ ] **Step 4: Run test and typecheck**

Run: `npx vitest run tests/downscale.test.ts` → Expected: PASS (3 tests).
Run: `npm run build` → Expected: no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/processing/canvas.ts src/processing/downscale.ts tests/downscale.test.ts
git commit -m "feat: canvas helpers, processing-copy downscale, thumbnails"
```

---

### Task 11: Pipeline, worker, processor facade (`processing/pipeline.ts`, `processing/worker.ts`, `processing/processor.ts`)

Browser glue over the tested pixel modules. No unit tests (canvas is unavailable in node); typecheck now, interactive verification in Task 16.

**Files:**
- Create: `src/processing/pipeline.ts`, `src/processing/worker.ts`, `src/processing/processor.ts`

**Interfaces:**
- Consumes: `blurPxFor` (stages), `grayscaleInPlace`, `notanInPlace`, `boxBlurInPlace`, canvas helpers, `NotanLevels` from `src/state.ts`.
- Produces:
  - `interface ProcessSettings { blurPct: number; grayscale: boolean; notanLevels: NotanLevels }`
  - `processBitmap(src: ImageBitmap, s: ProcessSettings): Promise<ImageBitmap>`
  - `interface Processor { setSource(bitmap: ImageBitmap): void; process(s: ProcessSettings): Promise<ImageBitmap>; dispose(): void }`
  - `createProcessor(): Processor` — worker-backed when `Worker` + `OffscreenCanvas` exist, otherwise main-thread. `setSource` transfers ownership of the bitmap (caller must not reuse it).

- [ ] **Step 1: Write pipeline.ts**

```ts
import { blurPxFor } from './stages';
import { grayscaleInPlace } from './grayscale';
import { notanInPlace } from './notan';
import { boxBlurInPlace } from './boxblur';
import { makeCanvas, get2d, canvasToBitmap } from './canvas';
import type { NotanLevels } from '../state';

export interface ProcessSettings {
  blurPct: number;
  grayscale: boolean;
  notanLevels: NotanLevels;
}

let filterSupport: boolean | null = null;
export function supportsCanvasFilter(): boolean {
  if (filterSupport === null) {
    const ctx = get2d(makeCanvas(1, 1));
    try {
      ctx.filter = 'blur(1px)';
      filterSupport = typeof ctx.filter === 'string' && ctx.filter !== 'none';
    } catch {
      filterSupport = false;
    }
  }
  return filterSupport;
}

// Compose order per spec: blur -> grayscale -> notan.
export async function processBitmap(
  src: ImageBitmap,
  s: ProcessSettings,
): Promise<ImageBitmap> {
  const canvas = makeCanvas(src.width, src.height);
  const ctx = get2d(canvas);
  const blurPx = blurPxFor(s.blurPct, Math.max(src.width, src.height));
  const useFilter = blurPx > 0 && supportsCanvasFilter();

  // Base draw fills the canvas so the blurred layer's transparent edge
  // fringe composites over real pixels instead of black.
  ctx.drawImage(src, 0, 0);
  if (useFilter) {
    ctx.filter = `blur(${blurPx}px)`;
    ctx.drawImage(src, 0, 0);
    ctx.filter = 'none';
  }

  const needsPixels = s.grayscale || s.notanLevels !== 0 || (blurPx > 0 && !useFilter);
  if (needsPixels) {
    const img = ctx.getImageData(0, 0, src.width, src.height);
    if (blurPx > 0 && !useFilter) boxBlurInPlace(img.data, img.width, img.height, blurPx);
    if (s.notanLevels !== 0) notanInPlace(img.data, s.notanLevels);
    else if (s.grayscale) grayscaleInPlace(img.data);
    ctx.putImageData(img, 0, 0);
  }
  return canvasToBitmap(canvas);
}
```

- [ ] **Step 2: Write worker.ts**

The worker owns the source bitmap; requests carry only settings.

```ts
import { processBitmap, type ProcessSettings } from './pipeline';

type InMsg =
  | { type: 'source'; bitmap: ImageBitmap }
  | { type: 'process'; id: number; settings: ProcessSettings };

const ctx = self as unknown as Worker;
let source: ImageBitmap | null = null;

ctx.onmessage = async (e: MessageEvent<InMsg>) => {
  const msg = e.data;
  if (msg.type === 'source') {
    source?.close();
    source = msg.bitmap;
    return;
  }
  if (!source) return;
  const bitmap = await processBitmap(source, msg.settings);
  ctx.postMessage({ id: msg.id, bitmap }, [bitmap]);
};
```

- [ ] **Step 3: Write processor.ts**

```ts
import { processBitmap, type ProcessSettings } from './pipeline';

export interface Processor {
  setSource(bitmap: ImageBitmap): void;
  process(settings: ProcessSettings): Promise<ImageBitmap>;
  dispose(): void;
}

function createWorkerProcessor(): Processor {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  let nextId = 1;
  const pending = new Map<number, (b: ImageBitmap) => void>();
  worker.onmessage = (e: MessageEvent<{ id: number; bitmap: ImageBitmap }>) => {
    pending.get(e.data.id)?.(e.data.bitmap);
    pending.delete(e.data.id);
  };
  return {
    setSource(bitmap) {
      worker.postMessage({ type: 'source', bitmap }, [bitmap]);
    },
    process(settings) {
      const id = nextId++;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        worker.postMessage({ type: 'process', id, settings });
      });
    },
    dispose() {
      worker.terminate();
      pending.clear();
    },
  };
}

function createMainThreadProcessor(): Processor {
  let source: ImageBitmap | null = null;
  return {
    setSource(bitmap) {
      source?.close();
      source = bitmap;
    },
    async process(settings) {
      if (!source) throw new Error('no source image set');
      return processBitmap(source, settings);
    },
    dispose() {
      source?.close();
      source = null;
    },
  };
}

export function createProcessor(): Processor {
  const workerCapable =
    typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
  return workerCapable ? createWorkerProcessor() : createMainThreadProcessor();
}
```

- [ ] **Step 4: Typecheck and full test suite**

Run: `npm run build` → Expected: no type errors.
Run: `npm test` → Expected: all prior tests still pass.

- [ ] **Step 5: Commit**

```bash
git add src/processing/pipeline.ts src/processing/worker.ts src/processing/processor.ts
git commit -m "feat: processing pipeline with worker facade and fallbacks"
```

---

### Task 12: UI shell — styles, toast, wake lock

**Files:**
- Create: `src/ui/toast.ts`, `src/wakelock.ts`
- Modify: `src/style.css` (replace skeleton with the full stylesheet)

**Interfaces:**
- Consumes: DOM, `navigator.wakeLock`.
- Produces: `showToast(message: string): void`; `holdWakeLock(): void`, `releaseWakeLock(): void` (idempotent; auto re-acquires on `visibilitychange` while held; silently no-ops where unsupported). CSS class contract used by Tasks 14–15: `.library`, `.lib-header`, `.lib-grid`, `.lib-item`, `.lib-delete`, `.lib-empty`, `.add-btn`, `.session`, `.viewport`, `.vp-inner`, `.grid-overlay`, `.chrome`, `.chrome-top`, `.chrome-bottom`, `.back-btn`, `.stages`, `.stage-btn`, `.active`, `.treatments`, `.treat-btn`, `.on`, `.tune`, `.tune-row`, `.hidden`, `.toast`.

- [ ] **Step 1: Write src/ui/toast.ts**

```ts
export function showToast(message: string): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.append(el);
  setTimeout(() => el.remove(), 3500);
}
```

- [ ] **Step 2: Write src/wakelock.ts**

```ts
let sentinel: WakeLockSentinel | null = null;
let held = false;
let bound = false;

async function acquire(): Promise<void> {
  try {
    sentinel = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch {
    sentinel = null; // denied or unsupported: degrade silently
  }
}

export function holdWakeLock(): void {
  held = true;
  if (!bound) {
    bound = true;
    document.addEventListener('visibilitychange', () => {
      if (held && document.visibilityState === 'visible') void acquire();
    });
  }
  void acquire();
}

export function releaseWakeLock(): void {
  held = false;
  void sentinel?.release();
  sentinel = null;
}
```

- [ ] **Step 3: Replace src/style.css with the full stylesheet**

```css
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { height: 100%; }
body {
  background: #111;
  color: #eee;
  font-family: system-ui, -apple-system, sans-serif;
  overscroll-behavior: none;
}
#app { height: 100%; }
button { font: inherit; color: inherit; background: none; border: none; cursor: pointer; }
.hidden { display: none !important; }

/* ---------- library ---------- */
.library {
  height: 100%;
  overflow-y: auto;
  padding: env(safe-area-inset-top) 16px calc(16px + env(safe-area-inset-bottom));
}
.lib-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 0;
}
.lib-header h1 { font-size: 1.2rem; font-weight: 600; }
.add-btn {
  background: #2b6cb0;
  border-radius: 10px;
  padding: 10px 16px;
  font-weight: 600;
}
.lib-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 10px;
}
.lib-item { position: relative; aspect-ratio: 1; border-radius: 8px; overflow: hidden; }
.lib-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
.lib-delete {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.6);
  line-height: 1;
}
.lib-empty { color: #888; text-align: center; margin-top: 40vh; transform: translateY(-50%); }

/* ---------- session ---------- */
.session { height: 100%; position: relative; overflow: hidden; }
.viewport {
  position: absolute;
  inset: 0;
  touch-action: none;
  overflow: hidden;
  background: #000;
}
.vp-inner { position: absolute; transform-origin: 0 0; }
.vp-inner canvas { width: 100%; height: 100%; display: block; }
.grid-overlay { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.grid-overlay path { stroke: rgba(255, 90, 90, 0.85); stroke-width: 1px; vector-effect: non-scaling-stroke; fill: none; }

.chrome { position: absolute; inset: 0; pointer-events: none; }
.chrome-top {
  position: absolute;
  top: 0; left: 0; right: 0;
  padding: calc(8px + env(safe-area-inset-top)) 12px 8px;
  background: linear-gradient(rgba(0, 0, 0, 0.6), transparent);
  pointer-events: auto;
}
.chrome-bottom {
  position: absolute;
  bottom: 0; left: 0; right: 0;
  padding: 8px 12px calc(12px + env(safe-area-inset-bottom));
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.7));
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.back-btn { padding: 8px 12px; border-radius: 8px; background: rgba(0, 0, 0, 0.4); }

.treatments { display: flex; gap: 8px; justify-content: center; }
.treat-btn, .tune {
  min-width: 56px;
  min-height: 40px;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.12);
  font-size: 0.85rem;
}
.treat-btn.on { background: #2b6cb0; }

.tune-row { display: flex; align-items: center; gap: 10px; }
.tune-row input[type='range'] { flex: 1; accent-color: #2b6cb0; }
.tune-row output { font-variant-numeric: tabular-nums; font-size: 0.85rem; min-width: 4ch; }

.stages { display: flex; gap: 8px; }
.stage-btn {
  flex: 1;
  min-height: 48px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.12);
  font-weight: 600;
}
.stage-btn.active { background: #2b6cb0; }

/* ---------- toast ---------- */
.toast {
  position: fixed;
  left: 50%;
  bottom: calc(24px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  background: #333;
  color: #fff;
  padding: 10px 16px;
  border-radius: 10px;
  max-width: 85vw;
  z-index: 10;
}
```

- [ ] **Step 4: Typecheck and test**

Run: `npm run build` → Expected: no type errors.
Run: `npm test` → Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/ui/toast.ts src/wakelock.ts src/style.css
git commit -m "feat: stylesheet, toast, wake lock helpers"
```

---

### Task 13: Viewport component (`ui/viewport.ts`)

Displays a processed bitmap fitted and centered in its container; pan/pinch-zoom via pointer events; wheel zoom on desktop; double-tap/double-click resets; a clean single tap fires `onTap` (chrome toggle). Grid overlay is an SVG sibling of the canvas inside the transformed wrapper, so it sticks to the image.

**Files:**
- Create: `src/ui/viewport.ts`

**Interfaces:**
- Consumes: `Transform` from `src/state.ts`; `IDENTITY`, `zoomAt`, `panBy` from `src/ui/transform.ts`.
- Produces:
  - `interface Viewport { el: HTMLElement; setBitmap(b: ImageBitmap): void; setGrid(on: boolean): void; setTransform(t: Transform): void; getTransform(): Transform; destroy(): void }`
  - `createViewport(callbacks: { onTap: () => void; onTransformChange: (t: Transform) => void }): Viewport`

- [ ] **Step 1: Write the component**

```ts
import type { Transform } from '../state';
import { IDENTITY, zoomAt, panBy } from './transform';

export interface Viewport {
  el: HTMLElement;
  setBitmap(b: ImageBitmap): void;
  setGrid(on: boolean): void;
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
  grid.innerHTML = '<path d="M1 0V3 M2 0V3 M0 1H3 M0 2H3"/>';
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
        setTimeout(() => {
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
    setGrid(on) {
      grid.classList.toggle('hidden', !on);
    },
    setTransform(next) {
      t = next;
      apply();
    },
    getTransform: () => t,
    destroy() {
      ro.disconnect();
      bitmap?.close();
      el.remove();
    },
  };
}
```

- [ ] **Step 2: Typecheck and test**

Run: `npm run build` → Expected: no type errors.
Run: `npm test` → Expected: all tests pass.

- [ ] **Step 3: Commit**

```bash
git add src/ui/viewport.ts
git commit -m "feat: pan/zoom viewport with grid overlay and tap detection"
```

---

### Task 14: Library view and app boot (`ui/library.ts`, `main.ts`)

**Files:**
- Create: `src/ui/library.ts`
- Modify: `src/main.ts` (replace placeholder)

**Interfaces:**
- Consumes: `openDb`, `listImages`, `addImage`, `deleteImage`, `getImage`, `touchImage` (db); `makeThumbnail` (downscale); `showToast`; `loadSession` (session store); `initialSettings`, `SessionSettings` (state).
- Produces:
  - `renderLibrary(root: HTMLElement, db: IDBDatabase, openImage: (id: string) => void): Promise<void>`
  - `src/main.ts` exposes app boot + a `navigate` shape used by Task 15: `openSession(imageId: string)` and `openLibrary()`. Task 15 creates `src/ui/session.ts` exporting `renderSession(root: HTMLElement, db: IDBDatabase, settings: SessionSettings, goBack: () => void): Promise<void>`; until then main.ts uses a temporary stub for it (removed in Task 15).

- [ ] **Step 1: Write src/ui/library.ts**

```ts
import {
  listImages, addImage, deleteImage, MAX_IMAGES, type StoredImage,
} from '../store/db';
import { makeThumbnail, decodeScaled, MAX_PROCESS_SIDE } from '../processing/downscale';
import { showToast } from './toast';

export async function renderLibrary(
  root: HTMLElement,
  db: IDBDatabase,
  openImage: (id: string) => void,
): Promise<void> {
  root.innerHTML = `
    <div class="library">
      <header class="lib-header">
        <h1>mobile_draw</h1>
        <button class="add-btn">Add image</button>
        <input type="file" accept="image/*" class="hidden">
      </header>
      <div class="lib-grid"></div>
      <p class="lib-empty hidden">Add a photo to start a blur study.</p>
    </div>
  `;
  const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
  const grid = root.querySelector<HTMLElement>('.lib-grid')!;
  const empty = root.querySelector<HTMLElement>('.lib-empty')!;

  root.querySelector('.add-btn')!.addEventListener('click', () => input.click());

  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) void addFile(file);
  });

  async function addFile(file: Blob): Promise<void> {
    let thumbnail: Blob;
    try {
      // decodeScaled doubles as decodability validation before storing.
      (await decodeScaled(file, MAX_PROCESS_SIDE)).close();
      thumbnail = await makeThumbnail(file);
    } catch {
      showToast("Couldn't read this image.");
      return;
    }
    try {
      const { added, evicted } = await addImage(db, file, thumbnail);
      if (evicted) showToast(`Library is capped at ${MAX_IMAGES}; removed the oldest image.`);
      openImage(added.id);
    } catch {
      showToast('Storage is full — delete some images and try again.');
    }
  }

  function itemEl(img: StoredImage): HTMLElement {
    const item = document.createElement('div');
    item.className = 'lib-item';
    const thumb = document.createElement('img');
    thumb.src = URL.createObjectURL(img.thumbnail);
    thumb.alt = 'reference image';
    thumb.addEventListener('click', () => openImage(img.id));
    const del = document.createElement('button');
    del.className = 'lib-delete';
    del.textContent = '✕';
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Delete this image?')) return;
      await deleteImage(db, img.id);
      URL.revokeObjectURL(thumb.src);
      item.remove();
      empty.classList.toggle('hidden', grid.children.length > 0);
    });
    item.append(thumb, del);
    return item;
  }

  const images = await listImages(db);
  for (const img of images) grid.append(itemEl(img));
  empty.classList.toggle('hidden', images.length > 0);
}
```

- [ ] **Step 2: Rewrite src/main.ts**

```ts
import { openDb, getImage } from './store/db';
import { loadSession } from './store/session';
import { initialSettings, type SessionSettings } from './state';
import { renderLibrary } from './ui/library';
import { renderSession } from './ui/session';

const root = document.getElementById('app')!;

async function boot(): Promise<void> {
  const db = await openDb();

  function openLibrary(): void {
    void renderLibrary(root, db, openSession);
  }

  function openSession(imageId: string): void {
    // Reuse the saved session when it belongs to this image (multi-day
    // drawing); otherwise start fresh at the blurriest stage.
    const saved = loadSession(localStorage);
    const settings: SessionSettings =
      saved && saved.imageId === imageId ? saved : initialSettings(imageId);
    void renderSession(root, db, settings, openLibrary);
  }

  const saved = loadSession(localStorage);
  if (saved && (await getImage(db, saved.imageId))) {
    openSession(saved.imageId);
  } else {
    openLibrary();
  }
}

void boot();
```

For this task only, also create a stub `src/ui/session.ts` so the build passes (fully replaced in Task 15):

```ts
import type { SessionSettings } from '../state';

export async function renderSession(
  root: HTMLElement,
  _db: IDBDatabase,
  settings: SessionSettings,
  goBack: () => void,
): Promise<void> {
  root.innerHTML = `<div class="session"><button class="back-btn">← Library</button>
    <p style="padding:16px">Session for ${settings.imageId} (Task 15)</p></div>`;
  root.querySelector('.back-btn')!.addEventListener('click', goBack);
}
```

- [ ] **Step 3: Typecheck, test, and smoke in the browser**

Run: `npm run build` → Expected: no type errors.
Run: `npm test` → Expected: all tests pass.
Run: `npm run dev`, open the printed URL on desktop → Expected: library renders with empty hint; adding an image shows the Task 15 stub; reload returns to library (no saved full session yet — the stub doesn't save one); delete works with confirm.

- [ ] **Step 4: Commit**

```bash
git add src/ui/library.ts src/ui/session.ts src/main.ts
git commit -m "feat: library view, add/delete flow, app boot with resume"
```

---

### Task 15: Session view (`ui/session.ts`)

The easel screen: viewport + chrome (back button, treatments row, tune slider, stage bar), stage precompute cache, wake lock, persistence on every change.

**Files:**
- Modify: `src/ui/session.ts` (replace the Task 14 stub entirely)

**Interfaces:**
- Consumes: `getImage`, `touchImage` (db); `decodeScaled`, `MAX_PROCESS_SIDE` (downscale); `createProcessor`, `ProcessSettings` (processor/pipeline); `STAGE_PCTS`, `SLIDER_MAX_PCT`, `activeStageIndex` (stages); `cycleNotan`, `SessionSettings` (state); `saveSession` (session store); `createViewport` (viewport); `holdWakeLock`, `releaseWakeLock` (wakelock); `showToast` (toast).
- Produces: `renderSession(root: HTMLElement, db: IDBDatabase, settings: SessionSettings, goBack: () => void): Promise<void>` — same signature the Task 14 stub declared.

- [ ] **Step 1: Write the full session view**

```ts
import { getImage, touchImage } from '../store/db';
import { decodeScaled, MAX_PROCESS_SIDE } from '../processing/downscale';
import { createProcessor } from '../processing/processor';
import type { ProcessSettings } from '../processing/pipeline';
import { STAGE_PCTS, SLIDER_MAX_PCT, activeStageIndex } from '../processing/stages';
import { cycleNotan, type SessionSettings } from '../state';
import { saveSession } from '../store/session';
import { createViewport } from './viewport';
import { holdWakeLock, releaseWakeLock } from '../wakelock';
import { showToast } from './toast';

const SLIDER_DEBOUNCE_MS = 150;

export async function renderSession(
  root: HTMLElement,
  db: IDBDatabase,
  settings: SessionSettings,
  goBack: () => void,
): Promise<void> {
  const stored = await getImage(db, settings.imageId);
  if (!stored) {
    showToast('Image not found.');
    goBack();
    return;
  }

  let source: ImageBitmap;
  try {
    source = await decodeScaled(stored.original, MAX_PROCESS_SIDE);
  } catch {
    showToast("Couldn't read this image.");
    goBack();
    return;
  }
  void touchImage(db, settings.imageId);

  root.innerHTML = `
    <div class="session">
      <div class="chrome">
        <div class="chrome-top"><button class="back-btn">← Library</button></div>
        <div class="chrome-bottom">
          <div class="treatments">
            <button class="treat-btn" data-treat="grayscale">B/W</button>
            <button class="treat-btn" data-treat="notan">Notan</button>
            <button class="treat-btn" data-treat="grid">Grid</button>
            <button class="tune">Tune</button>
          </div>
          <div class="tune-row hidden">
            <input type="range" min="0" max="${SLIDER_MAX_PCT}" step="0.05">
            <output></output>
          </div>
          <div class="stages">
            ${STAGE_PCTS.map((_, i) => `<button class="stage-btn" data-stage="${i}">${i + 1}</button>`).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
  const sessionEl = root.querySelector<HTMLElement>('.session')!;
  const chrome = root.querySelector<HTMLElement>('.chrome')!;
  const tuneRow = root.querySelector<HTMLElement>('.tune-row')!;
  const slider = root.querySelector<HTMLInputElement>('input[type=range]')!;
  const sliderOut = root.querySelector<HTMLOutputElement>('output')!;

  const viewport = createViewport({
    onTap: () => chrome.classList.toggle('hidden'),
    onTransformChange: (t) => {
      settings.transform = t;
      persist();
    },
  });
  sessionEl.prepend(viewport.el);
  viewport.setTransform(settings.transform);
  viewport.setGrid(settings.gridOn);

  const processor = createProcessor();
  processor.setSource(source); // transfers ownership

  // Cache the five stage bitmaps for the current treatment combo; cleared
  // (and bitmaps closed) whenever a treatment changes to bound memory.
  const stageCache = new Map<number, ImageBitmap>();
  let renderSeq = 0;

  function currentProcess(): ProcessSettings {
    return {
      blurPct: settings.blurPct,
      grayscale: settings.grayscale,
      notanLevels: settings.notanLevels,
    };
  }

  async function show(): Promise<void> {
    const seq = ++renderSeq;
    const stage = activeStageIndex(settings.blurPct);
    let bmp = stage !== null ? stageCache.get(stage) : undefined;
    let owned = false; // true when bmp is NOT owned by the cache
    if (!bmp) {
      bmp = await processor.process(currentProcess());
      if (seq !== renderSeq) {
        bmp.close();
        return;
      }
      if (stage !== null) stageCache.set(stage, bmp);
      else owned = true; // off-preset slider value: not cached
    }
    // The viewport closes whatever it is handed, so give it a copy and
    // keep (or close) the original according to ownership.
    const copy = await createImageBitmap(bmp);
    if (owned) bmp.close();
    viewport.setBitmap(copy);
  }

  // Generation counter: in-flight precomputes from a previous treatment
  // combo must not land in the fresh cache.
  let cacheGen = 0;
  function clearCache(): void {
    cacheGen++;
    for (const b of stageCache.values()) b.close();
    stageCache.clear();
  }

  function precomputeStages(): void {
    const gen = cacheGen;
    for (const pct of STAGE_PCTS) {
      const stage = activeStageIndex(pct)!;
      if (stageCache.has(stage)) continue;
      void processor
        .process({ ...currentProcess(), blurPct: pct })
        .then((bmp) => {
          if (gen !== cacheGen || stageCache.has(stage)) bmp.close();
          else stageCache.set(stage, bmp);
        });
    }
  }

  function persist(): void {
    saveSession(localStorage, settings);
  }

  function syncControls(): void {
    const stage = activeStageIndex(settings.blurPct);
    root.querySelectorAll<HTMLButtonElement>('.stage-btn').forEach((b, i) => {
      b.classList.toggle('active', i === stage);
    });
    const notanBtn = root.querySelector<HTMLButtonElement>('[data-treat=notan]')!;
    notanBtn.classList.toggle('on', settings.notanLevels !== 0);
    notanBtn.textContent = settings.notanLevels === 0 ? 'Notan' : `Notan ${settings.notanLevels}`;
    root.querySelector('[data-treat=grayscale]')!.classList.toggle('on', settings.grayscale);
    root.querySelector('[data-treat=grid]')!.classList.toggle('on', settings.gridOn);
    slider.value = String(settings.blurPct);
    sliderOut.textContent = `${settings.blurPct.toFixed(2)}%`;
  }

  function applyChange(): void {
    syncControls();
    persist();
    void show();
  }

  root.querySelectorAll<HTMLButtonElement>('.stage-btn').forEach((b) => {
    b.addEventListener('click', () => {
      settings.blurPct = STAGE_PCTS[Number(b.dataset.stage)];
      applyChange();
    });
  });

  root.querySelector('[data-treat=grayscale]')!.addEventListener('click', () => {
    settings.grayscale = !settings.grayscale;
    clearCache();
    applyChange();
    precomputeStages();
  });

  root.querySelector('[data-treat=notan]')!.addEventListener('click', () => {
    settings.notanLevels = cycleNotan(settings.notanLevels);
    clearCache();
    applyChange();
    precomputeStages();
  });

  root.querySelector('[data-treat=grid]')!.addEventListener('click', () => {
    settings.gridOn = !settings.gridOn;
    viewport.setGrid(settings.gridOn);
    applyChange();
  });

  root.querySelector('.tune')!.addEventListener('click', () => {
    tuneRow.classList.toggle('hidden');
  });

  let sliderTimer: ReturnType<typeof setTimeout> | undefined;
  slider.addEventListener('input', () => {
    settings.blurPct = Number(slider.value);
    sliderOut.textContent = `${settings.blurPct.toFixed(2)}%`;
    clearTimeout(sliderTimer);
    sliderTimer = setTimeout(applyChange, SLIDER_DEBOUNCE_MS);
  });

  root.querySelector('.back-btn')!.addEventListener('click', () => {
    releaseWakeLock();
    clearCache();
    processor.dispose();
    viewport.destroy();
    goBack();
  });

  holdWakeLock();
  syncControls();
  await show();
  precomputeStages();
}
```

- [ ] **Step 2: Typecheck and test**

Run: `npm run build` → Expected: no type errors.
Run: `npm test` → Expected: all tests pass.

- [ ] **Step 3: Desktop smoke test**

Run: `npm run dev`, open on desktop. Expected: add a photo → session opens at stage 1 (heavily blurred); stage buttons switch instantly after first precompute; slider fine-adjusts; B/W, Notan (2→3→4→off), Grid all work; wheel-zoom and drag pan; double-click resets; single click toggles chrome; reload resumes the same image/stage/treatments; back returns to library.

- [ ] **Step 4: Commit**

```bash
git add src/ui/session.ts
git commit -m "feat: session view with stage cache, treatments, persistence"
```

---

### Task 16: On-device manual verification

**Files:** none (verification only; fix-up commits allowed).

**Interfaces:**
- Consumes: the complete app from Tasks 1–15.
- Produces: a verified v1. Any bug found here gets a fix commit before Task 17.

- [ ] **Step 1: Serve over LAN**

Run: `npm run dev` (already `--host`). Note the network URL, open it in the phone's browser (same Wi-Fi). Note: wake lock needs HTTPS or localhost — over plain LAN HTTP it will silently degrade; verify wake lock after deploying (Task 17) instead.

- [ ] **Step 2: Walk the checklist on the phone**

- Library renders; "Add image" offers camera and photo library.
- Adding a portrait photo opens the session at stage 1: no facial detail, big value masses only readable.
- Stages 1→5 step from masses to fully sharp; stage 5 is pixel-sharp.
- Tune slider changes blur smoothly (after ~150ms debounce), stage highlight clears when off-preset.
- B/W, Notan 2/3/4, Grid each toggle correctly; notan on a blurred stage shows grouped masses.
- Pinch-zoom anchors under fingers; pan works; double-tap resets; grid sticks to the image while zoomed.
- Single tap hides all chrome; tap again restores it.
- Close the browser, reopen the site: same image, stage, treatments, zoom restored.
- Delete an image from the library (confirm dialog); library updates.
- Rotate the phone: layout stays usable in landscape.
- Desktop browser: same flows with mouse (wheel zoom, drag pan, double-click reset).

- [ ] **Step 3: Fix anything broken**

Each fix follows red/green where the bug is in tested logic; glue fixes get a manual re-check. Commit fixes individually:

```bash
git add -A
git commit -m "fix: <description>"
```

---

### Task 17: GitHub repo and Pages deploy

**Files:**
- Create: `.github/workflows/deploy.yml`, `README.md`

**Interfaces:**
- Consumes: the verified app; `gh` CLI authenticated as the user.
- Produces: a public GitHub repo `mobile_draw` with CI deploys to `https://<user>.github.io/mobile_draw/`.

- [ ] **Step 1: Create the workflow**

`.github/workflows/deploy.yml`:
```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - id: deployment
        uses: actions/deploy-pages@v4
```

- [ ] **Step 2: Write a short README.md**

```markdown
# mobile_draw

Progressive-blur drawing reference tool. Load a photo, draw it from the
blurriest stage to the sharpest — the digital version of squinting.

- Five blur stages (4/2/1/0.5/0% of longest side) + fine-adjust slider
- Grayscale, notan (2–4 values), 3×3 grid overlay
- Pinch-zoom/pan, tap to hide chrome, screen wake lock
- Everything stays on your device (IndexedDB); no server

Spec: `docs/superpowers/specs/2026-08-17-mobile-draw-design.md`

## Develop

    npm install
    npm run dev      # LAN-visible dev server
    npm test         # vitest unit suite
    npm run build    # typecheck + production build

Deploys to GitHub Pages from `main` via Actions.
```

- [ ] **Step 3: Create the repo and push**

Note: GitHub Pages on a free personal account requires a **public** repo. The app's images never leave the device, so only the code is public. Confirm with the user before creating if anything about that feels off.

```bash
git add .github/workflows/deploy.yml README.md
git commit -m "chore: pages deploy workflow and readme"
gh repo create mobile_draw --public --source . --push
```

- [ ] **Step 4: Enable Pages (workflow build type) and verify deploy**

```bash
gh api "repos/{owner}/mobile_draw/pages" -X POST -f build_type=workflow || true
gh run watch
```

Expected: workflow green. Open `https://<user>.github.io/mobile_draw/` on the phone: app loads, add an image, verify wake lock now holds (screen stays on past its normal sleep timeout during a session).

- [ ] **Step 5: Final commit check**

Run: `git status` → Expected: clean tree, everything pushed.
