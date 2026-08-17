let sentinel: WakeLockSentinel | null = null;
let held = false;
let bound = false;

async function acquire(): Promise<void> {
  try {
    sentinel = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch {
    sentinel = null; // denied or unsupported: degrade silently
  }
}

export function holdWakeLock(): void {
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
