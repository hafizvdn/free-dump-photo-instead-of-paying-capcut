import initWasm, { render_collage_with_progress } from '../wasm/gridcraft_wasm';

export interface WorkerSlotPayload {
  x: number;
  y: number;
  w: number;
  h: number;
  imageIndex: number | null;
  panX: number;
  panY: number;
  zoom: number;
  rotation: number;
  zIndex: number;
}

export interface ExportWorkerConfig {
  canvasWidth: number;
  canvasHeight: number;
  bgColor: string;
  cornerRadius: number;
  fitMode: 'cover' | 'contain';
  format: 'png' | 'jpeg' | 'webp';
  quality: number;
  slots: WorkerSlotPayload[];
}

export interface ExportWorkerRequest {
  type: 'render';
  config: ExportWorkerConfig;
  buffers: ArrayBuffer[];
}

export type ExportWorkerResponse =
  | { type: 'progress'; processed: number; total: number; stage: 'compositing' | 'encoding' }
  | { type: 'done'; buffer: ArrayBuffer; mimeType: string }
  | { type: 'error'; message: string };

let wasmReady: Promise<unknown> | null = null;

function ensureWasm() {
  if (!wasmReady) {
    wasmReady = initWasm();
  }
  return wasmReady;
}

function getMimeType(format: ExportWorkerConfig['format']): string {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    default:
      return 'image/png';
  }
}

self.onmessage = async (event: MessageEvent<ExportWorkerRequest>) => {
  const msg = event.data;
  if (msg.type !== 'render') return;

  try {
    await ensureWasm();

    const imageViews = msg.buffers.map((buf) => new Uint8Array(buf));
    const totalFilled = msg.config.slots.filter((s) => s.imageIndex !== null).length;

    self.postMessage({
      type: 'progress',
      processed: 0,
      total: totalFilled,
      stage: 'compositing',
    } satisfies ExportWorkerResponse);

    const outputBytes = render_collage_with_progress(
      JSON.stringify(msg.config),
      imageViews,
      (processed: number, total: number) => {
        self.postMessage({
          type: 'progress',
          processed,
          total,
          stage: processed >= total ? 'encoding' : 'compositing',
        } satisfies ExportWorkerResponse);
      }
    );

    // Copy into a standalone ArrayBuffer so we can transfer it zero-copy back to main thread
    const outBuffer = outputBytes.slice().buffer;

    const response: ExportWorkerResponse = {
      type: 'done',
      buffer: outBuffer,
      mimeType: getMimeType(msg.config.format),
    };
    self.postMessage(response, [outBuffer]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({ type: 'error', message } satisfies ExportWorkerResponse);
  }
};
