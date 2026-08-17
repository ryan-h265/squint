import { getImage, touchImage } from '../store/db';
import { decodeScaled, MAX_PROCESS_SIDE } from '../processing/downscale';
import { createProcessor } from '../processing/processor';
import type { ProcessSettings } from '../processing/pipeline';
import { STAGE_PCTS, SLIDER_MAX_PCT, activeStageIndex } from '../processing/stages';
import type { GridLines, NotanLevels, SessionSettings } from '../state';
import { DEFAULT_ADJUST, isIdentityAdjust, type Adjust } from '../processing/levels';
import { saveSession } from '../store/session';
import { createViewport } from './viewport';
import { holdWakeLock, releaseWakeLock } from '../wakelock';
import { showToast } from './toast';
import { showHelpModal } from './help';

const SLIDER_DEBOUNCE_MS = 150;

function formatAdjustValue(key: keyof Adjust, value: number): string {
  return key === 'blackPoint' || key === 'whitePoint' ? String(value) : value.toFixed(2);
}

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
        <div class="chrome-top">
          <button class="back-btn">← Library</button>
          <button class="help-btn" aria-label="Help">?</button>
        </div>
        <div class="chrome-bottom">
          <div class="treatments">
            <button class="treat-btn" data-treat="grayscale">B/W</button>
            <button class="treat-btn" data-treat="notan">Notan</button>
            <button class="treat-btn" data-treat="grid">Grid</button>
            <button class="treat-btn" data-treat="rotate">180°</button>
            <button class="treat-btn" data-treat="adjust">Adjust</button>
            <button class="tune">Tune</button>
          </div>
          <div class="tune-row hidden">
            <input type="range" min="0" max="${SLIDER_MAX_PCT}" step="0.05">
            <output></output>
          </div>
          <div class="notan-row picker-row hidden">
            <button class="picker-btn" data-notan="0">Off</button>
            <button class="picker-btn" data-notan="2">2</button>
            <button class="picker-btn" data-notan="3">3</button>
            <button class="picker-btn" data-notan="4">4</button>
          </div>
          <div class="grid-row picker-row hidden">
            <button class="picker-btn" data-grid="0">Off</button>
            <button class="picker-btn" data-grid="3">3×3</button>
            <button class="picker-btn" data-grid="4">4×4</button>
            <button class="picker-btn" data-grid="6">6×6</button>
          </div>
          <div class="adjust-row hidden">
            <label class="adjust-line"><span>Bright</span><input type="range" class="adj-slider" data-adjust="brightness" min="0.5" max="1.5" step="0.01"><output></output></label>
            <label class="adjust-line"><span>Contrast</span><input type="range" class="adj-slider" data-adjust="contrast" min="0.5" max="1.5" step="0.01"><output></output></label>
            <label class="adjust-line"><span>Black</span><input type="range" class="adj-slider" data-adjust="blackPoint" min="0" max="100" step="1"><output></output></label>
            <label class="adjust-line"><span>White</span><input type="range" class="adj-slider" data-adjust="whitePoint" min="155" max="255" step="1"><output></output></label>
            <label class="adjust-line"><span>Gamma</span><input type="range" class="adj-slider" data-adjust="gamma" min="0.4" max="2.5" step="0.01"><output></output></label>
            <div class="adjust-chips picker-row">
              <button class="picker-btn clip-chip">Clip</button>
              <button class="picker-btn reset-chip">Reset</button>
            </div>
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
  const notanRow = root.querySelector<HTMLElement>('.notan-row')!;
  const gridRow = root.querySelector<HTMLElement>('.grid-row')!;
  const adjustRow = root.querySelector<HTMLElement>('.adjust-row')!;
  const pickerRows = [tuneRow, notanRow, gridRow, adjustRow];
  const slider = root.querySelector<HTMLInputElement>('.tune-row input[type=range]')!;
  const sliderOut = root.querySelector<HTMLOutputElement>('.tune-row output')!;

  function toggleRow(row: HTMLElement): void {
    const wasHidden = row.classList.contains('hidden');
    for (const r of pickerRows) r.classList.add('hidden');
    if (wasHidden) row.classList.remove('hidden');
  }

  const viewport = createViewport({
    onTap: () => chrome.classList.toggle('hidden'),
    onTransformChange: (t) => {
      settings.transform = t;
      persist();
    },
  });
  sessionEl.prepend(viewport.el);
  viewport.setTransform(settings.transform);
  viewport.setGrid(settings.gridLines);
  viewport.setRotated(settings.rotated);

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
      adjust: settings.adjust,
      clipPreview: settings.clipPreview,
    };
  }

  async function show(): Promise<void> {
    const seq = ++renderSeq;
    const stage = activeStageIndex(settings.blurPct);
    let bmp = stage !== null ? stageCache.get(stage) : undefined;
    let owned = false; // true when bmp is NOT owned by the cache
    if (!bmp) {
      let result: ImageBitmap;
      try {
        result = await processor.process(currentProcess());
      } catch (err) {
        if (seq === renderSeq && !(err instanceof Error && err.message === 'processor disposed')) {
          showToast('Image processing failed.');
        }
        return;
      }
      if (seq !== renderSeq) {
        result.close();
        return;
      }
      if (stage !== null) {
        const existing = stageCache.get(stage);
        if (existing) {
          result.close();
          bmp = existing;
        } else {
          stageCache.set(stage, result);
          bmp = result;
        }
      } else {
        owned = true; // off-preset slider value: not cached
        bmp = result;
      }
    }
    // The viewport closes whatever it is handed, so give it a copy and
    // keep (or close) the original according to ownership.
    let copy: ImageBitmap;
    try {
      copy = await createImageBitmap(bmp);
    } catch {
      return; // bmp was closed by a concurrent cache clear/teardown
    }
    if (seq !== renderSeq) { copy.close(); if (owned) bmp.close(); return; }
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
        })
        .catch(() => {});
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
    root.querySelectorAll<HTMLButtonElement>('.notan-row .picker-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.notan) === settings.notanLevels);
    });
    root.querySelector('[data-treat=grayscale]')!.classList.toggle('on', settings.grayscale);
    const gridBtn = root.querySelector<HTMLButtonElement>('[data-treat=grid]')!;
    gridBtn.classList.toggle('on', settings.gridLines !== 0);
    gridBtn.textContent = settings.gridLines === 0 ? 'Grid' : `Grid ${settings.gridLines}×${settings.gridLines}`;
    root.querySelectorAll<HTMLButtonElement>('.grid-row .picker-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.grid) === settings.gridLines);
    });
    root.querySelector('[data-treat=rotate]')!.classList.toggle('on', settings.rotated);
    slider.value = String(settings.blurPct);
    sliderOut.textContent = `${settings.blurPct.toFixed(2)}%`;
    const adjustBtn = root.querySelector<HTMLButtonElement>('[data-treat=adjust]')!;
    adjustBtn.classList.toggle('on', !isIdentityAdjust(settings.adjust) || settings.clipPreview);
    root.querySelectorAll<HTMLInputElement>('.adj-slider').forEach((input) => {
      const key = input.dataset.adjust as keyof Adjust;
      const value = settings.adjust[key];
      input.value = String(value);
      const output = input.nextElementSibling as HTMLOutputElement;
      output.textContent = formatAdjustValue(key, value);
    });
    root.querySelector('.clip-chip')!.classList.toggle('active', settings.clipPreview);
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
    toggleRow(notanRow);
  });

  root.querySelectorAll<HTMLButtonElement>('.notan-row .picker-btn').forEach((b) => {
    b.addEventListener('click', () => {
      settings.notanLevels = Number(b.dataset.notan) as NotanLevels;
      clearCache();
      applyChange();
      precomputeStages();
    });
  });

  root.querySelector('[data-treat=grid]')!.addEventListener('click', () => {
    toggleRow(gridRow);
  });

  root.querySelector('[data-treat=rotate]')!.addEventListener('click', () => {
    settings.rotated = !settings.rotated;
    viewport.setRotated(settings.rotated);
    syncControls();
    persist();
  });

  root.querySelectorAll<HTMLButtonElement>('.grid-row .picker-btn').forEach((b) => {
    b.addEventListener('click', () => {
      settings.gridLines = Number(b.dataset.grid) as GridLines;
      viewport.setGrid(settings.gridLines);
      syncControls();
      persist();
    });
  });

  root.querySelector('.tune')!.addEventListener('click', () => {
    toggleRow(tuneRow);
  });

  root.querySelector('[data-treat=adjust]')!.addEventListener('click', () => {
    toggleRow(adjustRow);
  });

  let sliderTimer: ReturnType<typeof setTimeout> | undefined;
  slider.addEventListener('input', () => {
    settings.blurPct = Number(slider.value);
    sliderOut.textContent = `${settings.blurPct.toFixed(2)}%`;
    clearTimeout(sliderTimer);
    sliderTimer = setTimeout(applyChange, SLIDER_DEBOUNCE_MS);
  });

  let adjustSliderTimer: ReturnType<typeof setTimeout> | undefined;
  root.querySelectorAll<HTMLInputElement>('.adj-slider').forEach((input) => {
    const key = input.dataset.adjust as keyof Adjust;
    const output = input.nextElementSibling as HTMLOutputElement;
    input.addEventListener('input', () => {
      const value = Number(input.value);
      settings.adjust[key] = value;
      output.textContent = formatAdjustValue(key, value);
      clearTimeout(adjustSliderTimer);
      adjustSliderTimer = setTimeout(() => {
        clearCache();
        applyChange();
        precomputeStages();
      }, SLIDER_DEBOUNCE_MS);
    });
  });

  root.querySelector('.clip-chip')!.addEventListener('click', () => {
    settings.clipPreview = !settings.clipPreview;
    clearCache();
    applyChange();
    precomputeStages();
  });

  root.querySelector('.reset-chip')!.addEventListener('click', () => {
    settings.adjust = { ...DEFAULT_ADJUST };
    settings.clipPreview = false;
    clearCache();
    applyChange();
    precomputeStages();
  });

  root.querySelector('.help-btn')!.addEventListener('click', () => showHelpModal());

  root.querySelector('.back-btn')!.addEventListener('click', () => {
    renderSeq++;
    clearTimeout(sliderTimer);
    clearTimeout(adjustSliderTimer);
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
