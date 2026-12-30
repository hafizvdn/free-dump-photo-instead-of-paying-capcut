import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import {
  computeLayout,
  getCanvasDimensions,
  REFERENCE_LONG_EDGE,
  type AspectRatioPreset,
  type LayoutMode,
} from '../utils/layoutEngine';
import type { CollageStyle, PhotoItem } from '../types';

interface CanvasPreviewProps {
  gridCount: number;
  layoutMode: LayoutMode;
  aspectRatio: AspectRatioPreset;
  style: CollageStyle;
  slots: Array<PhotoItem | null>;
  onFilesDropped: (files: FileList | File[], targetSlot?: number) => void;
  onSwapSlots: (indexA: number, indexB: number) => void;
  onRemoveSlot: (index: number) => void;
  onSlotUploadClick: (index: number) => void;
}

export function CanvasPreview({
  gridCount,
  layoutMode,
  aspectRatio,
  style,
  slots,
  onFilesDropped,
  onSwapSlots,
  onRemoveSlot,
  onSlotUploadClick,
}: CanvasPreviewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 640, height: 640 });
  const [draggedSlot, setDraggedSlot] = useState<number | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [isFileDragging, setIsFileDragging] = useState(false);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Clear selection if grid count shrinks below selected slot
  useEffect(() => {
    if (selectedSlot !== null && (selectedSlot >= gridCount || !slots[selectedSlot])) {
      setSelectedSlot(null);
    }
  }, [gridCount, selectedSlot, slots]);

  const refDims = useMemo(
    () => getCanvasDimensions(aspectRatio, REFERENCE_LONG_EDGE),
    [aspectRatio]
  );

  const layoutRects = useMemo(
    () =>
      computeLayout({
        count: gridCount,
        layoutMode,
        canvasWidth: refDims.width,
        canvasHeight: refDims.height,
        padding: style.padding,
        gap: style.gap,
      }),
    [gridCount, layoutMode, refDims.width, refDims.height, style.padding, style.gap]
  );

  // Fit preview canvas cleanly inside available stage area
  const previewDims = useMemo(() => {
    const pad = 24;
    const availW = Math.max(120, stageSize.width - pad * 2);
    const availH = Math.max(120, stageSize.height - pad * 2);
    const scale = Math.min(availW / refDims.width, availH / refDims.height);
    return {
      width: Math.max(1, Math.round(refDims.width * scale)),
      height: Math.max(1, Math.round(refDims.height * scale)),
      scale,
    };
  }, [stageSize.width, stageSize.height, refDims.width, refDims.height]);

  const scaledCornerRadius = style.cornerRadius * previewDims.scale;
  const isTransparent = style.bgColor === 'transparent';

  const handleSlotClick = (index: number) => {
    const photo = slots[index];
    if (!photo) {
      setSelectedSlot(null);
      onSlotUploadClick(index);
      return;
    }
    if (selectedSlot === null) {
      setSelectedSlot(index);
    } else if (selectedSlot === index) {
      setSelectedSlot(null);
    } else {
      onSwapSlots(selectedSlot, index);
      setSelectedSlot(null);
    }
  };

  return (
    <main
      ref={stageRef}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsFileDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsFileDragging(false);
        }
      }}
      onDrop={(e) => {
        setIsFileDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          onFilesDropped(e.dataTransfer.files);
        }
      }}
      className="relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-900/60 select-none"
    >
      {isFileDragging && (
        <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-indigo-400 bg-indigo-950/50 backdrop-blur-[1px]">
          <span className="rounded-lg bg-zinc-950/90 px-4 py-2 text-sm font-medium text-indigo-200">
            Drop photos to fill grid slots
          </span>
        </div>
      )}

      <div
        className={`relative overflow-hidden shadow-2xl ring-1 ring-white/10 ${
          isTransparent ? 'bg-checkerboard' : ''
        }`}
        style={{
          width: `${previewDims.width}px`,
          height: `${previewDims.height}px`,
          backgroundColor: isTransparent ? undefined : style.bgColor,
        }}
      >
        {layoutRects.map((rect) => {
          const photo = slots[rect.index] ?? null;
          const isSelected = selectedSlot === rect.index;
          const isDragTarget = dragOverSlot === rect.index && draggedSlot !== rect.index;

          return (
            <div
              key={rect.index}
              role="button"
              tabIndex={0}
              draggable={Boolean(photo)}
              onClick={() => handleSlotClick(rect.index)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSlotClick(rect.index);
                }
              }}
              onDragStart={(e) => {
                if (!photo) return;
                setDraggedSlot(rect.index);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(rect.index));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (draggedSlot !== null || e.dataTransfer.types.includes('Files')) {
                  setDragOverSlot(rect.index);
                }
              }}
              onDragLeave={() => {
                if (dragOverSlot === rect.index) setDragOverSlot(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragOverSlot(null);
                setIsFileDragging(false);

                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  onFilesDropped(e.dataTransfer.files, rect.index);
                  return;
                }
                if (draggedSlot !== null && draggedSlot !== rect.index) {
                  onSwapSlots(draggedSlot, rect.index);
                }
                setDraggedSlot(null);
              }}
              onDragEnd={() => {
                setDraggedSlot(null);
                setDragOverSlot(null);
              }}
              className={`group absolute overflow-hidden transition-shadow ${
                photo
                  ? 'cursor-grab active:cursor-grabbing'
                  : 'flex cursor-pointer items-center justify-center border border-dashed border-zinc-500/40 bg-zinc-800/35 hover:border-indigo-400/70 hover:bg-indigo-500/10'
              } ${isSelected ? 'ring-2 ring-indigo-400 ring-offset-1 ring-offset-zinc-950' : ''} ${
                isDragTarget ? 'ring-2 ring-emerald-400' : ''
              }`}
              style={{
                left: `${(rect.x / refDims.width) * 100}%`,
                top: `${(rect.y / refDims.height) * 100}%`,
                width: `${(rect.w / refDims.width) * 100}%`,
                height: `${(rect.h / refDims.height) * 100}%`,
                borderRadius: `${scaledCornerRadius}px`,
              }}
            >
              {photo ? (
                <>
                  <img
                    src={photo.url}
                    alt={photo.name}
                    draggable={false}
                    decoding="async"
                    className={`h-full w-full ${
                      style.fitMode === 'contain' ? 'object-contain' : 'object-cover'
                    }`}
                  />
                  <button
                    type="button"
                    aria-label={`Remove photo from slot ${rect.index + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (selectedSlot === rect.index) setSelectedSlot(null);
                      onRemoveSlot(rect.index);
                    }}
                    className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-zinc-950/75 text-zinc-100 opacity-0 transition hover:bg-red-500 group-hover:opacity-100 focus:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <div className="flex flex-col items-center gap-1 text-zinc-400">
                  <ImagePlus className="h-4 w-4 opacity-70" />
                  {gridCount <= 16 && (
                    <span className="text-[10px] font-medium opacity-70">{rect.index + 1}</span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {selectedSlot !== null && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-indigo-500/40 bg-zinc-950/90 px-3 py-1 text-xs text-indigo-200 shadow-lg">
          Slot {selectedSlot + 1} selected — tap another photo to swap
        </div>
      )}
    </main>
  );
}
