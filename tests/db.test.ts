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

test('addImage works without crypto.randomUUID (insecure contexts)', async () => {
  const originalRandomUUID = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    const { added } = await addImage(db, blob('x'), blob('t'), 1000);
    expect(typeof added.id).toBe('string');
    expect(added.id.length).toBeGreaterThan(0);
    expect(await getImage(db, added.id)).not.toBeNull();
  } finally {
    if (originalRandomUUID) {
      Object.defineProperty(crypto, 'randomUUID', originalRandomUUID);
    } else {
      delete (crypto as { randomUUID?: unknown }).randomUUID;
    }
  }
});
