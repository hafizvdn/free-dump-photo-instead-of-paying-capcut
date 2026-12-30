import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Minus,
  Palette,
  Plus,
  Ratio,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ASPECT_RATIOS,
  GRID_PRESETS,
  MAX_GRID_COUNT,
  MAX_HERO_COUNT,
  MIN_GRID_COUNT,
  type AspectRatioPreset,
  type LayoutMode,
} from '../utils/layoutEngine';
import { BG_PRESETS, type CollageStyle } from '../types';

interface SidebarProps {
  gridCount: number;
  onGridCountChange: (count: number) => void;
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
  aspectRatio: AspectRatioPreset;
  onAspectRatioChange: (ratio: AspectRatioPreset) => void;
  style: CollageStyle;
  onStyleChange: (patch: Partial<CollageStyle>) => void;
}

type MobileTab = 'grid' | 'ratio' | 'style';

const DESCENDING_COUNTS = Array.from(
  { length: MAX_GRID_COUNT - MIN_GRID_COUNT + 1 },
  (_, i) => MAX_GRID_COUNT - i
);

export function Sidebar({
  gridCount,
  onGridCountChange,
  layoutMode,
  onLayoutModeChange,
  aspectRatio,
  onAspectRatioChange,
  style,
  onStyleChange,
}: SidebarProps) {
  const [mobileTab, setMobileTab] = useState<MobileTab>('grid');
  const [drawerOpen, setDrawerOpen] = useState(true);

  const heroAllowed = gridCount <= MAX_HERO_COUNT;

  const gridSection = (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <label htmlFor="grid-count-select" className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Grid Count
          </label>
          <select
            id="grid-count-select"
            value={gridCount}
            onChange={(e) => onGridCountChange(Number(e.target.value))}
            className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-100 focus:border-indigo-500 focus:outline-none"
          >
            {DESCENDING_COUNTS.map((n) => (
              <option key={n} value={n}>
                {n} photos
              </option>
            ))}
          </select>
        </div>

        {/* Stepper + Range Slider */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Decrease grid count"
            onClick={() => onGridCountChange(Math.max(MIN_GRID_COUNT, gridCount - 1))}
            disabled={gridCount <= MIN_GRID_COUNT}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            min={MIN_GRID_COUNT}
            max={MAX_GRID_COUNT}
            value={gridCount}
            onChange={(e) => onGridCountChange(Number(e.target.value))}
            aria-label="Grid count slider"
            className="h-1.5 flex-1 cursor-pointer accent-indigo-500"
          />
          <button
            type="button"
            aria-label="Increase grid count"
            onClick={() => onGridCountChange(Math.min(MAX_GRID_COUNT, gridCount + 1))}
            disabled={gridCount >= MAX_GRID_COUNT}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Quick-select preset chips */}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {GRID_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onGridCountChange(preset)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                gridCount === preset
                  ? 'bg-indigo-500 text-white'
                  : 'border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Layout Templates */}
      <div>
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Layout Template
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: 'auto', label: 'Auto-Fit', desc: 'Zero gaps' },
              { id: 'equal', label: 'Uniform', desc: 'Equal cols' },
              { id: 'hero', label: 'Hero', desc: '2–6 photos' },
              { id: 'overlap', label: 'Overlap', desc: 'Layered & free drag' },
            ] as const
          ).map((tpl) => {
            const disabled = tpl.id === 'hero' && !heroAllowed;
            const active = layoutMode === tpl.id && !disabled;
            return (
              <button
                key={tpl.id}
                type="button"
                disabled={disabled}
                onClick={() => onLayoutModeChange(tpl.id)}
                className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                    : 'border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800/80'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <span className="text-xs font-semibold">{tpl.label}</span>
                <span className="text-[11px] text-zinc-400">{tpl.desc}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const ratioSection = (
    <div>
      <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
        Aspect Ratio
      </span>
      <div className="grid grid-cols-2 gap-1.5">
        {ASPECT_RATIOS.map((ratio) => {
          const active = aspectRatio.id === ratio.id;
          return (
            <button
              key={ratio.id}
              type="button"
              onClick={() => onAspectRatioChange(ratio)}
              className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition ${
                active
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                  : 'border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800/80'
              }`}
            >
              <span className="text-xs font-semibold">{ratio.label}</span>
              <span className="truncate text-[11px] text-zinc-400">{ratio.subtitle}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const styleSection = (
    <div className="space-y-4">
      {/* Image Fit */}
      <div>
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Image Fit
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(['cover', 'contain'] as const).map((fit) => (
            <button
              key={fit}
              type="button"
              onClick={() => onStyleChange({ fitMode: fit })}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition ${
                style.fitMode === fit
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {fit === 'cover' ? 'Cover (Crop)' : 'Contain (Full)'}
            </button>
          ))}
        </div>
      </div>

      {/* Sliders */}
      <div className="space-y-3">
        {layoutMode === 'overlap' ? (
          <>
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-zinc-400">Overlap Amount</span>
                <span className="font-mono text-zinc-200">{style.overlapAmount}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={60}
                value={style.overlapAmount}
                onChange={(e) => onStyleChange({ overlapAmount: Number(e.target.value) })}
                className="h-1.5 w-full cursor-pointer accent-indigo-500"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-zinc-400">Organic Tilt</span>
                <span className="font-mono text-zinc-200">{style.overlapTilt}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                value={style.overlapTilt}
                onChange={(e) => onStyleChange({ overlapTilt: Number(e.target.value) })}
                className="h-1.5 w-full cursor-pointer accent-indigo-500"
              />
            </div>
          </>
        ) : (
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-zinc-400">Gap (Spacing)</span>
              <span className="font-mono text-zinc-200">{style.gap}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              value={style.gap}
              onChange={(e) => onStyleChange({ gap: Number(e.target.value) })}
              className="h-1.5 w-full cursor-pointer accent-indigo-500"
            />
          </div>
        )}

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-zinc-400">Outer Padding</span>
            <span className="font-mono text-zinc-200">{style.padding}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={60}
            value={style.padding}
            onChange={(e) => onStyleChange({ padding: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-indigo-500"
          />
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-zinc-400">Corner Radius</span>
            <span className="font-mono text-zinc-200">{style.cornerRadius}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={40}
            value={style.cornerRadius}
            onChange={(e) => onStyleChange({ cornerRadius: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-indigo-500"
          />
        </div>
      </div>

      {/* Background Color */}
      <div>
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Background Color
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {BG_PRESETS.map((preset) => {
            const active = style.bgColor.toLowerCase() === preset.value.toLowerCase();
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.label}
                onClick={() => onStyleChange({ bgColor: preset.value })}
                className={`h-7 w-7 rounded-full border-2 transition ${
                  preset.value === 'transparent' ? 'bg-checkerboard' : ''
                } ${active ? 'scale-110 border-indigo-400 ring-2 ring-indigo-500/40' : 'border-zinc-700'}`}
                style={preset.value !== 'transparent' ? { backgroundColor: preset.value } : undefined}
              />
            );
          })}

          <label
            title="Custom background color"
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            <Palette className="h-3.5 w-3.5" />
            <input
              type="color"
              value={style.bgColor === 'transparent' ? '#ffffff' : style.bgColor}
              onChange={(e) => onStyleChange({ bgColor: e.target.value })}
              className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
            />
            <span className="font-mono text-[11px] uppercase">
              {style.bgColor === 'transparent' ? 'None' : style.bgColor}
            </span>
          </label>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Left Sidebar (>= 1024px) */}
      <aside className="hidden w-[360px] shrink-0 overflow-y-auto border-r border-zinc-800 bg-zinc-950/90 p-4 lg:block">
        <div className="space-y-6">
          {gridSection}
          <hr className="border-zinc-800/80" />
          {ratioSection}
          <hr className="border-zinc-800/80" />
          {styleSection}
        </div>
      </aside>

      {/* Mobile Collapsible Bottom Drawer (< 1024px) */}
      <div className="shrink-0 border-t border-zinc-800 bg-zinc-950 lg:hidden">
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-2 py-1.5">
          <div className="flex gap-1">
            {(
              [
                { id: 'grid', label: 'Grid', icon: LayoutGrid },
                { id: 'ratio', label: 'Ratio', icon: Ratio },
                { id: 'style', label: 'Style', icon: SlidersHorizontal },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mobileTab === tab.id && drawerOpen;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMobileTab(tab.id);
                    setDrawerOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-indigo-500 text-white'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-label={drawerOpen ? 'Collapse controls' : 'Expand controls'}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
          >
            {drawerOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>

        {drawerOpen && (
          <div className="max-h-[40vh] overflow-y-auto p-3">
            {mobileTab === 'grid' && gridSection}
            {mobileTab === 'ratio' && ratioSection}
            {mobileTab === 'style' && styleSection}
          </div>
        )}
      </div>
    </>
  );
}
