use fast_image_resize::{
    images::Image as FirImage, FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer,
};
use image::{
    codecs::{jpeg::JpegEncoder, png::PngEncoder, webp::WebPEncoder},
    imageops, DynamicImage, ExtendedColorType, ImageEncoder, Rgba, RgbaImage,
};
use serde::Deserialize;
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CollageConfig {
    canvas_width: u32,
    canvas_height: u32,
    bg_color: String,
    corner_radius: f32,
    fit_mode: String,
    format: String,
    quality: u8,
    slots: Vec<SlotConfig>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SlotConfig {
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    image_index: Option<u32>,
    #[serde(default)]
    pan_x: f64,
    #[serde(default)]
    pan_y: f64,
    #[serde(default = "default_zoom")]
    zoom: f64,
    #[serde(default)]
    rotation: f32,
    #[serde(default)]
    z_index: i32,
}

fn default_zoom() -> f64 {
    1.0
}

fn parse_bg_color(hex: &str, allow_alpha: bool) -> [u8; 4] {
    let trimmed = hex.trim();
    if trimmed.eq_ignore_ascii_case("transparent") {
        return if allow_alpha {
            [0, 0, 0, 0]
        } else {
            [255, 255, 255, 255]
        };
    }
    let clean = trimmed.trim_start_matches('#');
    if clean.len() == 6 {
        if let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&clean[0..2], 16),
            u8::from_str_radix(&clean[2..4], 16),
            u8::from_str_radix(&clean[4..6], 16),
        ) {
            return [r, g, b, 255];
        }
    } else if clean.len() == 8 {
        if let (Ok(r), Ok(g), Ok(b), Ok(a)) = (
            u8::from_str_radix(&clean[0..2], 16),
            u8::from_str_radix(&clean[2..4], 16),
            u8::from_str_radix(&clean[4..6], 16),
            u8::from_str_radix(&clean[6..8], 16),
        ) {
            return [r, g, b, if allow_alpha { a } else { 255 }];
        }
    }
    [255, 255, 255, 255]
}

/// Reads EXIF orientation (1..=8) from JPEG APP1 EXIF segment. Returns 1 if absent/non-JPEG.
fn read_jpeg_exif_orientation(bytes: &[u8]) -> u16 {
    if bytes.len() < 12 || bytes[0] != 0xFF || bytes[1] != 0xD8 {
        return 1;
    }
    let mut pos = 2usize;
    while pos + 4 <= bytes.len() {
        if bytes[pos] != 0xFF {
            break;
        }
        // Skip padding 0xFF bytes
        while pos < bytes.len() && bytes[pos] == 0xFF {
            pos += 1;
        }
        if pos >= bytes.len() {
            break;
        }
        let marker = bytes[pos];
        pos += 1;
        // Start of Scan or End of Image
        if marker == 0xDA || marker == 0xD9 {
            break;
        }
        if pos + 2 > bytes.len() {
            break;
        }
        let seg_len = u16::from_be_bytes([bytes[pos], bytes[pos + 1]]) as usize;
        if seg_len < 2 || pos + seg_len > bytes.len() {
            break;
        }
        if marker == 0xE1 && seg_len >= 16 {
            let seg = &bytes[pos + 2..pos + seg_len];
            if seg.starts_with(b"Exif\0\0") {
                return parse_tiff_orientation(&seg[6..]);
            }
        }
        pos += seg_len;
    }
    1
}

fn parse_tiff_orientation(tiff: &[u8]) -> u16 {
    if tiff.len() < 8 {
        return 1;
    }
    let little_endian = match &tiff[0..2] {
        b"II" => true,
        b"MM" => false,
        _ => return 1,
    };
    let read_u16 = |off: usize| -> Option<u16> {
        let b = tiff.get(off..off + 2)?;
        Some(if little_endian {
            u16::from_le_bytes([b[0], b[1]])
        } else {
            u16::from_be_bytes([b[0], b[1]])
        })
    };
    let read_u32 = |off: usize| -> Option<u32> {
        let b = tiff.get(off..off + 4)?;
        Some(if little_endian {
            u32::from_le_bytes([b[0], b[1], b[2], b[3]])
        } else {
            u32::from_be_bytes([b[0], b[1], b[2], b[3]])
        })
    };

    let ifd_offset = match read_u32(4) {
        Some(o) => o as usize,
        None => return 1,
    };
    let entry_count = match read_u16(ifd_offset) {
        Some(c) => c as usize,
        None => return 1,
    };
    for i in 0..entry_count {
        let entry_off = ifd_offset + 2 + i * 12;
        if let Some(tag) = read_u16(entry_off) {
            if tag == 0x0112 {
                if let Some(val) = read_u16(entry_off + 8) {
                    if (1..=8).contains(&val) {
                        return val;
                    }
                }
            }
        }
    }
    1
}

fn apply_exif_orientation(img: DynamicImage, orientation: u16) -> RgbaImage {
    let rgba = img.into_rgba8();
    match orientation {
        2 => imageops::flip_horizontal(&rgba),
        3 => imageops::rotate180(&rgba),
        4 => imageops::flip_vertical(&rgba),
        5 => imageops::flip_horizontal(&imageops::rotate90(&rgba)),
        6 => imageops::rotate90(&rgba),
        7 => imageops::flip_horizontal(&imageops::rotate270(&rgba)),
        8 => imageops::rotate270(&rgba),
        _ => rgba,
    }
}

/// Smooth anti-aliased rounded-rectangle coverage in [0.0, 1.0] for floating-point local coords (x, y) in [0, w] x [0, h].
#[inline]
fn rounded_rect_alpha_f32(x: f32, y: f32, w: f32, h: f32, radius: f32) -> f32 {
    let half_w = w * 0.5;
    let half_h = h * 0.5;
    let r = radius.max(0.0).min(half_w).min(half_h);
    let qx = (x - half_w).abs() - (half_w - r);
    let qy = (y - half_h).abs() - (half_h - r);
    let out_dist = (qx.max(0.0).powi(2) + qy.max(0.0).powi(2)).sqrt();
    let in_dist = qx.max(qy).min(0.0);
    let sdf = out_dist + in_dist - r;
    (0.5 - sdf).clamp(0.0, 1.0)
}

#[inline]
fn sample_bilinear(buf: &[u8], w: u32, h: u32, x: f32, y: f32) -> [u8; 4] {
    let fx = (x - 0.5).clamp(0.0, (w - 1) as f32);
    let fy = (y - 0.5).clamp(0.0, (h - 1) as f32);
    let x0 = fx.floor() as u32;
    let y0 = fy.floor() as u32;
    let x1 = (x0 + 1).min(w - 1);
    let y1 = (y0 + 1).min(h - 1);
    let tx = fx - x0 as f32;
    let ty = fy - y0 as f32;

    let idx = |px: u32, py: u32| -> usize { ((py * w + px) * 4) as usize };
    let i00 = idx(x0, y0);
    let i10 = idx(x1, y0);
    let i01 = idx(x0, y1);
    let i11 = idx(x1, y1);

    let mut out = [0u8; 4];
    for c in 0..4 {
        let top = buf[i00 + c] as f32 * (1.0 - tx) + buf[i10 + c] as f32 * tx;
        let bot = buf[i01 + c] as f32 * (1.0 - tx) + buf[i11 + c] as f32 * tx;
        out[c] = (top * (1.0 - ty) + bot * ty).round().clamp(0.0, 255.0) as u8;
    }
    out
}

/// Smooth anti-aliased rounded-rectangle coverage in [0.0, 1.0] for pixel (px, py) inside (w, h).
#[inline]
fn rounded_rect_alpha(px: u32, py: u32, w: u32, h: u32, radius: f32) -> f32 {
    if radius <= 0.0 {
        return 1.0;
    }
    let r = radius.min(w as f32 * 0.5).min(h as f32 * 0.5);
    let x = px as f32 + 0.5;
    let y = py as f32 + 0.5;
    let wf = w as f32;
    let hf = h as f32;

    let dx = if x < r {
        r - x
    } else if x > wf - r {
        x - (wf - r)
    } else {
        0.0
    };
    let dy = if y < r {
        r - y
    } else if y > hf - r {
        y - (hf - r)
    } else {
        0.0
    };

    if dx == 0.0 || dy == 0.0 {
        return 1.0;
    }
    let dist = (dx * dx + dy * dy).sqrt();
    (r + 0.5 - dist).clamp(0.0, 1.0)
}

#[inline]
fn blend_pixel(dst: &mut Rgba<u8>, src: [u8; 4], mask_alpha: f32) {
    let sa = (src[3] as f32 / 255.0) * mask_alpha;
    if sa <= 0.0 {
        return;
    }
    if sa >= 1.0 {
        *dst = Rgba([src[0], src[1], src[2], 255]);
        return;
    }
    let da = dst[3] as f32 / 255.0;
    let out_a = sa + da * (1.0 - sa);
    if out_a <= 0.0 {
        *dst = Rgba([0, 0, 0, 0]);
        return;
    }
    let blend = |sc: u8, dc: u8| -> u8 {
        let v = (sc as f32 * sa + dc as f32 * da * (1.0 - sa)) / out_a;
        v.round().clamp(0.0, 255.0) as u8
    };
    *dst = Rgba([
        blend(src[0], dst[0]),
        blend(src[1], dst[1]),
        blend(src[2], dst[2]),
        (out_a * 255.0).round().clamp(0.0, 255.0) as u8,
    ]);
}

fn render_collage_impl(
    config_json: &str,
    image_buffers: js_sys::Array,
    on_progress: Option<&js_sys::Function>,
) -> Result<js_sys::Uint8Array, JsValue> {
    let config: CollageConfig = serde_json::from_str(config_json)
        .map_err(|e| JsValue::from_str(&format!("Invalid config JSON: {e}")))?;

    if config.canvas_width == 0 || config.canvas_height == 0 {
        return Err(JsValue::from_str("Canvas dimensions must be > 0"));
    }

    let format_lower = config.format.to_ascii_lowercase();
    let allow_alpha = format_lower != "jpeg" && format_lower != "jpg";
    let bg = parse_bg_color(&config.bg_color, allow_alpha);

    let mut canvas = RgbaImage::from_pixel(config.canvas_width, config.canvas_height, Rgba(bg));
    let mut resizer = Resizer::new();
    let is_contain = config.fit_mode.eq_ignore_ascii_case("contain");

    let total_filled = config
        .slots
        .iter()
        .filter(|s| s.image_index.is_some())
        .count() as u32;
    let mut processed: u32 = 0;

    // Sort slots back-to-front by (z_index, original_order) so overlapping photos layer accurately.
    let mut ordered_indices: Vec<usize> = (0..config.slots.len()).collect();
    ordered_indices.sort_by_key(|&i| (config.slots[i].z_index, i));

    // Strictly process one slot at a time so decoded source buffers are dropped immediately.
    for slot_idx in ordered_indices {
        let slot = &config.slots[slot_idx];
        let img_idx = match slot.image_index {
            Some(idx) => idx,
            None => continue,
        };
        if slot.w == 0 || slot.h == 0 {
            continue;
        }

        let js_val = image_buffers.get(img_idx);
        if js_val.is_undefined() || js_val.is_null() {
            continue;
        }
        let uint8 = js_sys::Uint8Array::new(&js_val);
        let raw_bytes = uint8.to_vec();
        if raw_bytes.is_empty() {
            continue;
        }

        let orientation = read_jpeg_exif_orientation(&raw_bytes);
        let decoded = image::load_from_memory(&raw_bytes)
            .map_err(|e| JsValue::from_str(&format!("Failed to decode photo #{}: {e}", img_idx + 1)))?;
        drop(raw_bytes);

        let src_rgba = apply_exif_orientation(decoded, orientation);
        let (src_w, src_h) = src_rgba.dimensions();
        if src_w == 0 || src_h == 0 {
            continue;
        }

        let src_fir = FirImage::from_vec_u8(src_w, src_h, src_rgba.into_raw(), PixelType::U8x4)
            .map_err(|e| JsValue::from_str(&format!("Resize source error: {e}")))?;

        let zoom = slot.zoom.clamp(1.0, 4.0);
        let pan_x = slot.pan_x.clamp(-1.0, 1.0);
        let pan_y = slot.pan_y.clamp(-1.0, 1.0);

        let (dst_w, dst_h, offset_x, offset_y, resize_opts) = if is_contain && zoom <= 1.001 {
            let scale = (slot.w as f64 / src_w as f64).min(slot.h as f64 / src_h as f64);
            let fit_w = ((src_w as f64 * scale).round() as u32).clamp(1, slot.w);
            let fit_h = ((src_h as f64 * scale).round() as u32).clamp(1, slot.h);
            let ox = (slot.w - fit_w) / 2;
            let oy = (slot.h - fit_h) / 2;
            let opts = ResizeOptions::new()
                .resize_alg(ResizeAlg::Convolution(FilterType::CatmullRom));
            (fit_w, fit_h, ox, oy, opts)
        } else {
            // Cover or zoomed crop: matches layoutEngine.ts computeCropRect 1:1
            let src_wf = src_w as f64;
            let src_hf = src_h as f64;
            let src_aspect = src_wf / src_hf;
            let dst_aspect = slot.w as f64 / slot.h as f64;
            let (base_w, base_h) = if src_aspect > dst_aspect {
                ((src_hf * dst_aspect).min(src_wf), src_hf)
            } else {
                (src_wf, (src_wf / dst_aspect).min(src_hf))
            };
            let crop_w = (base_w / zoom).max(1.0);
            let crop_h = (base_h / zoom).max(1.0);
            let max_pan_x = ((src_wf - crop_w) * 0.5).max(0.0);
            let max_pan_y = ((src_hf - crop_h) * 0.5).max(0.0);
            let crop_x = (max_pan_x - pan_x * max_pan_x).clamp(0.0, (src_wf - crop_w).max(0.0));
            let crop_y = (max_pan_y - pan_y * max_pan_y).clamp(0.0, (src_hf - crop_h).max(0.0));

            let opts = ResizeOptions::new()
                .resize_alg(ResizeAlg::Convolution(FilterType::CatmullRom))
                .crop(crop_x, crop_y, crop_w, crop_h);
            (slot.w, slot.h, 0, 0, opts)
        };

        let mut dst_fir = FirImage::new(dst_w, dst_h, PixelType::U8x4);
        resizer
            .resize(&src_fir, &mut dst_fir, &resize_opts)
            .map_err(|e| JsValue::from_str(&format!("Resize failed: {e}")))?;
        drop(src_fir);

        let dst_buf = dst_fir.into_vec();
        let radius = config.corner_radius.max(0.0);
        let canvas_w_i32 = config.canvas_width as i32;
        let canvas_h_i32 = config.canvas_height as i32;

        if slot.rotation.abs() < 0.01 {
            for py in 0..dst_h {
                let cy = slot.y + (offset_y + py) as i32;
                if cy < 0 || cy >= canvas_h_i32 {
                    continue;
                }
                let row_start = (py * dst_w * 4) as usize;
                for px in 0..dst_w {
                    let cx = slot.x + (offset_x + px) as i32;
                    if cx < 0 || cx >= canvas_w_i32 {
                        continue;
                    }
                    let mask =
                        rounded_rect_alpha(offset_x + px, offset_y + py, slot.w, slot.h, radius);
                    if mask <= 0.0 {
                        continue;
                    }
                    let i = row_start + (px * 4) as usize;
                    let src_px = [dst_buf[i], dst_buf[i + 1], dst_buf[i + 2], dst_buf[i + 3]];
                    let dst_px = canvas.get_pixel_mut(cx as u32, cy as u32);
                    blend_pixel(dst_px, src_px, mask);
                }
            }
        } else {
            let theta = slot.rotation.to_radians();
            let cos_t = theta.cos();
            let sin_t = theta.sin();
            let sw = slot.w as f32;
            let sh = slot.h as f32;
            let center_x = slot.x as f32 + sw * 0.5;
            let center_y = slot.y as f32 + sh * 0.5;

            let half_ext_x = (sw * 0.5 * cos_t.abs() + sh * 0.5 * sin_t.abs()).ceil() + 2.0;
            let half_ext_y = (sw * 0.5 * sin_t.abs() + sh * 0.5 * cos_t.abs()).ceil() + 2.0;

            let min_x = ((center_x - half_ext_x).floor() as i32).max(0);
            let max_x = ((center_x + half_ext_x).ceil() as i32).min(canvas_w_i32 - 1);
            let min_y = ((center_y - half_ext_y).floor() as i32).max(0);
            let max_y = ((center_y + half_ext_y).ceil() as i32).min(canvas_h_i32 - 1);

            let ox_f = offset_x as f32;
            let oy_f = offset_y as f32;
            let dw_f = dst_w as f32;
            let dh_f = dst_h as f32;

            for cy in min_y..=max_y {
                let dy = cy as f32 + 0.5 - center_y;
                for cx in min_x..=max_x {
                    let dx = cx as f32 + 0.5 - center_x;
                    // Inverse rotation into local slot coordinates
                    let lx = dx * cos_t + dy * sin_t + sw * 0.5;
                    let ly = -dx * sin_t + dy * cos_t + sh * 0.5;

                    let mask = rounded_rect_alpha_f32(lx, ly, sw, sh, radius);
                    if mask <= 0.0 {
                        continue;
                    }
                    let sx = lx - ox_f;
                    let sy = ly - oy_f;
                    if sx < 0.0 || sy < 0.0 || sx >= dw_f || sy >= dh_f {
                        continue;
                    }
                    let src_px = sample_bilinear(&dst_buf, dst_w, dst_h, sx, sy);
                    let dst_px = canvas.get_pixel_mut(cx as u32, cy as u32);
                    blend_pixel(dst_px, src_px, mask);
                }
            }
        }
        drop(dst_buf);

        processed += 1;
        if let Some(cb) = on_progress {
            let _ = cb.call2(
                &JsValue::NULL,
                &JsValue::from(processed),
                &JsValue::from(total_filled),
            );
        }
    }

    // Encode output image
    let mut output: Vec<u8> = Vec::new();
    match format_lower.as_str() {
        "jpeg" | "jpg" => {
            let quality = config.quality.clamp(70, 100);
            let mut rgb = Vec::with_capacity((config.canvas_width * config.canvas_height * 3) as usize);
            for p in canvas.pixels() {
                rgb.push(p[0]);
                rgb.push(p[1]);
                rgb.push(p[2]);
            }
            drop(canvas);
            let encoder = JpegEncoder::new_with_quality(&mut output, quality);
            encoder
                .write_image(&rgb, config.canvas_width, config.canvas_height, ExtendedColorType::Rgb8)
                .map_err(|e| JsValue::from_str(&format!("JPEG encode error: {e}")))?;
        }
        "webp" => {
            let encoder = WebPEncoder::new_lossless(&mut output);
            encoder
                .write_image(
                    canvas.as_raw(),
                    config.canvas_width,
                    config.canvas_height,
                    ExtendedColorType::Rgba8,
                )
                .map_err(|e| JsValue::from_str(&format!("WebP encode error: {e}")))?;
        }
        _ => {
            let encoder = PngEncoder::new(&mut output);
            encoder
                .write_image(
                    canvas.as_raw(),
                    config.canvas_width,
                    config.canvas_height,
                    ExtendedColorType::Rgba8,
                )
                .map_err(|e| JsValue::from_str(&format!("PNG encode error: {e}")))?;
        }
    }

    Ok(js_sys::Uint8Array::from(output.as_slice()))
}

#[wasm_bindgen]
pub fn render_collage(
    config_json: &str,
    image_buffers: js_sys::Array,
) -> Result<js_sys::Uint8Array, JsValue> {
    render_collage_impl(config_json, image_buffers, None)
}

#[wasm_bindgen]
pub fn render_collage_with_progress(
    config_json: &str,
    image_buffers: js_sys::Array,
    on_progress: &js_sys::Function,
) -> Result<js_sys::Uint8Array, JsValue> {
    render_collage_impl(config_json, image_buffers, Some(on_progress))
}
