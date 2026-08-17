let sentinel: WakeLockSentinel | null = null;
let held = false;
let bound = false;
let acquireSeq = 0;

async function acquire(): Promise<void> {
  const seq = ++acquireSeq;
  let local: WakeLockSentinel | null = null;
  try {
    local = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch {
    local = null; // denied or unsupported: degrade silently
  }
  if (!held || seq !== acquireSeq) {
    void local?.release(); // superseded or no longer held: discard
    return;
  }
  void sentinel?.release(); // never orphan a previously-assigned sentinel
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
