import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { CanvasPreview } from './components/CanvasPreview';
import { ExportModal } from './components/ExportModal';
import { CropModal } from './components/CropModal';
import {
  ASPECT_RATIOS,
  MAX_GRID_COUNT,
  MAX_HERO_COUNT,
  type AspectRatioPreset,
  type LayoutMode,
} from './utils/layoutEngine';
import {
  ACCEPTED_IMAGE_TYPES,
  DEFAULT_CROP,
  DEFAULT_LAYER,
  type CollageStyle,
  type PhotoCrop,
  type PhotoItem,
  type PhotoLayer,
} from './types';

function createEmptySlots(): Array<PhotoItem | null> {
  return Array.from({ length: MAX_GRID_COUNT }, () => null);
}

function isSupportedImage(file: File): boolean {
  if (ACCEPTED_IMAGE_TYPES.includes(file.type)) return true;
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

export function App() {
  const [gridCount, setGridCount] = useState(9);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('auto');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioPreset>(ASPECT_RATIOS[0]);
  const [style, setStyle] = useState<CollageStyle>({
    fitMode: 'cover',
    gap: 8,
    padding: 12,
    cornerRadius: 8,
    bgColor: '#FFFFFF',
    overlapAmount: 32,
    overlapTilt: 8,
  });
  const [slots, setSlots] = useState<Array<PhotoItem | null>>(createEmptySlots);
  const [exportOpen, setExportOpen] = useState(false);
  const [editingCrop, setEditingCrop] = useState<{
    slotIndex: number;
    slotAspect: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const targetSlotRef = useRef<number | null>(null);
  const slotsRef = useRef(slots);
  slotsRef.current = slots;

  // Revoke all Object URLs on unmount
  useEffect(() => {
    return () => {
      for (const item of slotsRef.current) {
        if (item) URL.revokeObjectURL(item.url);
      }
    };
  }, []);

  const handleGridCountChange = useCallback((nextCount: number) => {
    setGridCount(nextCount);
    setLayoutMode((prev) => (prev === 'hero' && nextCount > MAX_HERO_COUNT ? 'auto' : prev));
  }, []);

  const handleStyleChange = useCallback((patch: Partial<CollageStyle>) => {
    setStyle((prev) => ({ ...prev, ...patch }));
  }, []);

  const addFiles = useCallback(
    (incoming: FileList | File[], targetSlot?: number) => {
      const files = Array.from(incoming).filter(isSupportedImage);
      if (files.length === 0) return;

      setSlots((prev) => {
        const next = [...prev];
        let fileIdx = 0;

        // If targeting a specific slot, place the first file there (replacing existing if any)
        if (targetSlot !== undefined && targetSlot >= 0 && targetSlot < MAX_GRID_COUNT) {
          const existing = next[targetSlot];
          if (existing) URL.revokeObjectURL(existing.url);
          const file = files[fileIdx++];
          next[targetSlot] = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            file,
            url: URL.createObjectURL(file),
            name: file.name,
            crop: { ...DEFAULT_CROP },
            layer: { ...DEFAULT_LAYER, zIndex: targetSlot + 1 },
          };
        }

        // Fill remaining empty slots sequentially up to MAX_GRID_COUNT
        for (let i = 0; i < MAX_GRID_COUNT && fileIdx < files.length; i++) {
          if (next[i] === null) {
            const file = files[fileIdx++];
            next[i] = {
              id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2)}`,
              file,
              url: URL.createObjectURL(file),
              name: file.name,
              crop: { ...DEFAULT_CROP },
              layer: { ...DEFAULT_LAYER, zIndex: i + 1 },
            };
          }
        }
        return next;
      });
    },
    []
  );

  const handleSwapSlots = useCallback((indexA: number, indexB: number) => {
    if (indexA === indexB) return;
    setSlots((prev) => {
      const next = [...prev];
      const temp = next[indexA];
      next[indexA] = next[indexB];
      next[indexB] = temp;
      return next;
    });
  }, []);

  const handleRemoveSlot = useCallback((index: number) => {
    setSlots((prev) => {
      const item = prev[index];
      if (!item) return prev;
      URL.revokeObjectURL(item.url);
      const next = [...prev];
      next[index] = null;
      return next;
    });
  }, []);

  const handleUpdateSlotCrop = useCallback((index: number, crop: PhotoCrop) => {
    setSlots((prev) => {
      const item = prev[index];
      if (!item) return prev;
      const next = [...prev];
      next[index] = { ...item, crop };
      return next;
    });
  }, []);

  const handleUpdateSlotLayer = useCallback((index: number, patch: Partial<PhotoLayer>) => {
    setSlots((prev) => {
      const item = prev[index];
      if (!item) return prev;
      const next = [...prev];
      next[index] = { ...item, layer: { ...item.layer, ...patch } };
      return next;
    });
  }, []);

  const handleBringToFront = useCallback((index: number) => {
    setSlots((prev) => {
      const item = prev[index];
      if (!item) return prev;
      const maxZ = prev.reduce((acc, s) => (s ? Math.max(acc, s.layer.zIndex) : acc), 0);
      if (item.layer.zIndex === maxZ && maxZ > 0) return prev;
      const next = [...prev];
      next[index] = { ...item, layer: { ...item.layer, zIndex: maxZ + 1 } };
      return next;
    });
  }, []);

  const handleSendToBack = useCallback((index: number) => {
    setSlots((prev) => {
      const item = prev[index];
      if (!item) return prev;
      const minZ = prev.reduce((acc, s) => (s ? Math.min(acc, s.layer.zIndex) : acc), 0);
      const next = [...prev];
      next[index] = { ...item, layer: { ...item.layer, zIndex: minZ - 1 } };
      return next;
    });
  }, []);

  const handleShuffle = useCallback(() => {
    setSlots((prev) => {
      const next = [...prev];
      const activeIndices: number[] = [];
      for (let i = 0; i < gridCount; i++) {
        if (next[i] !== null) activeIndices.push(i);
      }
      if (activeIndices.length < 2) return prev;

      // Fisher-Yates shuffle over filled indices in the active grid
      for (let i = activeIndices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const a = activeIndices[i];
        const b = activeIndices[j];
        const tmp = next[a];
        next[a] = next[b];
        next[b] = tmp;
      }
      return next;
    });
  }, [gridCount]);

  const handleClearAll = useCallback(() => {
    setSlots((prev) => {
      for (const item of prev) {
        if (item) URL.revokeObjectURL(item.url);
      }
      return createEmptySlots();
    });
  }, []);

  const openFilePicker = useCallback((slotIndex?: number) => {
    targetSlotRef.current = slotIndex ?? null;
    if (fileInputRef.current) {
      fileInputRef.current.multiple = slotIndex === undefined;
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }, []);

  const filledCount = slots.slice(0, gridCount).filter(Boolean).length;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <TopBar
        filledCount={filledCount}
        gridCount={gridCount}
        onUploadClick={() => openFilePicker()}
        onShuffle={handleShuffle}
        onClearAll={handleClearAll}
        onExportClick={() => setExportOpen(true)}
      />

      <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
        <Sidebar
          gridCount={gridCount}
          onGridCountChange={handleGridCountChange}
          layoutMode={layoutMode}
          onLayoutModeChange={setLayoutMode}
          aspectRatio={aspectRatio}
          onAspectRatioChange={setAspectRatio}
          style={style}
          onStyleChange={handleStyleChange}
        />

        <CanvasPreview
          gridCount={gridCount}
          layoutMode={layoutMode}
          aspectRatio={aspectRatio}
          style={style}
          slots={slots}
          onFilesDropped={addFiles}
          onSwapSlots={handleSwapSlots}
          onRemoveSlot={handleRemoveSlot}
          onSlotUploadClick={(idx) => openFilePicker(idx)}
          onEditCrop={(slotIndex, slotAspect) => setEditingCrop({ slotIndex, slotAspect })}
          onUpdateSlotLayer={handleUpdateSlotLayer}
          onBringToFront={handleBringToFront}
          onSendToBack={handleSendToBack}
        />
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            addFiles(e.target.files, targetSlotRef.current ?? undefined);
          }
          targetSlotRef.current = null;
        }}
      />

      <CropModal
        photo={editingCrop !== null ? slots[editingCrop.slotIndex] ?? null : null}
        slotIndex={editingCrop?.slotIndex ?? null}
        slotAspect={editingCrop?.slotAspect ?? 1}
        onSave={handleUpdateSlotCrop}
        onClose={() => setEditingCrop(null)}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        gridCount={gridCount}
        layoutMode={layoutMode}
        aspectRatio={aspectRatio}
        style={style}
        slots={slots}
      />
    </div>
  );
}

export default App;
