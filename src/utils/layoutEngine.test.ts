import { describe, expect, it } from 'vitest';
import {
  ASPECT_RATIOS,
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
});
