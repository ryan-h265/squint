export function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function grayscaleInPlace(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const y = Math.round(luma(data[i], data[i + 1], data[i + 2]));
    data[i] = data[i + 1] = data[i + 2] = y;
  }
}
