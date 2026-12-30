import { describe, expect, it } from 'vitest';
import {
  ASPECT_RATIOS,
  computeCropRect,
  computeLayout,
  getCanvasDimensions,
  MAX_GRID_COUNT,
  MIN_GRID_COUNT,
  type LayoutMode,
} from './layoutEngine';

describe('layoutEngine', () => {
  const modes: LayoutMode[] = ['auto', 'equal', 'hero'];

  it('produces valid non-overlapping in-bounds slots for all counts 50 down to 2 across all templates and aspect ratios', () => {
    for (const aspect of ASPECT_RATIOS) {
      const { width, height } = getCanvasDimensions(aspect, 1000);
      for (const layoutMode of modes) {
        for (let count = MAX_GRID_COUNT; count >= MIN_GRID_COUNT; count--) {
          const slots = computeLayout({
            count,
            layoutMode,
            canvasWidth: width,
            canvasHeight: height,
            padding: 16,
            gap: 10,
          });

          expect(slots).toHaveLength(count);

          for (let i = 0; i < slots.length; i++) {
            const s = slots[i];
            if (
              s.index !== i ||
              s.w <= 0 ||
              s.h <= 0 ||
              s.x < 0 ||
              s.y < 0 ||
              s.x + s.w > width ||
              s.y + s.h > height
            ) {
              throw new Error(
                `Invalid slot ${i} for ${aspect.id}/${layoutMode}/${count}: ${JSON.stringify(s)}`
              );
            }
          }

          // Verify no pair of slots overlaps
          for (let i = 0; i < slots.length; i++) {
            const a = slots[i];
            for (let j = i + 1; j < slots.length; j++) {
              const b = slots[j];
              if (
                a.x < b.x + b.w &&
                a.x + a.w > b.x &&
                a.y < b.y + b.h &&
                a.y + a.h > b.y
              ) {
                throw new Error(
                  `Overlap between slots ${i} and ${j} for ${aspect.id}/${layoutMode}/${count}`
                );
              }
            }
          }
        }
      }
    }
  });

  it('expands the last row to 100% inner width in Auto-Fit mode for non-rectangular counts', () => {
    const counts = [5, 7, 11, 13, 23, 50];
    for (const count of counts) {
      const slots = computeLayout({
        count,
        layoutMode: 'auto',
        canvasWidth: 1000,
        canvasHeight: 1000,
        padding: 20,
        gap: 10,
      });

      const lastY = Math.max(...slots.map((s) => s.y));
      const lastRow = slots.filter((s) => s.y === lastY);
      const minX = Math.min(...lastRow.map((s) => s.x));
      const maxRight = Math.max(...lastRow.map((s) => s.x + s.w));

      expect(minX).toBe(20);
      expect(maxRight).toBe(980);
    }
  });

  it('uses strict ceil(sqrt(N)) uniform column widths in Uniform Grid mode', () => {
    const slots = computeLayout({
      count: 5,
      layoutMode: 'equal',
      canvasWidth: 1000,
      canvasHeight: 1000,
      padding: 0,
      gap: 10,
    });
    // ceil(sqrt(5)) = 3 columns; every cell width should match within 1px rounding
    const widths = slots.map((s) => s.w);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    // 4th slot starts at column 0 of row 2
    expect(slots[3].x).toBe(0);
    expect(slots[3].y).toBeGreaterThan(0);
  });

  it('places Hero slot on the left for landscape/square and on top for portrait (~58%)', () => {
    const landscape = computeLayout({
      count: 4,
      layoutMode: 'hero',
      canvasWidth: 1600,
      canvasHeight: 900,
      padding: 0,
      gap: 0,
    });
    expect(landscape[0].x).toBe(0);
    expect(landscape[0].h).toBe(900);
    expect(landscape[0].w / 1600).toBeCloseTo(0.58, 2);

    const portrait = computeLayout({
      count: 4,
      layoutMode: 'hero',
      canvasWidth: 900,
      canvasHeight: 1600,
      padding: 0,
      gap: 0,
    });
    expect(portrait[0].y).toBe(0);
    expect(portrait[0].w).toBe(900);
    expect(portrait[0].h / 1600).toBeCloseTo(0.58, 2);
  });

  it('handles extreme padding and gap at 50 photos on 9:16 without zero-size slots', () => {
    const { width, height } = getCanvasDimensions(
      ASPECT_RATIOS.find((a) => a.id === '9:16')!,
      1080
    );
    const slots = computeLayout({
      count: 50,
      layoutMode: 'auto',
      canvasWidth: width,
      canvasHeight: height,
      padding: 60,
      gap: 40,
    });
    expect(slots).toHaveLength(50);
    for (const s of slots) {
      expect(s.w).toBeGreaterThan(0);
      expect(s.h).toBeGreaterThan(0);
    }
  });

  it('computes exact in-bounds crop rectangles for pan and zoom', () => {
    // 2000x1000 landscape photo into 1:1 slot
    const centered = computeCropRect(2000, 1000, 500, 500, 0, 0, 1);
    expect(centered).toEqual({ cropX: 500, cropY: 0, cropW: 1000, cropH: 1000 });

    // Dragged all the way right (+1) reveals left edge (cropX = 0)
    const panRight = computeCropRect(2000, 1000, 500, 500, 1, 0, 1);
    expect(panRight).toEqual({ cropX: 0, cropY: 0, cropW: 1000, cropH: 1000 });

    // Dragged all the way left (-1) reveals right edge (cropX = 1000)
    const panLeft = computeCropRect(2000, 1000, 500, 500, -1, 0, 1);
    expect(panLeft).toEqual({ cropX: 1000, cropY: 0, cropW: 1000, cropH: 1000 });

    // 2x zoom halves crop window and stays strictly inside source bounds
    const zoomed = computeCropRect(2000, 1000, 500, 500, 0.5, -1, 2);
    expect(zoomed.cropW).toBe(500);
    expect(zoomed.cropH).toBe(500);
    expect(zoomed.cropX).toBeGreaterThanOrEqual(0);
    expect(zoomed.cropY).toBe(500);
    expect(zoomed.cropX + zoomed.cropW).toBeLessThanOrEqual(2000);
    expect(zoomed.cropY + zoomed.cropH).toBeLessThanOrEqual(1000);
  });

  it('produces valid overlapping slots with deterministic rotation for counts 50 down to 2', () => {
    for (let count = MAX_GRID_COUNT; count >= MIN_GRID_COUNT; count--) {
      const slots = computeLayout({
        count,
        layoutMode: 'overlap',
        canvasWidth: 1000,
        canvasHeight: 1000,
        padding: 16,
        gap: 0,
        overlapAmount: 35,
        overlapTilt: 10,
      });
      expect(slots).toHaveLength(count);
      let totalArea = 0;
      for (const s of slots) {
        expect(s.w).toBeGreaterThan(0);
        expect(s.h).toBeGreaterThan(0);
        expect(Math.abs(s.rotation ?? 0)).toBeLessThanOrEqual(10);
        totalArea += s.w * s.h;
      }
      // Enlarged cards in overlap mode should have combined area exceeding canvas when count >= 4
      if (count >= 4) {
        expect(totalArea).toBeGreaterThan(968 * 968);
      }
    }
  });
});
