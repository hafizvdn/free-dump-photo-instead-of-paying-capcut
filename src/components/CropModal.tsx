import { useEffect, useRef, useState } from 'react';
import { Check, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { computeCropRect } from '../utils/layoutEngine';
import { DEFAULT_CROP, type PhotoCrop, type PhotoItem } from '../types';

interface CropModalProps {
  photo: PhotoItem | null;
  slotIndex: number | null;
  slotAspect: number;
  onSave: (slotIndex: number, crop: PhotoCrop) => void;
  onClose: () => void;
}

type GestureState =
  | {
      mode: 'pan';
      startX: number;
      startY: number;
      startPanX: number;
      startPanY: number;
      startZoom: number;
    }
  | {
      mode: 'pinch';
      startDist: number;
      startMidX: number;
      startMidY: number;
      startZoom: number;
      startPanX: number;
      startPanY: number;
    };

export function CropModal({ photo, slotIndex, slotAspect, onSave, onClose }: CropModalProps) {
  const [crop, setCrop] = useState<PhotoCrop>(DEFAULT_CROP);
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 1000, h: 1000 });
  const [dragging, setDragging] = useState(false);

  const frameRef = useRef<HTMLDivElement>(null);
  const cropRef = useRef<PhotoCrop>(crop);
  cropRef.current = crop;

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<GestureState | null>(null);
  const lastTapRef = useRef<number>(0);

  useEffect(() => {
    if (photo) {
      setCrop(photo.crop);
      pointersRef.current.clear();
      gestureRef.current = null;
      setDragging(false);
    }
  }, [photo]);

  if (!photo || slotIndex === null) return null;

  const safeAspect = Math.max(0.2, Math.min(5, slotAspect || 1));
  const viewportMaxW = typeof window !== 'undefined' ? Math.max(220, window.innerWidth - 72) : 420;
  const maxFrameW = Math.min(420, viewportMaxW);
  const maxFrameH = 320;
  const frameW =
    safeAspect >= maxFrameW / maxFrameH ? maxFrameW : Math.round(maxFrameH * safeAspect);
  const frameH =
    safeAspect >= maxFrameW / maxFrameH ? Math.round(maxFrameW / safeAspect) : maxFrameH;

  const rect = computeCropRect(
    natSize.w,
    natSize.h,
    frameW,
    frameH,
    crop.panX,
    crop.panY,
    crop.zoom
  );
  const maxPanX = Math.max(0, (natSize.w - rect.cropW) * 0.5);
  const maxPanY = Math.max(0, (natSize.h - rect.cropH) * 0.5);

  const imgStyle: React.CSSProperties = {
    position: 'absolute',
    width: `${(natSize.w / rect.cropW) * 100}%`,
    height: `${(natSize.h / rect.cropH) * 100}%`,
    left: `${-(rect.cropX / rect.cropW) * 100}%`,
    top: `${-(rect.cropY / rect.cropH) * 100}%`,
    maxWidth: 'none',
  };

  const anchorGesture = () => {
    const pts = Array.from(pointersRef.current.values());
    const cur = cropRef.current;
    if (pts.length >= 2) {
      const [a, b] = pts;
      gestureRef.current = {
        mode: 'pinch',
        startDist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
        startMidX: (a.x + b.x) * 0.5,
        startMidY: (a.y + b.y) * 0.5,
        startZoom: cur.zoom,
        startPanX: cur.panX,
        startPanY: cur.panY,
      };
    } else if (pts.length === 1) {
      gestureRef.current = {
        mode: 'pan',
        startX: pts[0].x,
        startY: pts[0].y,
        startPanX: cur.panX,
        startPanY: cur.panY,
        startZoom: cur.zoom,
      };
    } else {
      gestureRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setDragging(true);

    // Double-tap (single finger) toggles 1x <-> 2x zoom
    if (pointersRef.current.size === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        const nextZoom = cropRef.current.zoom > 1.2 ? 1 : 2;
        const updated =
          nextZoom === 1 ? { ...DEFAULT_CROP } : { ...cropRef.current, zoom: nextZoom };
        cropRef.current = updated;
        setCrop(updated);
      } else {
        lastTapRef.current = now;
      }
    } else {
      lastTapRef.current = 0;
    }

    anchorGesture();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const gesture = gestureRef.current;
    const frame = frameRef.current;
    if (!gesture || !frame) return;

    const bounds = frame.getBoundingClientRect();
    const pts = Array.from(pointersRef.current.values());

    if (gesture.mode === 'pinch' && pts.length >= 2) {
      const [a, b] = pts;
      const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
      const nextZoom = Math.max(1, Math.min(4, gesture.startZoom * (dist / gesture.startDist)));

      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;
      const dx = midX - gesture.startMidX;
      const dy = midY - gesture.startMidY;

      const nextRect = computeCropRect(
        natSize.w,
        natSize.h,
        frameW,
        frameH,
        gesture.startPanX,
        gesture.startPanY,
        nextZoom
      );
      const nextMaxPanX = Math.max(0, (natSize.w - nextRect.cropW) * 0.5);
      const nextMaxPanY = Math.max(0, (natSize.h - nextRect.cropH) * 0.5);

      const srcPerScreenX = nextRect.cropW / Math.max(1, bounds.width);
      const srcPerScreenY = nextRect.cropH / Math.max(1, bounds.height);

      const nextPanX =
        nextMaxPanX > 0.5
          ? Math.max(-1, Math.min(1, gesture.startPanX + (dx * srcPerScreenX) / nextMaxPanX))
          : 0;
      const nextPanY =
        nextMaxPanY > 0.5
          ? Math.max(-1, Math.min(1, gesture.startPanY + (dy * srcPerScreenY) / nextMaxPanY))
          : 0;

      setCrop({ panX: nextPanX, panY: nextPanY, zoom: Math.round(nextZoom * 100) / 100 });
    } else if (gesture.mode === 'pan' && pts.length === 1) {
      const dx = pts[0].x - gesture.startX;
      const dy = pts[0].y - gesture.startY;

      const panRect = computeCropRect(
        natSize.w,
        natSize.h,
        frameW,
        frameH,
        gesture.startPanX,
        gesture.startPanY,
        gesture.startZoom
      );
      const panMaxX = Math.max(0, (natSize.w - panRect.cropW) * 0.5);
      const panMaxY = Math.max(0, (natSize.h - panRect.cropH) * 0.5);

      const srcPerScreenX = panRect.cropW / Math.max(1, bounds.width);
      const srcPerScreenY = panRect.cropH / Math.max(1, bounds.height);

      const nextPanX =
        panMaxX > 0.5
          ? Math.max(-1, Math.min(1, gesture.startPanX + (dx * srcPerScreenX) / panMaxX))
          : 0;
      const nextPanY =
        panMaxY > 0.5
          ? Math.max(-1, Math.min(1, gesture.startPanY + (dy * srcPerScreenY) / panMaxY))
          : 0;

      setCrop((prev) => ({ ...prev, panX: nextPanX, panY: nextPanY }));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      setDragging(false);
      gestureRef.current = null;
    } else {
      // Re-anchor remaining finger so lifting 1 of 2 fingers never jumps
      anchorGesture();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    setCrop((prev) => ({
      ...prev,
      zoom: Math.round(Math.max(1, Math.min(4, prev.zoom + delta)) * 100) / 100,
    }));
  };

  const isDefault =
    Math.abs(crop.panX) < 0.005 && Math.abs(crop.panY) < 0.005 && Math.abs(crop.zoom - 1) < 0.005;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-950 p-4 shadow-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Position &amp; Crop</h2>
            <p className="text-xs text-zinc-400">
              Slot {slotIndex + 1} · Drag to position, pinch or slide to zoom
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close crop modal"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive Crop Stage */}
        <div className="mb-4 flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 sm:p-4">
          <div
            ref={frameRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{ width: `${frameW}px`, height: `${frameH}px`, touchAction: 'none' }}
            className={`relative touch-none overflow-hidden rounded-lg bg-zinc-950 ring-2 ring-indigo-400/80 select-none ${
              dragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <img
              src={photo.url}
              alt={photo.name}
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setNatSize({ w: img.naturalWidth, h: img.naturalHeight });
                }
              }}
              style={imgStyle}
            />

            {/* Rule-of-thirds overlay */}
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div key={idx} className="border border-white/20" />
              ))}
            </div>

            {!dragging && (
              <div className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-zinc-950/75 px-2.5 py-1 text-[11px] text-zinc-200">
                <Move className="h-3 w-3 shrink-0" />
                <span>Drag · Pinch to zoom</span>
              </div>
            )}
          </div>
        </div>

        {/* Controls */}
        <div className="space-y-3">
          {/* Zoom */}
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-zinc-400">Zoom (Crop)</span>
              <span className="font-mono text-zinc-200">{crop.zoom.toFixed(2)}×</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() =>
                  setCrop((prev) => ({
                    ...prev,
                    zoom: Math.round(Math.max(1, prev.zoom - 0.15) * 100) / 100,
                  }))
                }
                disabled={crop.zoom <= 1}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={1}
                max={4}
                step={0.05}
                value={crop.zoom}
                onChange={(e) => setCrop((prev) => ({ ...prev, zoom: Number(e.target.value) }))}
                className="h-1.5 flex-1 cursor-pointer accent-indigo-500"
              />
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() =>
                  setCrop((prev) => ({
                    ...prev,
                    zoom: Math.round(Math.min(4, prev.zoom + 0.15) * 100) / 100,
                  }))
                }
                disabled={crop.zoom >= 4}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Fine X / Y Position Sliders */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-zinc-400">Horizontal</span>
                <span className="font-mono text-zinc-300">{Math.round(crop.panX * 100)}%</span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                disabled={maxPanX < 0.5}
                value={crop.panX}
                onChange={(e) => setCrop((prev) => ({ ...prev, panX: Number(e.target.value) }))}
                className="h-1.5 w-full cursor-pointer accent-indigo-500 disabled:opacity-40"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-zinc-400">Vertical</span>
                <span className="font-mono text-zinc-300">{Math.round(crop.panY * 100)}%</span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                disabled={maxPanY < 0.5}
                value={crop.panY}
                onChange={(e) => setCrop((prev) => ({ ...prev, panY: Number(e.target.value) }))}
                className="h-1.5 w-full cursor-pointer accent-indigo-500 disabled:opacity-40"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={isDefault}
              onClick={() => setCrop(DEFAULT_CROP)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSave(slotIndex, crop);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Apply</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
