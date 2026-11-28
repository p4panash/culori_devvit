/** The share image (M12): a valid PNG, small, and no answers in it. */
import { inflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generatePlate } from '../../shared/engine/plate';
import { SHARE_H, SHARE_W, deflateRuns, shareImagePng, shownColours } from './shareImage';

/** The IDAT stream, inflated by Node's own zlib, and the palette. */
const decode = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let at = 8;
  const idat: Uint8Array[] = [];
  let plte = new Uint8Array();
  while (at < png.length) {
    const len = view.getUint32(at);
    const type = String.fromCharCode(...png.slice(at + 4, at + 8));
    const data = png.slice(at + 8, at + 8 + len);
    if (type === 'IDAT') idat.push(data);
    if (type === 'PLTE') plte = data;
    at += 12 + len;
  }
  return { raw: inflateSync(Buffer.concat(idat)), plte };
};

describe('share image', () => {
  it('deflates runs that zlib reads back', () => {
    const raw = new Uint8Array(5000);
    for (let i = 0; i < raw.length; i++) raw[i] = i % 700 < 400 ? 7 : i % 3;
    expect(Buffer.from(inflateSync(Buffer.from(deflateRuns(raw))))).toEqual(Buffer.from(raw));
  });

  it('is a 1200×630 PNG of a few KB, with the colours shown before a pick', () => {
    const plate = generatePlate('2026-12-06');
    const png = shareImagePng(plate);
    if (process.env.SHARE_PREVIEW !== undefined) writeFileSync(process.env.SHARE_PREVIEW, png);
    expect(png.length).toBeLessThan(40_000);
    const { raw, plte } = decode(png);
    expect(raw.length).toBe((SHARE_W + 1) * SHARE_H);
    const hexes = [...Array(plte.length / 3).keys()].map(
      (i) => `#${[...plte.slice(i * 3, i * 3 + 3)].map((b) => b.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
    );
    const shown = shownColours(plate).map((h) => h.toUpperCase());
    expect(hexes.slice(2)).toEqual(shown);
    // A harmony round's answer is never in it unless also shown elsewhere.
    for (const r of plate.rounds) {
      if (r.kind === 'match') continue;
      const ans = r.choices[r.answer]?.hex.toUpperCase() ?? '';
      if (!shown.includes(ans)) expect(hexes).not.toContain(ans);
    }
  });
});
