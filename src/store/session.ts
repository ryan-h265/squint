import type { SessionSettings } from '../state';
import { SLIDER_MAX_PCT } from '../processing/stages';

export interface StringStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

const KEY = 'squint.session';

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
    // rotated was added after launch: default it for older saved sessions.
    if (s.rotated === undefined) s.rotated = false;
    else if (typeof s.rotated !== 'boolean') return null;
    const t = s.transform;
    if (!t || typeof t.scale !== 'number' || typeof t.x !== 'number' || typeof t.y !== 'number') {
      return null;
    }
    const a = s.adjust;
    if (
      !a ||
      typeof a.brightness !== 'number' || a.brightness < 0.5 || a.brightness > 1.5 ||
      typeof a.contrast !== 'number' || a.contrast < 0.5 || a.contrast > 1.5 ||
      typeof a.blackPoint !== 'number' || a.blackPoint < 0 || a.blackPoint > 100 ||
      typeof a.whitePoint !== 'number' || a.whitePoint < 155 || a.whitePoint > 255 ||
      typeof a.gamma !== 'number' || a.gamma < 0.4 || a.gamma > 2.5
    ) {
      return null;
    }
    if (typeof s.clipPreview !== 'boolean') return null;
    return s as SessionSettings;
  } catch {
    return null;
  }
}

export function clearSession(storage: StringStorage): void {
  storage.removeItem(KEY);
}
