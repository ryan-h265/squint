# Squint

Progressive-blur drawing reference tool. Load a photo, draw it from the
blurriest stage to the sharpest — the digital version of squinting.

- Five blur stages (4/2/1/0.5/0% of longest side) + fine-adjust slider
- Grayscale, notan (2–4 values), grid overlay (3×3 / 4×4 / 6×6)
- Pinch-zoom/pan, tap to hide chrome, screen wake lock
- Everything stays on your device (IndexedDB); no server

Live: https://ryan-h265.github.io/squint/

Spec: `docs/superpowers/specs/2026-08-17-mobile-draw-design.md`

## Develop

    npm install
    npm run dev      # LAN-visible dev server
    npm test         # vitest unit suite
    npm run build    # typecheck + production build

Deploys to GitHub Pages from `main` via Actions.
