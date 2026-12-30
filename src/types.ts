import type { FitMode } from './utils/layoutEngine';

export interface PhotoCrop {
  /** Horizontal pan offset in [-1, 1] (0 = center, +1 = dragged right showing left edge) */
  panX: number;
  /** Vertical pan offset in [-1, 1] (0 = center, +1 = dragged down showing top edge) */
  panY: number;
  /** Zoom factor in [1, 4] (1 = default cover/fit) */
  zoom: number;
}

export const DEFAULT_CROP: PhotoCrop = { panX: 0, panY: 0, zoom: 1 };

export interface PhotoLayer {
  /** Offset from default slot position, normalized to canvas dimensions */
  offsetX: number;
  offsetY: number;
  /** Size multiplier in [0.5, 2.2] */
  scale: number;
  /** Extra rotation in degrees [-45, 45] */
  rotationDelta: number;
  /** Higher zIndex renders on top */
  zIndex: number;
}

export const DEFAULT_LAYER: PhotoLayer = {
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  rotationDelta: 0,
  zIndex: 0,
};

export interface PhotoItem {
  id: string;
  file: File;
  url: string;
  name: string;
  crop: PhotoCrop;
  layer: PhotoLayer;
}

export interface CollageStyle {
  fitMode: FitMode;
  gap: number;
  padding: number;
  cornerRadius: number;
  bgColor: string;
  /** Overlap amount (10..60%) used in 'overlap' layout mode */
  overlapAmount: number;
  /** Max organic tilt angle (0..20 deg) used in 'overlap' layout mode */
  overlapTilt: number;
}

export interface BgPreset {
  id: string;
  label: string;
  value: string;
}

export const BG_PRESETS: BgPreset[] = [
  { id: 'white', label: 'White', value: '#FFFFFF' },
  { id: 'cream', label: 'Warm Cream', value: '#F5F0E6' },
  { id: 'black', label: 'Black', value: '#09090B' },
  { id: 'sage', label: 'Sage', value: '#DCE5DC' },
  { id: 'transparent', label: 'Transparent', value: 'transparent' },
];

export const EXPORT_RESOLUTIONS = [
  { value: 1080, label: '1080px', desc: 'Social / Web' },
  { value: 2048, label: '2048px', desc: 'HD' },
  { value: 4096, label: '4096px', desc: '4K Print' },
] as const;

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
