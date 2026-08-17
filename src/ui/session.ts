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
