/**
 * The share image per plate (PLAN §3.2, M12): what Reddit shows when a
 * plate's post is shared off Reddit (link previews) and as its thumbnail in
 * compact feeds. The plate's sixteen windows, lit, on the game's dark ground,
 * in the colour each round shows before you pick (a match round's goal, a
 * harmony round's first corner), so it gives no answer away.
 *
 * The PNG is drawn here with no dependencies, like the name swatches: an
 * 8-bit palette, every row filtered "Up" and deflated as runs (fixed
 * Huffman codes, distance 1), which shrinks flat colour to a few KB. It is
 * uploaded to Reddit's media host (`shareImageUrl` must be on i.redd.it) and
 * soft-fails: a post without it gets Reddit's generic image.
 */
import { media } from '@devvit/web/server';
import type { Plate } from '../../shared/types';
import { crc32 } from './swatch';

export const SHARE_W = 1200;
export const SHARE_H = 630;

/** Lantern's dark tokens (`tokens.css`): the ground and the window frame. */
const GROUND = '#0C0D0E';
const MULLION = '#1D2022';

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

const chunk = (type: string, data: Uint8Array): Uint8Array => {
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  const out = new Uint8Array(12 + data.length);
  out.set(u32(data.length), 0);
  out.set(body, 4);
  out.set(u32(crc32(body)), 8 + data.length);
  return out;
};

/** Bits, least significant first, as deflate packs them. */
class BitWriter {
  private bytes: number[] = [];
  private cur = 0;
  private n = 0;
  bits(value: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.cur |= ((value >>> i) & 1) << this.n;
      if (++this.n === 8) this.flush();
    }
  }
  /** A Huffman code: most significant bit first. */
  code(value: number, count: number): void {
    for (let i = count - 1; i >= 0; i--) this.bits((value >>> i) & 1, 1);
  }
  flush(): void {
    this.bytes.push(this.cur);
    this.cur = 0;
    this.n = 0;
  }
  done(): number[] {
    if (this.n > 0) this.flush();
    return this.bytes;
  }
}

/** Fixed Huffman code for a literal/length symbol (RFC 1951 §3.2.6). */
const litLen = (w: BitWriter, sym: number): void => {
  if (sym < 144) w.code(0x30 + sym, 8);
  else if (sym < 256) w.code(0x190 + sym - 144, 9);
  else if (sym < 280) w.code(sym - 256, 7);
  else w.code(0xc0 + sym - 280, 8);
};

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];

/** A back-reference of `len` (3–258) at distance 1. */
const run = (w: BitWriter, len: number): void => {
  let i = LEN_BASE.length - 1;
  while ((LEN_BASE[i] ?? 0) > len) i--;
  litLen(w, 257 + i);
  w.bits(len - (LEN_BASE[i] ?? 0), LEN_EXTRA[i] ?? 0);
  w.code(0, 5); // distance code 0 = distance 1, no extra bits
};

/** zlib stream: one fixed-Huffman block of literals and runs. */
export const deflateRuns = (raw: Uint8Array): Uint8Array => {
  const w = new BitWriter();
  w.bits(1, 1); // final block
  w.bits(1, 2); // fixed Huffman
  let i = 0;
  while (i < raw.length) {
    const b = raw[i] ?? 0;
    litLen(w, b);
    let j = i + 1;
    while (j < raw.length && raw[j] === b && j - i - 1 < 258) j++;
    let rest = j - i - 1;
    while (rest >= 3) {
      const len = Math.min(258, rest);
      run(w, len);
      rest -= len;
    }
    for (; rest > 0; rest--) litLen(w, b);
    i = j;
  }
  litLen(w, 256);
  let a = 1;
  let s = 0;
  for (const x of raw) {
    a = (a + x) % 65521;
    s = (s + a) % 65521;
  }
  return new Uint8Array([0x78, 0x01, ...w.done(), ...u32(((s << 16) | a) >>> 0)]);
};

const rgb = (hex: string): number[] => {
  const v = Number.parseInt(hex.replace('#', ''), 16);
  return [(v >>> 16) & 255, (v >>> 8) & 255, v & 255];
};

/** The colour each round shows before a pick: no answers. */
export const shownColours = (plate: Plate): string[] =>
  plate.rounds.map((r) => (r.kind === 'match' ? r.goal.hex : (r.corners[0]?.hex ?? GROUND)));

/** The share image as PNG bytes: the plate's windows, centred, 4 to a row. */
export const shareImagePng = (plate: Plate): Uint8Array => {
  const colours = shownColours(plate);
  const palette = [GROUND, MULLION, ...colours];
  const cols = 4;
  const rows = Math.ceil(colours.length / cols);
  const gap = 12;
  const pad = 14;
  const cell = Math.floor((SHARE_H - 2 * 60 - 2 * pad - (rows - 1) * gap) / rows);
  const boxW = cols * cell + (cols - 1) * gap + 2 * pad;
  const boxH = rows * cell + (rows - 1) * gap + 2 * pad;
  const x0 = Math.floor((SHARE_W - boxW) / 2);
  const y0 = Math.floor((SHARE_H - boxH) / 2);

  const index = (x: number, y: number): number => {
    const bx = x - x0;
    const by = y - y0;
    if (bx < 0 || by < 0 || bx >= boxW || by >= boxH) return 0;
    const cx = bx - pad;
    const cy = by - pad;
    const col = Math.floor(cx / (cell + gap));
    const row = Math.floor(cy / (cell + gap));
    if (cx < 0 || cy < 0 || col >= cols || row >= rows) return 1;
    if (cx - col * (cell + gap) >= cell || cy - row * (cell + gap) >= cell) return 1;
    const k = row * cols + col;
    return k < colours.length ? 2 + k : 1;
  };

  const stride = SHARE_W + 1;
  const raw = new Uint8Array(stride * SHARE_H);
  let prev: Uint8Array | null = null;
  for (let y = 0; y < SHARE_H; y++) {
    const line = new Uint8Array(SHARE_W);
    for (let x = 0; x < SHARE_W; x++) line[x] = index(x, y);
    const at = y * stride;
    if (prev === null) {
      raw[at] = 0;
      raw.set(line, at + 1);
    } else {
      // Filter "Up": each byte minus the one above, so repeated rows are zeros.
      raw[at] = 2;
      for (let x = 0; x < SHARE_W; x++) raw[at + 1 + x] = ((line[x] ?? 0) - (prev[x] ?? 0)) & 255;
    }
    prev = line;
  }

  const header = new Uint8Array([...u32(SHARE_W), ...u32(SHARE_H), 8, 3, 0, 0, 0]);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('PLTE', new Uint8Array(palette.flatMap(rgb))),
    chunk('IDAT', deflateRuns(raw)),
    chunk('IEND', new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** Uploads the plate's share image; its i.redd.it URL, or null on failure. */
export const uploadShareImage = async (plate: Plate): Promise<string | null> => {
  try {
    const png = Buffer.from(shareImagePng(plate)).toString('base64');
    const asset = await media.upload({ url: `data:image/png;base64,${png}`, type: 'image' });
    return asset.mediaUrl;
  } catch (error) {
    console.warn(`Share image for plate ${plate.number} failed:`, error);
    return null;
  }
};
