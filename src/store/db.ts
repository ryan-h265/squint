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

// crypto.randomUUID exists only in secure contexts (HTTPS/localhost); the
// fallback keeps adds working over plain-HTTP LAN during development.
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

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
    id: newId(),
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
