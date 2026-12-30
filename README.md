# GridCraft — High-Speed Photo Grid & Collage Maker

100% client-side, zero-backend, open-source photo grid and collage maker built with **Vite + React + TypeScript + Tailwind CSS** and a **single-threaded Rust WebAssembly** export engine running in a standard Web Worker.

Zero photos ever leave your device.

## Features

- **50 down to 2 grid counts**: Dropdown (`50..2`), quick-select preset chips (`50, 36, 25, 16, 9, 6, 4, 3, 2`), stepper (`-`/`+`), and range slider.
- **4 Layout Templates**:
  - **Auto-Fit Grid**: Optimal rows/columns for the selected aspect ratio, dynamically expanding the final row to 100% width with zero awkward gaps.
  - **Uniform Grid**: Equal-width columns (`ceil(sqrt(N))`).
  - **Hero / Featured** (2–6 photos): 1 primary slot (~58% of canvas) plus remaining photos stacked alongside or below.
  - **Overlap (Layered)**: Stack and overlap 2 to 50 photos with adjustable overlap amount and organic tilt, drag any photo freely over others, bring to front / send to back, scale (`50%–220%`), and rotate — exported 1:1 with anti-aliased rotation in Rust WASM.
- **7 Aspect Ratios**: `1:1`, `4:5`, `9:16`, `4:3`, `3:4`, `16:9`, `3:2`.
- **Interactive Canvas**: Bulk drag-and-drop or file upload (up to 50 `.jpg`, `.jpeg`, `.png`, `.webp`), click empty slot to upload, drag or click two filled slots to swap, remove individual photos, Shuffle, and Clear All.
- **Per-Photo Position & Crop**: Click the Crop button on any photo to drag-to-reposition (mouse or touch), pinch-to-zoom or slide (`1.0×`–`4.0×`), double-tap to zoom, fine-tune X/Y alignment with a rule-of-thirds overlay, or reset — matched 1:1 between live preview and Rust WASM export.
- **Styling**: `Cover` / `Contain` fit, Gap (`0–40px`), Outer Padding (`0–60px`), Corner Radius (`0–40px`, alpha-masked in Rust), and Background Color presets (including Transparent for PNG) + custom hex picker.
- **High-Res Rust WASM Export**: PNG, JPEG (70–100% quality), and WebP at `1080px`, `2048px`, or `4096px` long edge, with live progress and one-by-one memory cleanup + EXIF orientation normalization.
- **Static Hosting Friendly**: Single-threaded WASM inside a standard Web Worker (no `SharedArrayBuffer`, no `COOP`/`COEP` headers required). Compiled `src/wasm` is committed so hosts don't need Rust installed.

## Local Development

```bash
npm install
npm run dev
```

### Other Commands

```bash
npm run typecheck   # TypeScript type check
npm test            # Unit tests for layoutEngine.ts
npm run build       # Production bundle in ./dist
npm run preview     # Preview production build locally
```

### Rebuilding the Rust WASM Engine (Optional)

Only needed if you modify `rust-engine/src/lib.rs`:

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-pack
npm run build:wasm
```

## Deploy to Cloudflare (Free Static Hosting)

### Option A: Cloudflare Workers (Static Assets — Recommended)

Uses `wrangler.jsonc` with static assets only (no server Worker script).

1. Push this repository (including `src/wasm`) to GitHub.
2. In **Cloudflare Dashboard → Workers & Pages → Create → Import a repository**, connect your repo:
   - **Project name:** `photo-grid-maker` (matches `wrangler.jsonc`)
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
3. Attach your subdomain under **Settings → Domains & Routes → Add → Custom Domain** (e.g., `grid.yourdomain.com`).

Or deploy directly from your terminal:

```bash
npm run build
npx wrangler deploy
```

### Option B: Cloudflare Pages

1. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, select your repo:
   - **Framework preset:** Vite
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
2. Add your subdomain under **Custom domains**.

## License

[MIT](./LICENSE)
