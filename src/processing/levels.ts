export interface Adjust {
  brightness: number; // 0.5..1.5, default 1
  contrast: number; // 0.5..1.5, default 1
  blackPoint: number; // 0..100, default 0
  whitePoint: number; // 155..255, default 255
  gamma: number; // 0.4..2.5, default 1 (>1 brightens midtones)
}

export const DEFAULT_ADJUST: Adjust = {
  brightness: 1,
  contrast: 1,
  blackPoint: 0,
  whitePoint: 255,
  gamma: 1,
};

export function isIdentityAdjust(a: Adjust): boolean {
  return (
    a.brightness === DEFAULT_ADJUST.brightness &&
    a.contrast === DEFAULT_ADJUST.contrast &&
    a.blackPoint === DEFAULT_ADJUST.blackPoint &&
    a.whitePoint === DEFAULT_ADJUST.whitePoint &&
    a.gamma === DEFAULT_ADJUST.gamma
  );
}

// Single combined LUT: levels remap -> gamma -> contrast (pivot 0.5) ->
// brightness, clamped to [0, 255] at the end.
export function buildLut(a: Adjust): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  const invGamma = 1 / a.gamma;
  for (let v = 0; v < 256; v++) {
    let x = (v - a.blackPoint) / Math.max(1, a.whitePoint - a.blackPoint);
    x = Math.min(1, Math.max(0, x));
    x = Math.pow(x, invGamma);
    x = (x - 0.5) * a.contrast + 0.5;
    x = x * a.brightness;
    lut[v] = Math.round(Math.min(1, Math.max(0, x)) * 255);
  }
  return lut;
}

export function applyLutInPlace(data: Uint8ClampedArray, lut: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lut[data[i]];
    data[i + 1] = lut[data[i + 1]];
    data[i + 2] = lut[data[i + 2]];
  }
}
