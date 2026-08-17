function clampI(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// One box pass along one axis, edge-clamped, all 4 channels.
function boxPass(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  r: number,
  horizontal: boolean,
): void {
  const lineCount = horizontal ? h : w;
  const lineLen = horizontal ? w : h;
  const win = 2 * r + 1;
  for (let line = 0; line < lineCount; line++) {
    for (let c = 0; c < 4; c++) {
      const idx = (i: number): number => {
        const p = clampI(i, 0, lineLen - 1);
        return 4 * (horizontal ? line * w + p : p * w + line) + c;
      };
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[idx(i)];
      for (let i = 0; i < lineLen; i++) {
        dst[idx(i)] = sum / win;
        sum += src[idx(i + r + 1)] - src[idx(i - r)];
      }
    }
  }
}

export function boxBlurInPlace(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sigma: number,
): void {
  const r = Math.round(sigma);
  if (r < 1) return;
  const a = Float32Array.from(data);
  const b = new Float32Array(data.length);
  for (let pass = 0; pass < 3; pass++) {
    boxPass(a, b, width, height, r, true);
    boxPass(b, a, width, height, r, false);
  }
  for (let i = 0; i < data.length; i++) data[i] = a[i];
}
