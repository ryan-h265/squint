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
  storage.setItem('squint.session', '{not json');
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
    { ...good, gridLines: 5 },
    { ...good, gridLines: true },
    { ...good, adjust: { ...good.adjust, gamma: 9 } },
    { ...good, clipPreview: 'yes' },
    { ...good, rotated: 'up' },
  ]) {
    storage.setItem('squint.session', JSON.stringify(bad));
    expect(loadSession(storage)).toBeNull();
  }
});

test('defaults rotated to false for sessions saved before the field existed', () => {
  const storage = memStorage();
  const { rotated, ...legacy } = initialSettings('img-1');
  storage.setItem('squint.session', JSON.stringify(legacy));
  expect(loadSession(storage)).toEqual({ ...legacy, rotated: false });
});

test('clearSession removes the entry', () => {
  const storage = memStorage();
  saveSession(storage, initialSettings('img-1'));
  clearSession(storage);
  expect(loadSession(storage)).toBeNull();
});
