import type { SessionSettings } from '../state';
import { SLIDER_MAX_PCT } from '../processing/stages';

export interface StringStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

const KEY = 'mobile_draw.session';

export function saveSession(storage: StringStorage, s: SessionSettings): void {
  try {
    storage.setItem(KEY, JSON.stringify(s));
  } catch {
    // best-effort persistence: a quota/security failure must not break the session
  }
}

export function loadSession(storage: StringStorage): SessionSettings | null {
  const raw = storage.getItem(KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (typeof s.imageId !== 'string') return null;
    if (typeof s.blurPct !== 'number' || s.blurPct < 0 || s.blurPct > SLIDER_MAX_PCT) return null;
    if (typeof s.grayscale !== 'boolean') return null;
    if (![0, 2, 3, 4].includes(s.notanLevels)) return null;
    if (![0, 3, 4, 6].includes(s.gridLines)) return null;
    const t = s.transform;
    if (!t || typeof t.scale !== 'number' || typeof t.x !== 'number' || typeof t.y !== 'number') {
      return null;
    }
    return s as SessionSettings;
  } catch {
    return null;
  }
}

export function clearSession(storage: StringStorage): void {
  storage.removeItem(KEY);
}
