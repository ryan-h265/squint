import pearlUrl from '../assets/pearl-earring.jpg';

export function showHelpModal(): void {
  if (document.querySelector('.modal-backdrop')) return;

  const container = document.createElement('div');
  container.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal" role="dialog" aria-modal="true" aria-label="How to use Squint">
        <button class="modal-close" aria-label="Close">✕</button>
        <h2>Draw the blur</h2>
        <p>Squint shows your reference at five blur levels. Start drawing from the blurriest stage and refine as you sharpen — the digital version of squinting at your subject.</p>
        <div class="help-strip">
          <figure><img src="${pearlUrl}" alt="Example portrait, heavily blurred" style="filter: blur(7px)"><figcaption>Stage 1 — big masses</figcaption></figure>
          <figure><img src="${pearlUrl}" alt="Example portrait, lightly blurred" style="filter: blur(2px)"><figcaption>Stage 3 — value groups</figcaption></figure>
          <figure><img src="${pearlUrl}" alt="Example portrait, sharp"><figcaption>Stage 5 — detail</figcaption></figure>
        </div>
        <h3>The method</h3>
        <ol>
          <li>Add a photo — a portrait works best.</li>
          <li>Stage 1: block in the 3–5 big value masses. Placement and proportion only — no features.</li>
          <li>Stages 2–3: separate the value groups; find the gesture and tilts.</li>
          <li>Stages 4–5: sharpen edges and add detail — only where the drawing needs it.</li>
          <li>Resist peeking ahead: if you can't see it at this stage, you don't need it yet.</li>
        </ol>
        <h3>Controls</h3>
        <ul>
          <li><b>1–5</b> — blur stages, blurriest to sharp</li>
          <li><b>Tune</b> — fine blur slider</li>
          <li><b>B/W</b> — grayscale, for judging values</li>
          <li><b>Notan</b> — flatten to 2–4 values, for value grouping</li>
          <li><b>Grid</b> — 3×3 / 4×4 / 6×6 overlay, for placement</li>
          <li><b>180°</b> — flip the image upside down</li>
          <li><b>Adjust</b> — brightness, contrast, and levels (black/white point, gamma)</li>
          <li><b>Clip</b> — tints the brightest values red and darkest blue, to find highlights and core shadows</li>
          <li><b>Pinch / drag</b> — zoom and pan; <b>double-tap</b> resets</li>
          <li><b>Tap the image</b> — hide or show the controls</li>
        </ul>
        <h3>Tips</h3>
        <ul>
          <li>Work big to small — a likeness lives in the big shapes, not the eyelashes.</li>
          <li>Check your value grouping against Notan 2.</li>
          <li>Place features with the grid before drawing them.</li>
          <li>Stuck seeing "a face" instead of shapes? Flip it 180° and draw it upside down.</li>
          <li>Your screen stays awake during a session, and images never leave your device.</li>
        </ul>
        <p class="help-credit">Example: Johannes Vermeer, <i>Girl with a Pearl Earring</i> (c. 1665, public domain).</p>
      </div>
    </div>
  `;
  document.body.append(container);

  const backdrop = container.querySelector<HTMLElement>('.modal-backdrop')!;

  function close(): void {
    document.removeEventListener('keydown', onKeydown);
    container.remove();
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') close();
  }

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  container.querySelector('.modal-close')!.addEventListener('click', close);
  document.addEventListener('keydown', onKeydown);
}
