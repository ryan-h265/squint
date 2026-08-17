import { processBitmap, type ProcessSettings } from './pipeline';

export interface Processor {
  setSource(bitmap: ImageBitmap): void;
  process(settings: ProcessSettings): Promise<ImageBitmap>;
  dispose(): void;
}

function createWorkerProcessor(): Processor {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: (b: ImageBitmap) => void; reject: (err: Error) => void }
  >();
  worker.onmessage = (
    e: MessageEvent<{ id: number; bitmap?: ImageBitmap; error?: string }>,
  ) => {
    const { id, bitmap, error } = e.data;
    const handlers = pending.get(id);
    if (!handlers) return;
    if (error) {
      handlers.reject(new Error(error));
    } else if (bitmap) {
      handlers.resolve(bitmap);
    }
    pending.delete(id);
  };
  worker.onerror = () => {
    const err = new Error('processing worker failed');
    for (const handlers of pending.values()) {
      handlers.reject(err);
    }
    pending.clear();
  };
  return {
    setSource(bitmap) {
      worker.postMessage({ type: 'source', bitmap }, [bitmap]);
    },
    process(settings) {
      const id = nextId++;
      return new Promise<ImageBitmap>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'process', id, settings });
      });
    },
    dispose() {
      const err = new Error('processor disposed');
      for (const handlers of pending.values()) {
        handlers.reject(err);
      }
      pending.clear();
      worker.terminate();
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
