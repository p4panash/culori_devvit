import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRng, cyrb128, pick, randInt, randRange, shuffle } from './rng';

const SEED = 'plate:v1:2026-11-23:0';

describe('createRng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = createRng(SEED);
    const b = createRng(SEED);
    const seqA = Array.from({ length: 1000 }, () => a());
    const seqB = Array.from({ length: 1000 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('matches the frozen golden sequence (changing it changes every plate)', () => {
    expect(cyrb128(SEED)).toEqual([
      1401665139, 4058509660, 4037487295, 313770354,
    ]);
    const r = createRng(SEED);
    expect(Array.from({ length: 5 }, () => r())).toEqual([
      0.34435136639513075, 0.4773447993211448, 0.7260686012450606,
      0.4817065435927361, 0.4990172607358545,
    ]);
  });

  it('gives different sequences for different seeds', () => {
    const a = createRng('plate:v1:2026-11-23:0');
    const b = createRng('plate:v1:2026-11-23:1');
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());
    expect(seqA).not.toEqual(seqB);
  });

  it('stays in [0, 1) and is roughly uniform', () => {
    const r = createRng(SEED);
    const bins = new Array<number>(10).fill(0);
    const n = 100_000;
    for (let i = 0; i < n; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const bin = Math.floor(v * 10);
      bins[bin] = (bins[bin] ?? 0) + 1;
    }
    for (const count of bins) {
      expect(Math.abs(count - n / 10)).toBeLessThan(n / 100);
    }
  });
});

describe('helpers', () => {
  it('randInt covers [min, max) and nothing else', () => {
    const r = createRng(SEED);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(randInt(r, 3, 7));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it('randRange stays in [min, max)', () => {
    const r = createRng(SEED);
    for (let i = 0; i < 1000; i++) {
      const v = randRange(r, -2, 5);
      expect(v).toBeGreaterThanOrEqual(-2);
      expect(v).toBeLessThan(5);
    }
  });

  it('pick throws on an empty array', () => {
    expect(() => pick(createRng(SEED), [])).toThrow();
  });

  it('shuffle is a deterministic permutation and does not mutate', () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const a = shuffle(createRng(SEED), input);
    const b = shuffle(createRng(SEED), input);
    expect(a).toEqual(b);
    expect([...a].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('src/shared', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });

  it('never calls Math.random (lint enforces this too)', () => {
    const offenders = walk(import.meta.dirname)
      .filter((p) => /\.tsx?$/.test(p) && !p.endsWith('rng.test.ts'))
      .filter((p) => {
        const code = readFileSync(p, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\/\/.*$/gm, '');
        return /Math\s*\.\s*random/.test(code);
      });
    expect(offenders).toEqual([]);
  });
});
