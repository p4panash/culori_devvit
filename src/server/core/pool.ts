/**
 * The crowned-colour pool (PLAN §9.13, §9.57). Crowned colours join the
 * match goals, but a crown can be taken by a better name or removed (M8b),
 * so plates can't count the `crowned` hash. Instead every colour ever
 * crowned is appended here once, in order, and never removed; a plate
 * stores how long the pool was (`poolVersion`), which with its date and
 * palette regenerates it byte for byte.
 *
 * Names are not part of the pool. A goal from it stores its pool index, and
 * `withPoolNames` fills in the colour's current crowned name when the plate
 * is served, so a name a moderator removes is gone from old plates too.
 */
import { redis } from '@devvit/web/server';
import { colourId } from '../../shared/court';
import type { Plate, Round } from '../../shared/types';
import { keys } from './keys';

/** `by` is '' for a crown stored without its author. */
type CrownLite = { hex: string; name: string; date: string; by: string };

const parseCrown = (json: string | undefined): CrownLite | null => {
  if (json === undefined) return null;
  const v: unknown = JSON.parse(json);
  if (typeof v !== 'object' || v === null) return null;
  const hex: unknown = Reflect.get(v, 'hex');
  const name: unknown = Reflect.get(v, 'name');
  const date: unknown = Reflect.get(v, 'date');
  const by: unknown = Reflect.get(v, 'by');
  return typeof hex === 'string' && typeof name === 'string'
    ? { hex, name, date: typeof date === 'string' ? date : '', by: typeof by === 'string' ? by : '' }
    : null;
};

const asHex = (hex: string): string => `#${colourId(hex)}`;

/** Appends `hex` if it has never been in the pool. True if it was added. */
export const appendToPool = async (hex: string): Promise<boolean> => {
  const id = colourId(hex);
  if ((await redis.hSetNX(keys.poolByHex, id, 'pending')) !== 1) return false;
  const index = (await redis.incrBy(keys.poolLen, 1)) - 1;
  await redis.hSet(keys.poolOrder, { [String(index)]: asHex(hex) });
  await redis.hSet(keys.poolByHex, { [id]: String(index) });
  return true;
};

/**
 * The pool, in order, up to the first gap (an append still in flight).
 * With `version`, only that many entries.
 */
export const readPool = async (version?: number): Promise<string[]> => {
  if (version === 0) return [];
  const all = await redis.hGetAll(keys.poolOrder);
  const out: string[] = [];
  for (let i = 0; version === undefined || i < version; i++) {
    const hex = all[String(i)];
    if (hex === undefined) break;
    out.push(hex);
  }
  return out;
};

/**
 * Appends every colour crowned now that isn't in the pool yet, oldest crown
 * first (then by hex), and returns the pool's length: the `poolVersion` a
 * week locked now uses.
 */
export const syncPool = async (): Promise<number> => {
  const crowns = Object.values(await redis.hGetAll(keys.crowned))
    .map(parseCrown)
    .filter((c) => c !== null)
    .sort((a, b) => a.date.localeCompare(b.date) || colourId(a.hex).localeCompare(colourId(b.hex)));
  const known = await redis.hGetAll(keys.poolByHex);
  for (const c of crowns) {
    if (known[colourId(c.hex)] === undefined) await appendToPool(c.hex);
  }
  return (await readPool()).length;
};

/**
 * The plate as served: every goal from the pool gets its colour's current
 * crowned name and its author, or none if the crown has since been removed.
 */
export const withPoolNames = async (plate: Plate): Promise<Plate> => {
  const indices = plate.rounds.flatMap((r) => (r.kind === 'match' && r.goalPool !== undefined ? [r.goalPool] : []));
  if (indices.length === 0) return plate;
  const pool = await readPool(plate.poolVersion ?? 0);
  const names = new Map<number, { name: string; by: string } | null>();
  await Promise.all(
    indices.map(async (i) => {
      const hex = pool[i];
      const crown = hex === undefined ? null : parseCrown(await redis.hGet(keys.crowned, colourId(hex)));
      names.set(i, crown === null ? null : { name: crown.name, by: crown.by });
    })
  );
  const rounds = plate.rounds.map((r): Round => {
    if (r.kind !== 'match' || r.goalPool === undefined) return r;
    const crown = names.get(r.goalPool) ?? null;
    const { goalBy: _old, ...rest } = r;
    if (crown === null) return { ...rest, goalName: null };
    return crown.by === '' ? { ...rest, goalName: crown.name } : { ...rest, goalName: crown.name, goalBy: crown.by };
  });
  return { ...plate, rounds };
};
