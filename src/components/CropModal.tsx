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

export function CropModal({ photo, slotIndex, slotAspect, onSave, onClose }: CropModalProps) {
  const [crop, setCrop] = useState<PhotoCrop>(DEFAULT_CROP);
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 1000, h: 1000 });
  const [dragging, setDragging] = useState(false);

  const frameRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
  } | null>(null);

  useEffect(() => {
    if (photo) {
      setCrop(photo.crop);
    }
  }, [photo]);

  if (!photo || slotIndex === null) return null;

  const safeAspect = Math.max(0.2, Math.min(5, slotAspect || 1));
  const maxFrameW = 420;
  const maxFrameH = 340;
  const frameW = safeAspect >= maxFrameW / maxFrameH ? maxFrameW : Math.round(maxFrameH * safeAspect);
  const frameH = safeAspect >= maxFrameW / maxFrameH ? Math.round(maxFrameW / safeAspect) : maxFrameH;

  const rect = computeCropRect(natSize.w, natSize.h, frameW, frameH, crop.panX, crop.panY, crop.zoom);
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

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: crop.panX,
      panY: crop.panY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    const frame = frameRef.current;
    if (!start || !frame) return;

    const bounds = frame.getBoundingClientRect();
    const dx = e.clientX - start.clientX;
    const dy = e.clientY - start.clientY;

    // Convert dragged screen pixels into source image pixels, then normalize into [-1, 1]
    const srcPerScreenX = rect.cropW / Math.max(1, bounds.width);
    const srcPerScreenY = rect.cropH / Math.max(1, bounds.height);

    const nextPanX =
      maxPanX > 0.5 ? Math.max(-1, Math.min(1, start.panX + (dx * srcPerScreenX) / maxPanX)) : 0;
    const nextPanY =
      maxPanY > 0.5 ? Math.max(-1, Math.min(1, start.panY + (dy * srcPerScreenY) / maxPanY)) : 0;

    setCrop((prev) => ({ ...prev, panX: nextPanX, panY: nextPanY }));
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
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
        className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Position &amp; Crop</h2>
            <p className="text-xs text-zinc-400">
              Slot {slotIndex + 1} · Drag photo to reposition, zoom to crop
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
        <div className="mb-4 flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
          <div
            ref={frameRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{ width: `${frameW}px`, height: `${frameH}px` }}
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
              <div className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-zinc-950/75 px-2.5 py-1 text-[11px] text-zinc-200">
                <Move className="h-3 w-3" />
                <span>Drag to position</span>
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
