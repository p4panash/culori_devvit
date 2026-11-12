/** sRGB with channels in [0, 1] (gamma-encoded unless named `linear`). */
export type Rgb = { r: number; g: number; b: number };

const HEX_RE = /^#([0-9a-f]{6})$/i;

export const isHex = (hex: string): boolean => HEX_RE.test(hex);

/** Parses `#RRGGBB` (any case). Throws on anything else. */
export const hexToRgb = (hex: string): Rgb => {
  const m = HEX_RE.exec(hex);
  const digits = m?.[1];
  if (digits === undefined) {
    throw new Error(`Not a #RRGGBB colour: ${hex}`);
  }
  const n = parseInt(digits, 16);
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
};

const channel = (v: number): string =>
  Math.round(Math.min(1, Math.max(0, v)) * 255)
    .toString(16)
    .padStart(2, '0');

/** Formats as uppercase `#RRGGBB`, clamping each channel to [0, 1]. */
export const rgbToHex = ({ r, g, b }: Rgb): string =>
  `#${channel(r)}${channel(g)}${channel(b)}`.toUpperCase();
