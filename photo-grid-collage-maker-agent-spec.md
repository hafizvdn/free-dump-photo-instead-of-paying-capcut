# Project Specification: GridCraft — High-Speed Photo Grid & Collage Maker

> **Instructions for AI Agent:** Read this entire file before writing code. Follow the architecture, safety constraints, and implementation steps in order. Do not introduce a backend server, database, or `SharedArrayBuffer` / multi-threaded WASM.

---

## 1. Overview

Build a fast, **100% client-side, zero-backend, open-source** web application where users can upload up to **50 photos**, choose any grid count from **50 down to 2**, select common aspect ratios and layout templates, adjust styling, and export high-resolution collages.

**Hybrid Architecture:**

* **Live Preview:** Instant interactive preview in React using CSS Grid / Object URLs (lightweight thumbnails).
* **Export Engine:** A **single-threaded Rust compiled to WebAssembly (`wasm-pack`)** module running inside a standard **browser Web Worker** (`export.worker.ts`) to decode, resize, composite, and encode the final high-res image off the main thread.
* **Privacy First:** Zero photos ever leave the user's device.

---

## 2. Tech Stack & Constraints

* **Frontend:** Vite + React + TypeScript + Tailwind CSS + Lucide React (icons)
* **Image Engine:** Rust + `wasm-bindgen` + `wasm-pack` (`--target web`)
* **Rust Crates:**
  * `image` (decoding JPEG/PNG/WebP, compositing, encoding; disable unused default format features to keep `.wasm` binary small)
  * `fast_image_resize` (high-speed Catmull-Rom / Lanczos3 resizing)
  * `serde` & `serde_json` (passing layout config JSON from JS to Rust)
  * `js-sys` & `wasm-bindgen`
* **Concurrency:** Standard browser **Web Worker** (`export.worker.ts`) — **SINGLE-THREADED WASM ONLY**.
  * **CRITICAL:** Do NOT use `SharedArrayBuffer`, `wasm-bindgen-rayon`, or Atomics. That ensures the app deploys on any free static host without requiring `COOP`/`COEP` security headers.
* **Binary Size Constraint:** Keep the compiled `.wasm` file well under Cloudflare's **25 MiB** per-file limit (target `< 3–5 MiB` using `opt-level = "s"` or `"z"`, `lto = true`, `strip = true` in `Cargo.toml`).

---

## 3. Core Features & Requirements

### A. Grid Count Selector (50 down to 2)

* Support every integer from **50 down to 2**.
* Provide three ways to pick the count:
  1. Descending dropdown (`50, 49, 48, ... 2`).
  2. Quick-select preset chips: `50, 36, 25, 16, 9, 6, 4, 3, 2`.
  3. Stepper (`-` / `+`) and range slider.

### B. Layout Templates

1. **Auto-Fit Grid (Default):** Calculates optimal rows/columns for any count $N \in [2, 50]$ based on the canvas aspect ratio. If $N$ is not a perfect rectangle (e.g., 5, 7, 11, 50), dynamically expand the cells in the last row to fill **100% of the width with zero awkward empty gaps**.
2. **Uniform Grid:** Strict equal columns (`ceil(sqrt(N))`) with uniform cell widths.
3. **Hero / Featured (Available for 2–6 photos):** 1 large primary slot taking \~58% of the canvas (left side for landscape, top for portrait) + remaining photos stacked alongside/below.

### C. Aspect Ratios

Include presets for all standard social and print formats:

* `1:1` (Instagram Square / Profile)
* `4:5` (Instagram Portrait)
* `9:16` (Stories / Reels / TikTok)
* `4:3` (Classic / iPad)
* `3:4` (Portrait Classic)
* `16:9` (Widescreen / YouTube / Desktop)
* `3:2` (DSLR Print)

### D. Interactive Canvas & Photo Management

* **Bulk Upload:** Drag-and-drop or file picker accepting up to 50 images (`.jpg`, `.jpeg`, `.png`, `.webp`). Automatically fills empty slots sequentially.
* **Slot Actions:**
  * Click an empty slot to upload a photo directly into it.
  * Drag-and-drop or click two filled slots to **swap** photos.
  * Remove individual photo, **Shuffle Order**, and **Clear All**.
* **Styling Controls:**
  * **Image Fit:** `Cover` (center-crop to fill cell) or `Contain` (fit full image inside cell).
  * **Gap (Spacing):** `0px` to `40px` slider (scaled relative to a 1000px reference canvas).
  * **Outer Padding:** `0px` to `60px` slider.
  * **Corner Radius:** `0px` to `40px` slider (applied both in CSS preview and alpha-masked in Rust export).
  * **Background Color:** Presets (White, Warm Cream, Black, Sage, Transparent for PNG) + custom hex color picker.

### E. High-Resolution Export (Rust WASM)

* **Formats:** PNG, JPEG (quality slider 70–100%, default 92%), WebP.
* **Output Resolution (Long Edge):** `1080px` (Social/Web), `2048px` (HD), `4096px` (4K Print).
* **Progress Feedback:** Display progress indicator (`e.g. Processing 12 / 50...`) while the Web Worker processes photos, then trigger automatic download (`gridcraft-{count}photos-{ratio}.{ext}`).

---

## 4. Mobile, Memory Safety & EXIF Orientation (CRITICAL)

Because users will open this on phones (iOS Safari / Android Chrome) and upload up to 50 photos:

1. **One-by-One Memory Cleanup in Rust:**
   * Do **NOT** decode all 50 images into RAM at the same time (50 raw phone photos will crash mobile tabs).
   * Process strictly in a loop: **decode 1 image -> resize -> crop/fit -> apply corner mask -> paste onto canvas -> immediately drop the decoded image buffer** before moving to the next slot.
2. **EXIF Orientation Handling:**
   * Phone cameras save portrait photos sideways with an EXIF orientation tag.
   * Before sending image bytes to the Web Worker (or inside Rust via `kamadak-exif`), ensure orientation is normalized so portrait photos never export sideways.
   * Recommended simplest approach: use `createImageBitmap(file, { imageOrientation: 'from-image' })` or draw/rotate only if EXIF orientation != 1 before encoding/passing bytes, OR apply the EXIF orientation transform directly inside Rust.
3. **Mobile-Friendly Responsive UI:**
   * **Desktop (`>= 1024px`):** Full-viewport (`h-screen w-screen overflow-hidden`) with left scrollable sidebar (`340px–380px`) and centered preview stage.
   * **Mobile (`< 1024px`):** Collapse controls into a clean bottom drawer / tabbed sheet so users can preview and tweak collages comfortably one-handed without awkward horizontal scrolling.
4. **Object URL Cleanup:**
   * Always call `URL.revokeObjectURL(url)` when removing a photo, clearing the grid, or unmounting components to prevent memory leaks.

---

## 5. Architecture & Layout Math Contract

To guarantee the exported image matches the live preview 1:1, share a single deterministic layout calculation:

* `src/utils/layoutEngine.ts` computes exact `{ x, y, w, h }` bounding boxes for every slot (`0..count-1`) based on `count`, `layoutMode`, `canvasWidth`, `canvasHeight`, `padding`, and `gap`.
* TypeScript sends to `export.worker.ts`:
  1. `configJson`: `{ canvasWidth, canvasHeight, bgColor, cornerRadius, fitMode, format, quality, slots: [{ x, y, w, h, imageIndex }] }`
  2. `images`: Array of `Uint8Array` raw file bytes (transferred via Transferable `ArrayBuffer`s to avoid memory duplication).
* Rust WASM exports:

  ```rust
  #[wasm_bindgen]
  pub fn render_collage(config_json: &str, image_buffers: js_sys::Array) -> Result<js_sys::Uint8Array, JsValue>
  ```
  1. Creates an `RgbaImage` canvas filled with `bgColor` (transparent `[0,0,0,0]` supported for PNG).
  2. Loops over `config.slots` one at a time: decodes bytes -> resizes/crops via `fast_image_resize` -> applies rounded-corner alpha mask if `cornerRadius > 0` -> composites at `(x, y)` -> drops source buffer.
  3. Encodes canvas to PNG / JPEG / WebP and returns bytes as `Uint8Array`.

---

## 6. Project Structure

```text
/
├── rust-engine/
│   ├── Cargo.toml           # Optimize release profile for small WASM binary
│   └── src/
│       └── lib.rs           # Single-threaded WASM compositor & encoder
├── src/
│   ├── components/
│   │   ├── Sidebar.tsx      # Desktop left sidebar (collapsible bottom drawer on mobile)
│   │   ├── TopBar.tsx       # Photo count badge, privacy badge, Shuffle/Clear, Export CTA
│   │   ├── CanvasPreview.tsx# Interactive CSS Grid stage (drop, swap, remove)
│   │   └── ExportModal.tsx  # Resolution, format, quality, and export progress bar
│   ├── utils/
│   │   └── layoutEngine.ts  # Deterministic 50-to-2 grid math
│   ├── workers/
│   │   └── export.worker.ts # Loads WASM module & runs render_collage off main thread
│   ├── wasm/                # Committed compiled wasm-pack output (for zero-Rust CI builds)
│   ├── App.tsx
│   └── main.tsx
├── wrangler.jsonc           # Cloudflare Workers (Static Assets only, zero server code)
├── package.json             # Include "build:wasm" script
├── vite.config.ts           # Configured for WASM & ES module Web Workers
├── LICENSE                  # MIT License
└── README.md                # Open-source README with local dev & deploy instructions
```

### Required `rust-engine/Cargo.toml` Release Profile

```toml
[lib]
crate-type = ["cdylib"]

[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
strip = true
```

### Required `package.json` Scripts

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "build:wasm": "cd rust-engine && wasm-pack build --target web --out-dir ../src/wasm"
  }
}
```

### Required `wrangler.jsonc` (Cloudflare Static Assets Only)

Leave out `"main"` and `"binding": "ASSETS"` so **no server-side Worker code runs** and the site stays 100% free & unlimited static hosting:

```jsonc
{
  "name": "photo-grid-maker",
  "compatibility_date": "2026-12-30",
  "assets": {
    "directory": "./dist"
  }
}
```

---

## 7. Step-by-Step Implementation Plan

1. **Scaffold** the Vite + React + TypeScript + Tailwind CSS project and the `rust-engine` crate.
2. **Build `layoutEngine.ts`** with deterministic math for all counts `50 -> 2` across `auto`, `equal`, and `hero` modes.
3. **Build `rust-engine/src/lib.rs`** with one-by-one decode/resize/composite/drop memory safety, rounded corner alpha masking, and PNG/JPEG/WebP encoding. Compile with `npm run build:wasm`.
   * *Tip:* If testing UI before installing `wasm-pack`, stub `export.worker.ts` with `OffscreenCanvas` first, then swap in the compiled `src/wasm` module.
4. **Build `export.worker.ts`** to load the WASM module, handle Transferable `ArrayBuffer`s, and send progress updates back to the UI.
5. **Build the UI** (`TopBar`, `Sidebar`, `CanvasPreview`, `ExportModal`) with desktop sidebar + mobile bottom drawer, drag-and-drop upload, EXIF orientation normalization, slot swapping, and "100% Private — Photos never leave your device" badge.
6. **Verify** that exporting a 50-photo 4K collage runs smoothly without UI lag or memory crashes, and verify `src/wasm/*.wasm` is well under 25 MiB.
7. **Commit `src/wasm`** so Cloudflare/GitHub users can clone and run `npm install && npm run dev` without needing Rust installed.

---

## 8. Deployment Guide (Free Static Hosting on Subdomain)

### Option A: Cloudflare Workers (Static Assets — Recommended)

1. Push your repository to **GitHub** (including the compiled `src/wasm` folder).
2. Go to **Cloudflare Dashboard -> Workers & Pages -> Create -> Import a repository**.
3. Connect your GitHub repo and configure:
   * **Build command:** `npm run build`
   * **Deploy command:** `npx wrangler deploy` (uses `wrangler.jsonc`)
   * **Output directory:** `dist`
4. **Attach your Subdomain:**
   * Open your project -> **Settings -> Domains & Routes -> Add -> Custom Domain**.
   * Enter your subdomain (e.g., `grid.yourdomain.com`). Cloudflare automatically sets up DNS and free SSL.

### Option B: Cloudflare Pages

1. Go to **Cloudflare Dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git**.
2. Select your repo and configure:
   * **Framework preset:** Vite
   * **Build command:** `npm run build`
   * **Build output directory:** `dist`
3. Under **Custom domains**, add your subdomain (e.g., `grid.yourdomain.com`).

### Prerequisites for Contributors Editing Rust

If someone wants to modify `rust-engine/src/lib.rs`, they need:

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-pack
npm run build:wasm
```