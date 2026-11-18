/**
 * M9 engine (PLAN §9.13, §9.57): palettes, crowned colours as match goals
 * through an append-only pool, and resumable generation. Plates with no pool
 * and the default palette must stay byte-identical (the golden hash in
 * plate.test.ts guards that).
 */
import { describe, expect, it } from 'vitest';
import { PALETTES, PALETTE_ORDER, REGION_SHARE } from '../config';
import { hexToOklch, oklchToHex } from '../color/oklab';
import { isInGamut } from '../color/gamut';
import { addDays } from './calendar';
import { generateFrom, generatePlate } from './plate';
import { goalColors, onArc } from './rounds/match';
import { validatePlate } from './validate';
import { NAMED_COLORS } from '../palette';
import { candidateView } from '../vote';

/** Ring colours at dawn's L and C, every 7°: a stand-in for crowned colours. */
const CROWNED = Array.from({ length: 50 }, (_, i) => oklchToHex({ l: 0.72, c: 0.12, h: (i * 7.2) % 360 }));

const goalHexes = (date: string, palette: string): string[] =>
  generatePlate(date, { palette }).rounds.flatMap((r) => (r.kind === 'match' ? [r.goal.hex] : []));

describe('palettes', () => {
  it('every palette in the rotation exists and its ring is in gamut at every hue', () => {
    for (const id of PALETTE_ORDER) {
      const p = PALETTES[id];
      expect(p, id).toBeDefined();
      if (p === undefined) continue;
      for (let h = 0; h < 360; h += 5) expect(isInGamut({ l: p.ringL, c: p.ringC, h }), `${id} ${h}`).toBe(true);
      expect(p.paper.c).toBeLessThanOrEqual(0.015);
    }
  });

  it('the vote strip draws the ring at the palette’s L and C on its paper', () => {
    const noon = PALETTES.noon;
    if (noon === undefined) throw new Error('noon missing');
    const v = candidateView(noon);
    expect(v.strip).toHaveLength(8);
    for (const hex of v.strip) expect(hexToOklch(hex).l).toBeCloseTo(0.76, 2);
    expect(v.paper.light).not.toBe('#e5e6e7');
    const dawn = PALETTES.dawn;
    if (dawn === undefined) throw new Error('dawn missing');
    expect(candidateView(dawn).paper).toEqual({ light: '#e5e6e7', dark: '#0c0d0e' });
  });

  it('a hue arc may wrap past 360', () => {
    expect(onArc(350, { from: 340, to: 20 })).toBe(true);
    expect(onArc(10, { from: 340, to: 20 })).toBe(true);
    expect(onArc(30, { from: 340, to: 20 })).toBe(false);
    expect(onArc(100, { from: 70, to: 115 })).toBe(true);
  });

  it('a palette builds valid plates in its ring, and leans its match goals to its region', () => {
    const week = Array.from({ length: 7 }, (_, i) => addDays('2026-11-30', i));
    let tideOn = 0;
    let dawnOn = 0;
    let n = 0;
    const tide = PALETTES.tide;
    if (tide?.region === undefined) throw new Error('tide has no region');
    for (const date of week) {
      const plate = generatePlate(date, { palette: 'tide' });
      expect(plate.palette).toBe('tide');
      expect(validatePlate(plate).ok, date).toBe(true);
      for (const r of plate.rounds) if (r.kind === 'harmony') expect(r.ring).toEqual({ l: 0.74, c: 0.12 });
      const t = goalHexes(date, 'tide');
      const d = goalHexes(date, 'dawn');
      tideOn += t.filter((h) => onArc(hexToOklch(h).h, tide.region ?? { from: 0, to: 0 })).length;
      dawnOn += d.filter((h) => onArc(hexToOklch(h).h, tide.region ?? { from: 0, to: 0 })).length;
      n += t.length;
    }
    expect(REGION_SHARE).toBeGreaterThan(0);
    // More goals in the region than dawn draws there, without taking over.
    expect(tideOn).toBeGreaterThan(dawnOn);
    expect(tideOn).toBeLessThan(n);
  }, 120_000);
});

describe('the crowned pool', () => {
  it('no pool is the static pool, colour for colour', () => {
    expect(goalColors()).toBe(NAMED_COLORS);
    expect(goalColors([])).toBe(NAMED_COLORS);
  });

  it('crowned colours join after the static ones, deduplicated, with their pool index', () => {
    const first = NAMED_COLORS[0]?.hex ?? '';
    const g = goalColors([first, '#123456', '#123456', '#abcdef']);
    expect(g).toHaveLength(NAMED_COLORS.length + 2);
    expect(g.at(-2)).toEqual({ hex: '#123456', name: '', pool: 1 });
    expect(g.at(-1)).toEqual({ hex: '#ABCDEF', name: '', pool: 3 });
  });

  it('a plate with a pool records its version, draws pool goals by index with no name, and reproduces', () => {
    const dates = Array.from({ length: 4 }, (_, i) => addDays('2026-11-23', i));
    let fromPool = 0;
    for (const date of dates) {
      const plate = generatePlate(date, { pool: CROWNED });
      expect(plate.poolVersion).toBe(CROWNED.length);
      expect(validatePlate(plate).ok).toBe(true);
      expect(JSON.stringify(generatePlate(date, { pool: CROWNED }))).toBe(JSON.stringify(plate));
      for (const r of plate.rounds) {
        if (r.kind !== 'match' || r.goalPool === undefined) continue;
        fromPool++;
        expect(r.goalName).toBeNull();
        expect(CROWNED[r.goalPool]?.toUpperCase()).toBe(r.goal.hex.toUpperCase());
      }
    }
    expect(fromPool).toBeGreaterThan(0);
  }, 60_000);

  it('a plate without a pool has no poolVersion field at all', () => {
    const plate = generatePlate('2026-11-23');
    expect('poolVersion' in plate).toBe(false);
    expect(plate.rounds.some((r) => 'goalPool' in r)).toBe(false);
  });
});

describe('resumable generation', () => {
  it('run from 0 it finds what generatePlate finds, and resuming after a pause does too', () => {
    // 8 Dec (a Fan day) builds at attempt 27, so it can pause on the way.
    const date = '2026-12-08';
    const whole = generatePlate(date);
    expect(whole.attempt).toBeGreaterThan(0);
    const all = generateFrom(date, {}, 0, () => false);
    expect(all.kind === 'plate' && JSON.stringify(all.plate)).toBe(JSON.stringify(whole));

    let step = generateFrom(date, {}, 0, () => true);
    let calls = 1;
    while (step.kind === 'paused') {
      step = generateFrom(date, {}, step.next, () => true);
      calls++;
    }
    expect(calls).toBe(whole.attempt + 1);
    expect(step.kind === 'plate' && JSON.stringify(step.plate)).toBe(JSON.stringify(whole));
  }, 180_000);
});
