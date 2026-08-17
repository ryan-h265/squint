import {
  listImages, addImage, deleteImage, MAX_IMAGES, type StoredImage,
} from '../store/db';
import { makeThumbnail, decodeScaled, MAX_PROCESS_SIDE } from '../processing/downscale';
import { showToast } from './toast';
import { showHelpModal } from './help';

export async function renderLibrary(
  root: HTMLElement,
  db: IDBDatabase,
  openImage: (id: string) => void,
): Promise<void> {
  root.innerHTML = `
    <div class="library">
      <header class="lib-header">
        <h1>Squint</h1>
        <button class="help-btn" aria-label="Help">?</button>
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
  root.querySelector('.help-btn')!.addEventListener('click', () => showHelpModal());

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
    } catch (err) {
      if (err instanceof DOMException && err.name === 'QuotaExceededError') {
        showToast('Storage is full — delete some images and try again.');
      } else {
        console.error('addImage failed', err);
        showToast("Couldn't save this image.");
      }
    }
  }

  function itemEl(img: StoredImage): HTMLElement {
    const item = document.createElement('div');
    item.className = 'lib-item';
    const thumb = document.createElement('img');
    thumb.src = URL.createObjectURL(img.thumbnail);
    thumb.onload = () => URL.revokeObjectURL(thumb.src);
    thumb.onerror = () => URL.revokeObjectURL(thumb.src);
    thumb.alt = 'reference image';
    thumb.addEventListener('click', () => openImage(img.id));
    const del = document.createElement('button');
    del.className = 'lib-delete';
    del.textContent = '✕';
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Delete this image?')) return;
      await deleteImage(db, img.id);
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
