export type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
export type Any2d = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function get2d(canvas: AnyCanvas): Any2d {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Any2d | null;
  if (!ctx) throw new Error('2d canvas context unavailable');
  return ctx;
}

export function canvasToBitmap(canvas: AnyCanvas): Promise<ImageBitmap> {
  if ('transferToImageBitmap' in canvas) {
    return Promise.resolve(canvas.transferToImageBitmap());
  }
  return createImageBitmap(canvas);
}

export function canvasToJpeg(canvas: AnyCanvas, quality: number): Promise<Blob> {
  if ('convertToBlob' in canvas) {
    return canvas.convertToBlob({ type: 'image/jpeg', quality });
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('toBlob failed'))),
      'image/jpeg',
      quality,
    );
  });
}
