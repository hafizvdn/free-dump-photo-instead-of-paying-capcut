import { Download, Grid2X2, ShieldCheck, Shuffle, Trash2, Upload } from 'lucide-react';

interface TopBarProps {
  filledCount: number;
  gridCount: number;
  onUploadClick: () => void;
  onShuffle: () => void;
  onClearAll: () => void;
  onExportClick: () => void;
}

export function TopBar({
  filledCount,
  gridCount,
  onUploadClick,
  onShuffle,
  onClearAll,
  onExportClick,
}: TopBarProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950 px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500 text-white">
          <Grid2X2 className="h-4 w-4" />
        </div>
        <span className="text-sm font-semibold tracking-tight text-zinc-100 sm:text-base">
          GridCraft
        </span>
        <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
          {filledCount} / {gridCount}
        </span>
        <div
          className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-xs text-emerald-300 md:flex"
          title="All image processing runs locally in your browser via WebAssembly"
        >
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          <span>100% Private — Photos never leave your device</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onUploadClick}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 sm:px-3 sm:text-sm"
        >
          <Upload className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Add Photos</span>
        </button>

        <button
          type="button"
          onClick={onShuffle}
          disabled={filledCount < 2}
          title="Shuffle photo order"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm"
        >
          <Shuffle className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Shuffle</span>
        </button>

        <button
          type="button"
          onClick={onClearAll}
          disabled={filledCount === 0}
          title="Clear all photos"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:text-sm"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Clear</span>
        </button>

        <button
          type="button"
          onClick={onExportClick}
          disabled={filledCount === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40 sm:px-4 sm:text-sm"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
}
