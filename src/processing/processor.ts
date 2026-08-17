import { processBitmap, type ProcessSettings } from './pipeline';

export interface Processor {
  setSource(bitmap: ImageBitmap): void;
  process(settings: ProcessSettings): Promise<ImageBitmap>;
  dispose(): void;
}

function createWorkerProcessor(): Processor {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  let nextId = 1;
  const pending = new Map<number, (b: ImageBitmap) => void>();
  worker.onmessage = (e: MessageEvent<{ id: number; bitmap: ImageBitmap }>) => {
    pending.get(e.data.id)?.(e.data.bitmap);
    pending.delete(e.data.id);
  };
  return {
    setSource(bitmap) {
      worker.postMessage({ type: 'source', bitmap }, [bitmap]);
    },
    process(settings) {
      const id = nextId++;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        worker.postMessage({ type: 'process', id, settings });
      });
    },
    dispose() {
      worker.terminate();
      pending.clear();
    },
  };
}

function createMainThreadProcessor(): Processor {
  let source: ImageBitmap | null = null;
  return {
    setSource(bitmap) {
      source?.close();
      source = bitmap;
    },
    async process(settings) {
      if (!source) throw new Error('no source image set');
      return processBitmap(source, settings);
    },
    dispose() {
      source?.close();
      source = null;
    },
  };
}

export function createProcessor(): Processor {
  const workerCapable =
    typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
  return workerCapable ? createWorkerProcessor() : createMainThreadProcessor();
}
