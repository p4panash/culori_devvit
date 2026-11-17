/**
 * A colour swatch for name comments (PLAN §9.48): a hex alone gives the
 * thread nothing to look at, so each name comment carries a small image of
 * its colour. The PNG is drawn here (one colour, 1-bit palette, stored
 * deflate: no dependencies), uploaded once per colour to Reddit's media
 * host (apps can only show Reddit-hosted media) and its URL kept in Redis.
 */
import { media, redis } from '@devvit/web/server';

/** Swatch size in pixels: wide, so it reads as a chip under the text. */
export const SWATCH_W = 240;
export const SWATCH_H = 120;

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

const chunk = (type: string, data: number[]): number[] => {
  const body = new Uint8Array([...type].map((ch) => ch.charCodeAt(0)).concat(data));
  return [...u32(data.length), ...body, ...u32(crc32(body))];
};

/** zlib with one stored (uncompressed) deflate block; raw must be < 64 KiB. */
const zlibStored = (raw: Uint8Array): number[] => {
  let a = 1;
  let b = 0;
  for (const x of raw) {
    a = (a + x) % 65521;
    b = (b + a) % 65521;
  }
  const len = raw.length;
  return [0x78, 0x01, 0x01, len & 255, len >>> 8, ~len & 255, (~len >>> 8) & 255, ...raw, ...u32(((b << 16) | a) >>> 0)];
};

/** A solid PNG of `hex` (#RRGGBB), as bytes. */
export const swatchPng = (hex: string): Uint8Array => {
  const v = Number.parseInt(hex.replace('#', ''), 16);
  const rowBytes = 1 + Math.ceil(SWATCH_W / 8);
  // Every pixel is palette entry 0, so each row is a filter byte and zeros.
  const raw = new Uint8Array(rowBytes * SWATCH_H);
  return new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk('IHDR', [...u32(SWATCH_W), ...u32(SWATCH_H), 1, 3, 0, 0, 0]),
    ...chunk('PLTE', [(v >>> 16) & 255, (v >>> 8) & 255, v & 255]),
    ...chunk('IDAT', zlibStored(raw)),
    ...chunk('IEND', []),
  ]);
};

const swatchKey = (hex: string): string => `swatch:${hex.replace('#', '').toUpperCase()}`;

/**
 * The Reddit-hosted URL of `hex`'s swatch, uploaded the first time. Null
 * when the upload fails: the comment then goes out as text alone.
 */
export const swatchUrl = async (hex: string): Promise<string | null> => {
  const key = swatchKey(hex);
  const known = await redis.get(key);
  if (known !== undefined && known !== '') return known;
  try {
    const png = Buffer.from(swatchPng(hex)).toString('base64');
    const asset = await media.upload({ url: `data:image/png;base64,${png}`, type: 'image' });
    await redis.set(key, asset.mediaUrl);
    return asset.mediaUrl;
  } catch (error) {
    console.warn(`Swatch upload for ${hex} failed:`, error);
    return null;
  }
};
