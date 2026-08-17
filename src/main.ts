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
