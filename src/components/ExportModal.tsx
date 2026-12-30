import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Loader2, X } from 'lucide-react';
import {
  computeLayout,
  getCanvasDimensions,
  scaleFromReference,
  type AspectRatioPreset,
  type ExportFormat,
  type LayoutMode,
} from '../utils/layoutEngine';
import { EXPORT_RESOLUTIONS, type CollageStyle, type PhotoItem } from '../types';
import type {
  ExportWorkerConfig,
  ExportWorkerRequest,
  ExportWorkerResponse,
} from '../workers/export.worker';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  gridCount: number;
  layoutMode: LayoutMode;
  aspectRatio: AspectRatioPreset;
  style: CollageStyle;
  slots: Array<PhotoItem | null>;
}

export function ExportModal({
  open,
  onClose,
  gridCount,
  layoutMode,
  aspectRatio,
  style,
  slots,
}: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('png');
  const [quality, setQuality] = useState(92);
  const [longEdge, setLongEdge] = useState<number>(2048);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<{ processed: number; total: number; stage: string } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  if (!open) return null;

  const outputDims = getCanvasDimensions(aspectRatio, longEdge);
  const filledCount = slots.slice(0, gridCount).filter(Boolean).length;

  const handleClose = () => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setExporting(false);
    setProgress(null);
    setError(null);
    setDoneMessage(null);
    onClose();
  };

  const handleExport = async () => {
    if (filledCount === 0 || exporting) return;

    setExporting(true);
    setError(null);
    setDoneMessage(null);
    setProgress({ processed: 0, total: filledCount, stage: 'Reading photos...' });

    try {
      const layoutRects = computeLayout({
        count: gridCount,
        layoutMode,
        canvasWidth: outputDims.width,
        canvasHeight: outputDims.height,
        padding: style.padding,
        gap: style.gap,
        overlapAmount: style.overlapAmount,
        overlapTilt: style.overlapTilt,
      });

      const isOverlap = layoutMode === 'overlap';
      const buffers: ArrayBuffer[] = [];
      const workerSlots = await Promise.all(
        layoutRects.map(async (rect) => {
          const item = slots[rect.index];
          if (!item) {
            return {
              x: rect.x,
              y: rect.y,
              w: rect.w,
              h: rect.h,
              imageIndex: null,
              panX: 0,
              panY: 0,
              zoom: 1,
              rotation: 0,
              zIndex: rect.index,
            };
          }
          const arrayBuffer = await item.file.arrayBuffer();
          const imageIndex = buffers.length;
          buffers.push(arrayBuffer);

          let x = rect.x;
          let y = rect.y;
          let w = rect.w;
          let h = rect.h;
          let rotation = 0;
          let zIndex = rect.index;

          if (isOverlap) {
            w = Math.max(1, Math.round(rect.w * item.layer.scale));
            h = Math.max(1, Math.round(rect.h * item.layer.scale));
            x = Math.round(
              rect.x + (rect.w - w) * 0.5 + item.layer.offsetX * outputDims.width
            );
            y = Math.round(
              rect.y + (rect.h - h) * 0.5 + item.layer.offsetY * outputDims.height
            );
            rotation = (rect.rotation ?? 0) + item.layer.rotationDelta;
            zIndex = item.layer.zIndex;
          }

          return {
            x,
            y,
            w,
            h,
            imageIndex,
            panX: item.crop.panX,
            panY: item.crop.panY,
            zoom: item.crop.zoom,
            rotation,
            zIndex,
          };
        })
      );

      const config: ExportWorkerConfig = {
        canvasWidth: outputDims.width,
        canvasHeight: outputDims.height,
        bgColor: style.bgColor,
        cornerRadius: scaleFromReference(style.cornerRadius, outputDims.width, outputDims.height),
        fitMode: style.fitMode,
        format,
        quality,
        slots: workerSlots,
      };

      const worker = new Worker(new URL('../workers/export.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      worker.onmessage = (event: MessageEvent<ExportWorkerResponse>) => {
        const msg = event.data;
        if (msg.type === 'progress') {
          setProgress({
            processed: msg.processed,
            total: msg.total,
            stage:
              msg.stage === 'encoding'
                ? `Encoding ${format.toUpperCase()}...`
                : `Processing ${msg.processed} / ${msg.total}...`,
          });
        } else if (msg.type === 'done') {
          const blob = new Blob([msg.buffer], { type: msg.mimeType });
          const url = URL.createObjectURL(blob);
          const ext = format === 'jpeg' ? 'jpg' : format;
          const ratioSlug = aspectRatio.id.replace(':', 'x');
          const filename = `gridcraft-${gridCount}photos-${ratioSlug}.${ext}`;

          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);

          worker.terminate();
          workerRef.current = null;
          setExporting(false);
          setProgress(null);
          setDoneMessage(`Saved ${filename}`);
        } else if (msg.type === 'error') {
          worker.terminate();
          workerRef.current = null;
          setExporting(false);
          setProgress(null);
          setError(msg.message);
        }
      };

      worker.onerror = (err) => {
        worker.terminate();
        workerRef.current = null;
        setExporting(false);
        setProgress(null);
        setError(err.message || 'Web Worker failed during export');
      };

      const request: ExportWorkerRequest = {
        type: 'render',
        config,
        buffers,
      };
      // Transfer ArrayBuffers zero-copy to the Web Worker
      worker.postMessage(request, buffers);
    } catch (err) {
      setExporting(false);
      setProgress(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const progressPct =
    progress && progress.total > 0 ? Math.round((progress.processed / progress.total) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Export Collage</h2>
            <p className="text-xs text-zinc-400">
              {outputDims.width} × {outputDims.height} px · {filledCount} of {gridCount} slots filled
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close export modal"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Format */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Format
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(['png', 'jpeg', 'webp'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  disabled={exporting}
                  onClick={() => setFormat(fmt)}
                  className={`rounded-lg border py-2 text-xs font-semibold uppercase transition ${
                    format === fmt
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                  } disabled:opacity-50`}
                >
                  {fmt}
                </button>
              ))}
            </div>
            {format === 'jpeg' && style.bgColor === 'transparent' && (
              <p className="mt-1.5 text-[11px] text-amber-300/90">
                JPEG does not support transparency — transparent areas will be filled with white.
              </p>
            )}
          </div>

          {/* JPEG Quality */}
          {format === 'jpeg' && (
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-zinc-400">JPEG Quality</span>
                <span className="font-mono text-zinc-200">{quality}%</span>
              </div>
              <input
                type="range"
                min={70}
                max={100}
                disabled={exporting}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-indigo-500"
              />
            </div>
          )}

          {/* Resolution */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Output Resolution (Long Edge)
            </span>
            <div className="grid grid-cols-3 gap-2">
              {EXPORT_RESOLUTIONS.map((res) => (
                <button
                  key={res.value}
                  type="button"
                  disabled={exporting}
                  onClick={() => setLongEdge(res.value)}
                  className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition ${
                    longEdge === res.value
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                  } disabled:opacity-50`}
                >
                  <span className="text-xs font-semibold">{res.label}</span>
                  <span className="text-[11px] text-zinc-400">{res.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Progress */}
          {exporting && progress && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-zinc-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                  {progress.stage}
                </span>
                <span className="font-mono text-zinc-400">{progressPct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-150"
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {doneMessage && !exporting && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{doneMessage}</span>
            </div>
          )}

          <button
            type="button"
            disabled={exporting || filledCount === 0}
            onClick={handleExport}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Rendering in Rust WASM...</span>
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                <span>Download {format.toUpperCase()}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
