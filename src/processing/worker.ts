import { processBitmap, type ProcessSettings } from './pipeline';

type InMsg =
  | { type: 'source'; bitmap: ImageBitmap }
  | { type: 'process'; id: number; settings: ProcessSettings };

const ctx = self as unknown as Worker;
let source: ImageBitmap | null = null;

ctx.onmessage = async (e: MessageEvent<InMsg>) => {
  const msg = e.data;
  if (msg.type === 'source') {
    source?.close();
    source = msg.bitmap;
    return;
  }
  if (!source) {
    ctx.postMessage({ id: msg.id, error: 'no source image set' });
    return;
  }
  try {
    const bitmap = await processBitmap(source, msg.settings);
    ctx.postMessage({ id: msg.id, bitmap }, [bitmap]);
  } catch (err) {
    ctx.postMessage({ id: msg.id, error: String(err) });
  }
};
