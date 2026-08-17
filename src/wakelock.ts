let sentinel: WakeLockSentinel | null = null;
let held = false;
let bound = false;

async function acquire(): Promise<void> {
  let local: WakeLockSentinel | null = null;
  try {
    local = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch {
    local = null; // denied or unsupported: degrade silently
  }
  if (!held) {
    void local?.release();
    return;
  }
  sentinel = local;
}

export function holdWakeLock(): void {
  if (held && sentinel && !sentinel.released) {
    if (!bound) {
      bound = true;
      document.addEventListener('visibilitychange', () => {
        if (held && document.visibilityState === 'visible') void acquire();
      });
    }
    return;
  }
  held = true;
  if (!bound) {
    bound = true;
    document.addEventListener('visibilitychange', () => {
      if (held && document.visibilityState === 'visible') void acquire();
    });
  }
  void acquire();
}

export function releaseWakeLock(): void {
  held = false;
  void sentinel?.release();
  sentinel = null;
}
