import { inflateSync } from 'node:zlib';
import { expect } from 'vitest';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { richComment } from './comments';
import { SWATCH_H, SWATCH_W, crc32, swatchPng, swatchUrl } from './swatch';

const test = createDevvitTest();

/** The PNG's chunks, each with its CRC checked. */
const chunks = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const out: { type: string; data: Uint8Array }[] = [];
  for (let at = 8; at < png.length; ) {
    const len = view.getUint32(at);
    const body = png.subarray(at + 4, at + 8 + len);
    expect(view.getUint32(at + 8 + len)).toBe(crc32(body));
    out.push({ type: String.fromCharCode(...body.subarray(0, 4)), data: body.subarray(4) });
    at += 12 + len;
  }
  return out;
};

test('the swatch is a valid one-colour PNG of the hex', () => {
  const png = swatchPng('#9AA56A');
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const cs = chunks(png);
  expect(cs.map((c) => c.type)).toEqual(['IHDR', 'PLTE', 'IDAT', 'IEND']);
  const ihdr = new DataView(cs[0]?.data.buffer ?? new ArrayBuffer(13), cs[0]?.data.byteOffset);
  expect([ihdr.getUint32(0), ihdr.getUint32(4)]).toEqual([SWATCH_W, SWATCH_H]);
  expect([...(cs[1]?.data ?? [])]).toEqual([0x9a, 0xa5, 0x6a]);
  const raw = inflateSync(cs[2]?.data ?? new Uint8Array());
  expect(raw.length).toBe((1 + SWATCH_W / 8) * SWATCH_H);
  expect(raw.every((b) => b === 0)).toBe(true);
  expect(png.length).toBeLessThan(4_500);
});

test('a colour uploads once; later names reuse its URL', async ({ mocks }) => {
  const first = await swatchUrl('#9aa56a');
  expect(first).not.toBeNull();
  expect(await swatchUrl('#9AA56A')).toBe(first);
  expect(mocks.media.uploads).toHaveLength(1);
  expect(mocks.media.uploads[0]?.url.startsWith('data:image/png;base64,')).toBe(true);
});

test('rich text: the name in bold, the line under it, then the swatch', () => {
  expect(richComment('**Dusty Plum**\n\nRound 7 · #9AA56A', 'https://i.redd.it/a.png')).toEqual({
    document: [
      { e: 'par', c: [{ e: 'text', t: 'Dusty Plum', f: [[1, 0, 10]] }] },
      { e: 'par', c: [{ e: 'text', t: 'Round 7 · #9AA56A' }] },
      { e: 'img', mediaUrl: 'https://i.redd.it/a.png' },
    ],
  });
});
