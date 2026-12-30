export type LayoutMode = 'auto' | 'equal' | 'hero' | 'overlap';
export type FitMode = 'cover' | 'contain';
export type ExportFormat = 'png' | 'jpeg' | 'webp';

export interface AspectRatioPreset {
  id: string;
  label: string;
  subtitle: string;
  widthRatio: number;
  heightRatio: number;
}

export const ASPECT_RATIOS: AspectRatioPreset[] = [
  { id: '1:1', label: '1:1', subtitle: 'Instagram Square', widthRatio: 1, heightRatio: 1 },
  { id: '4:5', label: '4:5', subtitle: 'Instagram Portrait', widthRatio: 4, heightRatio: 5 },
  { id: '9:16', label: '9:16', subtitle: 'Stories / Reels', widthRatio: 9, heightRatio: 16 },
  { id: '4:3', label: '4:3', subtitle: 'Classic / iPad', widthRatio: 4, heightRatio: 3 },
  { id: '3:4', label: '3:4', subtitle: 'Portrait Classic', widthRatio: 3, heightRatio: 4 },
  { id: '16:9', label: '16:9', subtitle: 'Widescreen', widthRatio: 16, heightRatio: 9 },
  { id: '3:2', label: '3:2', subtitle: 'DSLR Print', widthRatio: 3, heightRatio: 2 },
];

export const GRID_PRESETS = [50, 36, 25, 16, 9, 6, 4, 3, 2] as const;

export const MIN_GRID_COUNT = 2;
export const MAX_GRID_COUNT = 50;
export const MAX_HERO_COUNT = 6;
export const REFERENCE_LONG_EDGE = 1000;

export interface SlotRect {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Default rotation in degrees (0 for standard grid modes, subtle tilt for overlap mode) */
  rotation?: number;
}

export interface LayoutInput {
  count: number;
  layoutMode: LayoutMode;
  canvasWidth: number;
  canvasHeight: number;
  /** Padding in reference-canvas px (0..60 at 1000px long edge) */
  padding: number;
  /** Gap in reference-canvas px (0..40 at 1000px long edge) */
  gap: number;
  /** Overlap percentage (10..60) for 'overlap' layoutMode */
  overlapAmount?: number;
  /** Max tilt in degrees (0..20) for 'overlap' layoutMode */
  overlapTilt?: number;
}

export function getCanvasDimensions(
  aspect: AspectRatioPreset,
  longEdge: number
): { width: number; height: number } {
  const edge = Math.max(1, Math.round(longEdge));
  if (aspect.widthRatio >= aspect.heightRatio) {
    return {
      width: edge,
      height: Math.max(1, Math.round((edge * aspect.heightRatio) / aspect.widthRatio)),
    };
  }
  return {
    width: Math.max(1, Math.round((edge * aspect.widthRatio) / aspect.heightRatio)),
    height: edge,
  };
}

export function scaleFromReference(
  valueAtReference: number,
  canvasWidth: number,
  canvasHeight: number
): number {
  const longEdge = Math.max(canvasWidth, canvasHeight);
  return (valueAtReference * longEdge) / REFERENCE_LONG_EDGE;
}

/**
 * Splits a total span into `n` integer segments separated by `gap` px,
 * distributing rounding remainder cleanly so the last segment reaches `origin + total`.
 */
function splitSpan(
  origin: number,
  total: number,
  n: number,
  gap: number
): Array<{ start: number; size: number }> {
  const safeGap = n > 1 ? Math.min(gap, Math.max(0, (total - n) / (n - 1))) : 0;
  const usable = Math.max(n, total - safeGap * (n - 1));
  const step = usable / n;
  const result: Array<{ start: number; size: number }> = [];

  for (let i = 0; i < n; i++) {
    const start = Math.round(origin + i * (step + safeGap));
    const end =
      i === n - 1
        ? Math.round(origin + total)
        : Math.round(origin + (i + 1) * step + i * safeGap);
    result.push({ start, size: Math.max(1, end - start) });
  }
  return result;
}

function chooseAutoGridDimensions(
  count: number,
  innerW: number,
  innerH: number
): { cols: number; rows: number } {
  const innerAspect = innerW / Math.max(1, innerH);
  let bestCols = Math.ceil(Math.sqrt(count));
  let bestRows = Math.ceil(count / bestCols);
  let bestScore = Number.POSITIVE_INFINITY;

  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const cellAspect = (innerAspect * rows) / cols;
    const aspectPenalty = Math.abs(Math.log(Math.max(0.01, cellAspect)));
    const wastePenalty = ((rows * cols - count) / count) * 0.55;
    const score = aspectPenalty + wastePenalty;
    if (score < bestScore) {
      bestScore = score;
      bestCols = cols;
      bestRows = rows;
    }
  }

  return { cols: bestCols, rows: bestRows };
}

export function computeLayout(input: LayoutInput): SlotRect[] {
  const count = Math.min(MAX_GRID_COUNT, Math.max(MIN_GRID_COUNT, Math.round(input.count)));
  const canvasW = Math.max(1, Math.round(input.canvasWidth));
  const canvasH = Math.max(1, Math.round(input.canvasHeight));

  const rawPadding = Math.max(0, scaleFromReference(input.padding, canvasW, canvasH));
  const maxPadding = Math.floor(Math.min(canvasW, canvasH) * 0.4);
  const pad = Math.min(Math.round(rawPadding), maxPadding);

  const innerW = Math.max(1, canvasW - pad * 2);
  const innerH = Math.max(1, canvasH - pad * 2);
  const rawGap = Math.max(0, scaleFromReference(input.gap, canvasW, canvasH));

  const effectiveMode: LayoutMode =
    input.layoutMode === 'hero' && count > MAX_HERO_COUNT ? 'auto' : input.layoutMode;

  if (effectiveMode === 'overlap') {
    const overlapPct = Math.min(60, Math.max(10, input.overlapAmount ?? 30));
    const maxTilt = Math.min(20, Math.max(0, input.overlapTilt ?? 8));
    const { cols, rows } = chooseAutoGridDimensions(count, innerW, innerH);
    const scaleBoost = 1 + overlapPct / 100;

    // Inset centers slightly so enlarged cards stay comfortably inside the canvas
    const baseCellW = innerW / cols;
    const baseCellH = innerH / rows;
    const cardW = Math.max(1, Math.round(Math.min(innerW * 0.85, baseCellW * scaleBoost)));
    const cardH = Math.max(1, Math.round(Math.min(innerH * 0.85, baseCellH * scaleBoost)));

    const usableX = Math.max(0, innerW - cardW);
    const usableY = Math.max(0, innerH - cardH);

    const slots: SlotRect[] = [];
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      const rowCount = r === rows - 1 ? count - r * cols : cols;
      const yFrac = rows === 1 ? 0.5 : r / (rows - 1);

      for (let c = 0; c < rowCount && idx < count; c++) {
        const xFrac = rowCount === 1 ? 0.5 : c / (rowCount - 1);
        // Deterministic subtle organic jitter + alternating tilt
        const hashA = Math.sin((idx + 1) * 12.9898) * 43758.5453;
        const hashB = Math.sin((idx + 1) * 78.233) * 43758.5453;
        const jitterX = (hashA - Math.floor(hashA) - 0.5) * baseCellW * 0.16;
        const jitterY = (hashB - Math.floor(hashB) - 0.5) * baseCellH * 0.16;

        const rawX = pad + xFrac * usableX + jitterX;
        const rawY = pad + yFrac * usableY + jitterY;
        const x = Math.round(Math.max(pad * 0.25, Math.min(canvasW - cardW - pad * 0.25, rawX)));
        const y = Math.round(Math.max(pad * 0.25, Math.min(canvasH - cardH - pad * 0.25, rawY)));

        const tiltWave = Math.sin((idx + 1) * 2.39996); // golden-angle spread in [-1, 1]
        const rotation = Math.round(tiltWave * maxTilt * 10) / 10;

        slots.push({
          index: idx,
          x,
          y,
          w: cardW,
          h: cardH,
          rotation,
        });
        idx++;
      }
    }
    return slots;
  }

  if (effectiveMode === 'hero') {
    const slots: SlotRect[] = [];
    const secondaryCount = count - 1;
    const isLandscapeOrSquare = canvasW >= canvasH;

    if (isLandscapeOrSquare) {
      const gapX = Math.min(rawGap, Math.max(0, innerW - 2));
      const heroW = Math.max(1, Math.round((innerW - gapX) * 0.58));
      const sideX = Math.round(pad + heroW + gapX);
      const sideW = Math.max(1, pad + innerW - sideX);

      slots.push({ index: 0, x: pad, y: pad, w: heroW, h: innerH });

      const rows = splitSpan(pad, innerH, secondaryCount, rawGap);
      for (let i = 0; i < secondaryCount; i++) {
        slots.push({
          index: i + 1,
          x: sideX,
          y: rows[i].start,
          w: sideW,
          h: rows[i].size,
        });
      }
    } else {
      const gapY = Math.min(rawGap, Math.max(0, innerH - 2));
      const heroH = Math.max(1, Math.round((innerH - gapY) * 0.58));
      const bottomY = Math.round(pad + heroH + gapY);
      const bottomH = Math.max(1, pad + innerH - bottomY);

      slots.push({ index: 0, x: pad, y: pad, w: innerW, h: heroH });

      const cols = splitSpan(pad, innerW, secondaryCount, rawGap);
      for (let i = 0; i < secondaryCount; i++) {
        slots.push({
          index: i + 1,
          x: cols[i].start,
          y: bottomY,
          w: cols[i].size,
          h: bottomH,
        });
      }
    }
    return slots;
  }

  if (effectiveMode === 'equal') {
    const cols = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    const colSpans = splitSpan(pad, innerW, cols, rawGap);
    const rowSpans = splitSpan(pad, innerH, rows, rawGap);

    const slots: SlotRect[] = [];
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      slots.push({
        index: i,
        x: colSpans[c].start,
        y: rowSpans[r].start,
        w: colSpans[c].size,
        h: rowSpans[r].size,
      });
    }
    return slots;
  }

  // Auto-Fit Grid: optimal (cols, rows) and full-width last row expansion
  const { cols, rows } = chooseAutoGridDimensions(count, innerW, innerH);
  const rowSpans = splitSpan(pad, innerH, rows, rawGap);
  const regularColSpans = splitSpan(pad, innerW, cols, rawGap);
  const lastRowCount = count - (rows - 1) * cols;
  const lastRowColSpans =
    lastRowCount === cols ? regularColSpans : splitSpan(pad, innerW, lastRowCount, rawGap);

  const slots: SlotRect[] = [];
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    const isLast = r === rows - 1;
    const spans = isLast ? lastRowColSpans : regularColSpans;
    for (let c = 0; c < spans.length && idx < count; c++) {
      slots.push({
        index: idx,
        x: spans[c].start,
        y: rowSpans[r].start,
        w: spans[c].size,
        h: rowSpans[r].size,
      });
      idx++;
    }
  }

  return slots;
}

export interface CropRect {
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
}

/**
 * Deterministic cover/zoom crop rectangle in source image pixel space.
 * Matches rust-engine/src/lib.rs 1:1 so live preview and WASM export align identically.
 */
export function computeCropRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  panX = 0,
  panY = 0,
  zoom = 1
): CropRect {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);
  const z = Math.min(4, Math.max(1, zoom));
  const px = Math.min(1, Math.max(-1, panX));
  const py = Math.min(1, Math.max(-1, panY));

  const srcAspect = safeSrcW / safeSrcH;
  const dstAspect = safeDstW / safeDstH;

  let baseW: number;
  let baseH: number;
  if (srcAspect > dstAspect) {
    baseW = Math.min(safeSrcW, safeSrcH * dstAspect);
    baseH = safeSrcH;
  } else {
    baseW = safeSrcW;
    baseH = Math.min(safeSrcH, safeSrcW / dstAspect);
  }

  const cropW = Math.max(1, baseW / z);
  const cropH = Math.max(1, baseH / z);
  const maxPanX = Math.max(0, (safeSrcW - cropW) * 0.5);
  const maxPanY = Math.max(0, (safeSrcH - cropH) * 0.5);

  const cropX = Math.min(safeSrcW - cropW, Math.max(0, maxPanX - px * maxPanX));
  const cropY = Math.min(safeSrcH - cropH, Math.max(0, maxPanY - py * maxPanY));

  return { cropX, cropY, cropW, cropH };
}
