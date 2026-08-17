# Squint — progressive-blur drawing reference tool

**Date:** 2026-08-17
**Status:** Approved design, pre-implementation
**Name:** Squint (repo: ryan-h265/squint)

## Overview

A mobile-first, desktop-compatible static website for drawing practice. The user
loads a photo (typically a portrait), and the app presents it at five blur
levels, from "only the big value masses are visible" down to fully sharp. The
artist draws from the blurriest stage first, blocking in large shapes, then
steps through progressively sharper stages to refine — the digital analogue of
squinting, as taught in William F. Martin's "Progressive Focus Method" and
Clive Bryant's "Blur Method".

Single user (Ryan), personal tool. No accounts, no backend: images never leave
the device. Recent images persist in the browser so a multi-day drawing resumes
without re-picking the photo.

## Background research (summary)

- Practitioners use **4–6 blur levels**; guidance on amounts is qualitative:
  the heaviest blur should erase all detail while keeping 3–5 big value masses
  readable; the final stage is fully sharp. No published numeric recipe exists,
  so this app defines its own scale (percent of image longest side).
- **Gaussian blur** is the standard treatment. **Grayscale-first** is
  near-universal for value study. **Notan** apps quantize to 2–4 values.
- Existing tools (Drawing from References, Color Study, Value Study, NotanIzer,
  PureRef) each cover pieces, but none offers a staged progressive-blur
  workflow.

## Goals

1. Load an image from the phone camera/library or a desktop file picker.
2. View it at five preset blur stages with instant switching, plus a
   fine-adjust slider.
3. Composable treatments: grayscale, notan (2–4 values), grid overlay
   (3×3 / 4×4 / 6×6).
4. Comfortable at the easel: pinch-zoom/pan, tap-to-hide chrome, screen wake
   lock.
5. Remember recent images and the last session state on the same device.

## Non-goals (v1)

- No accounts, sync, or server-side anything.
- No timed/guided sessions, no horizontal flip (explicitly deferred).
- No PWA/offline install (candidate for later).
- No Playwright/e2e suite (unit tests only; UI verified by hand on-device).

## Tech stack

- **Vanilla TypeScript + Vite.** No framework, no runtime dependencies (one
  small vendored blur function as fallback, see Processing).
- **Hosting:** GitHub Pages via a GitHub Actions workflow that builds and
  deploys on push to `main`. Vite `base` set to the repo subpath. Pages
  provides the HTTPS required by the Wake Lock API.
- **Tests:** Vitest (+ `fake-indexeddb` for the store).

## UX

### Screens

**Library (home).**
- Grid of recent-image thumbnails, most recently opened first.
- Prominent "Add image" button → `<input type="file" accept="image/*">`
  (native picker: camera or photo library on mobile).
- Each thumbnail has a delete affordance (with confirm).
- Tapping a thumbnail opens the Session view for that image.

**Session (easel view).**
- Image fills the viewport.
- **Unified blur model:** blur level is one continuous value from max to 0;
  the five stages are snap points on that scale.
- Bottom bar: **five stage buttons**, blurriest → sharp. Fixed radii in v1
  (the slider is the escape hatch, not per-stage configuration):
  **4% / 2% / 1% / 0.5% / 0%** of the image's longest side.
- **Fine-adjust slider** behind a "tune" control; dragging it moves the same
  continuous blur value the stages snap to. Range **0–5%** of longest side
  (slightly past the blurriest preset). Recompute is debounced. The slider is
  sized as a proper mobile touch target (~44px tall control, ~28px thumb).
- **Treatments row:**
  - Grayscale toggle.
  - Notan control: picker row (Off/2/3/4), not a cycle.
  - Grid control: picker (off / 3×3 / 4×4 / 6×6 overlay), not a plain on/off
    toggle.
  - Adjust control: picker row of five level sliders (brightness, contrast,
    black point, white point, gamma) plus a Clip toggle chip (tints the
    brightest values red and darkest blue to find highlight/shadow clipping)
    and a Reset chip.
  - Fixed compose order: **adjust → blur → grayscale → notan → clip preview**,
    so notan groups the blurred (and level-adjusted) masses, and the clip
    preview tints the final composited values. Notan output is inherently
    grayscale regardless of the grayscale toggle.
- **Gestures:** pinch-zoom and pan; double-tap resets the view; single tap on
  the image hides/shows all controls.
- **Wake lock** held while the Session view is open; re-acquired on
  `visibilitychange`.
- Back control returns to the Library.
- **Help modal:** a `?` button in the Library header and the Session top bar
  opens a help modal with a method guide, a controls reference, tips, and a
  public-domain example portrait shown at three blur levels.

### Resume behaviour

On launch, if a previous session exists, the app reopens directly to that
image with the same stage, treatments, and zoom/pan. Otherwise it opens the
Library.

## Architecture

Four modules plus an entry point. Unidirectional data flow: user action →
update a single state object → `render()`. No reactive machinery.

### `processing/`

Pure core: `(sourceBitmap, {blurPct, grayscale, notanLevels, adjust, clipPreview}) → bitmap`.

- **Adjust (pre-step):** a single combined LUT (levels remap → gamma →
  contrast → brightness) applied before blur; skipped entirely at identity
  settings.
- **Blur:** canvas 2D `ctx.filter = 'blur(Npx)'` (GPU-accelerated).
  `Npx = blurPct × longestSide / 100`.
- **Grayscale:** pixel pass (Rec. 709 luminance).
- **Notan:** luminance quantization into 2–4 equal-width buckets, each bucket
  rendered at its midpoint value.
- **Clip preview (post-step):** after blur/grayscale/notan, a luma histogram
  finds the darkest/brightest ~10% of pixels and tints them blue/red to
  reveal shadow and highlight clipping.
- Runs in a **Web Worker with OffscreenCanvas**; falls back to the main
  thread if unsupported (brief jank, identical output).
- **Feature-detect** canvas-filter support at startup; if absent, use a small
  vendored stack-blur function instead.
- **Processing copy:** on load, images are downscaled so the longest side is
  ≤ 2048px. The original blob is what gets stored; the processing copy is
  derived and never persisted.
- **Stage cache:** on opening an image (and on any treatment change), the five
  stage bitmaps for the current treatment combo are precomputed into an
  in-memory cache keyed by `(blurPct, grayscale, notanLevels)`. Stage taps hit
  the cache; slider values compute on demand, debounced.

### `store/`

IndexedDB wrapper.

- `images` object store: `{ id, originalBlob, thumbnailBlob, addedAt,
  lastOpenedAt }`. Thumbnails are ~256px JPEG, generated on add.
- **Cap: 20 images.** Adding a 21st evicts the least-recently-opened, with a
  toast informing the user.
- Session state (`lastImageId`, blur value, treatments, zoom/pan) lives in
  `localStorage` for synchronous resume on launch.

### `ui/`

- Library view, Session view, and a **viewport component**.
- Pan/zoom: a small pointer-events gesture handler (~100 lines, no library).
  The processed bitmap is drawn once per change into a canvas; pan/zoom is a
  CSS transform on that canvas, so gestures stay at 60fps.
- The grid overlay is an SVG sibling sharing the image's transform (it sticks
  to the image, not the screen).

### `wakelock.ts`

`navigator.wakeLock.request('screen')` on Session enter, release on exit,
re-acquire on `visibilitychange` (locks are silently released on app switch).

## Error handling

| Failure | Behaviour |
|---|---|
| Undecodable image file | Message: "couldn't read this image"; return to Library. |
| Storage quota exceeded | Message suggesting deleting old images; current session keeps working in memory. |
| Wake lock unavailable/denied | Silent degrade; screen may sleep, app works. |
| No OffscreenCanvas/Worker | Main-thread processing fallback. |
| No canvas `filter` support | Vendored stack-blur fallback. |

## Testing

TDD with Vitest for all pure logic:

- Stage-radius math (percent → px for a given image size).
- Notan quantization (bucket boundaries, output values, 2/3/4 levels).
- State transitions (stage snapping, treatment cycling, resume state).
- `store/` against `fake-indexeddb` (add, evict-at-20, delete, touch
  `lastOpenedAt`).

UI, gestures, wake lock, and real-device behaviour are verified manually on
the phone. No e2e suite in v1.

## Deployment

- Git repo pushed to GitHub.
- GitHub Actions workflow: on push to `main`, `vite build` → deploy to GitHub
  Pages.
- `vite.config.ts` sets `base` to the repo subpath.

## Future ideas (explicitly out of scope for v1)

- PWA install + offline.
- Timed/guided stage progression (the research found this is unfilled space
  across existing tools).
- Horizontal flip, edge-preserving simplification (à la Color Study),
  upside-down mode for the blurriest stages (Martin works stages 1–2 inverted).
