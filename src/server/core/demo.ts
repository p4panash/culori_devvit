/**
 * Demo data for recordings (PLAN §9.81), r/Culori_dev only: a cast of
 * made-up players on this week's plate boards, the week's and the all-time
 * board, the Namers board, and crowned names on the last ten plates, so the
 * Leaderboard, Named colours and the start screen's "Yesterday" line look
 * lived in. Some players wear flair, some turned it down, some never earned
 * any.
 *
 * Everything written is listed in `demo:seed`, so "Clear demo data" takes it
 * all back off; loading again clears first. Real players' runs, crowns and
 * calibration answers (`stats:{n}`) are never touched. Crowned demo colours
 * join the pool at the next lock like any crown, so later plates can ask for
 * them by name; the pool is append-only, so they stay in it (unnamed) after
 * a clear.
 */
import { redis } from '@devvit/web/server';
import { hexToOklab } from '../../shared/color/oklab';
import { colourId, plateColours } from '../../shared/court';
import { addDays, dateInfo, mondayOf } from '../../shared/engine/calendar';
import type { Plate } from '../../shared/types';
import { keys } from './keys';
import { FASTEST_MIN_LIT, boardScore } from './leaderboard';
import { getPlateForDate } from './plates';

const SEED_KEY = 'demo:seed';
const USER_PREFIX = 't2_demo';
const COMMENT_PREFIX = 't1_demo';

type Player = {
  name: string;
  /** 0–1: how many of the sixteen they usually get. */
  skill: number;
  /** Share of days they play. */
  turnout: number;
  streak: number;
  best: number;
  bosses: number;
  flair: 'on' | 'off' | null;
  avatar: number | null;
  disc: string;
};

/** The cast. Avatars are Reddit's own default ones (0–7), or the disc. */
const CAST: readonly Player[] = [
  { name: 'gouache_gal', skill: 0.95, turnout: 1, streak: 41, best: 41, bosses: 5, flair: 'on', avatar: 3, disc: '#C58A6B' },
  { name: 'teal_deer', skill: 0.92, turnout: 1, streak: 103, best: 103, bosses: 12, flair: 'on', avatar: null, disc: '#4F9C8A' },
  { name: 'MunsellMaybe', skill: 0.9, turnout: 0.95, streak: 18, best: 34, bosses: 3, flair: 'on', avatar: 1, disc: '#6B7FC5' },
  { name: 'cadmium_kid', skill: 0.88, turnout: 0.9, streak: 9, best: 12, bosses: 1, flair: 'off', avatar: 5, disc: '#D9A441' },
  { name: 'pantone_pirate', skill: 0.87, turnout: 0.85, streak: 27, best: 27, bosses: 2, flair: 'on', avatar: null, disc: '#B85C8E' },
  { name: 'oklab_owl', skill: 0.86, turnout: 1, streak: 14, best: 14, bosses: 0, flair: 'on', avatar: 0, disc: '#7A8B5E' },
  { name: 'saturday_sienna', skill: 0.84, turnout: 0.8, streak: 4, best: 31, bosses: 2, flair: null, avatar: 6, disc: '#A0522D' },
  { name: 'hue_and_cry', skill: 0.82, turnout: 0.9, streak: 22, best: 22, bosses: 1, flair: 'on', avatar: 2, disc: '#5E9BD1' },
  { name: 'dusty_mauve', skill: 0.8, turnout: 0.75, streak: 0, best: 8, bosses: 0, flair: null, avatar: null, disc: '#9C7C93' },
  { name: 'chartreuse_please', skill: 0.79, turnout: 0.85, streak: 11, best: 11, bosses: 0, flair: 'off', avatar: 4, disc: '#9DBA3C' },
  { name: 'ultramarine_ok', skill: 0.77, turnout: 0.7, streak: 6, best: 6, bosses: 1, flair: 'on', avatar: 7, disc: '#3F5BB5' },
  { name: 'beige_alert', skill: 0.75, turnout: 0.9, streak: 3, best: 15, bosses: 0, flair: 'on', avatar: null, disc: '#C8B28E' },
  { name: 'lemon_curd_lover', skill: 0.73, turnout: 0.65, streak: 2, best: 5, bosses: 0, flair: null, avatar: 1, disc: '#E3C94F' },
  { name: 'colourblind_carl', skill: 0.7, turnout: 0.8, streak: 7, best: 9, bosses: 0, flair: null, avatar: 3, disc: '#7F8C99' },
  { name: 'moss_and_mortar', skill: 0.69, turnout: 0.6, streak: 1, best: 4, bosses: 0, flair: null, avatar: null, disc: '#6E7F4A' },
  { name: 'tangerine_dream_', skill: 0.67, turnout: 0.75, streak: 5, best: 10, bosses: 0, flair: 'on', avatar: 5, disc: '#E8873A' },
  { name: 'periwinkle_pete', skill: 0.65, turnout: 0.55, streak: 0, best: 3, bosses: 0, flair: null, avatar: 0, disc: '#8C9BE0' },
  { name: 'swatch_watcher', skill: 0.63, turnout: 0.7, streak: 2, best: 2, bosses: 0, flair: null, avatar: null, disc: '#B37A9E' },
  { name: 'greige_expectations', skill: 0.6, turnout: 0.5, streak: 1, best: 6, bosses: 0, flair: null, avatar: 6, disc: '#A59C8E' },
  { name: 'first_time_painter', skill: 0.55, turnout: 0.4, streak: 1, best: 1, bosses: 0, flair: null, avatar: 2, disc: '#5FA3A0' },
  { name: 'vermilion_vibes', skill: 0.52, turnout: 0.6, streak: 0, best: 2, bosses: 0, flair: null, avatar: null, disc: '#D2482E' },
  { name: 'sleepy_sepia', skill: 0.48, turnout: 0.45, streak: 1, best: 3, bosses: 0, flair: null, avatar: 4, disc: '#8B6B4E' },
];

/** Names that fit a colour family, chosen by the crowned colour's hue. */
const NAMES: Record<string, readonly string[]> = {
  red: ['Stop Sign at Dusk', 'Grandma’s Lipstick', 'Brick After Rain', 'Cranberry Regret', 'Fire Truck Nostalgia'],
  orange: ['Late Tram Orange', 'Rust on a Tuesday', 'Apricot Jam Spill', 'Traffic Cone Sunset', 'Pumpkin Spice Denial'],
  yellow: ['Lemon Curd', 'Butter on Toast', 'Old Paperback', 'Sunlit Mustard', 'Legal Pad'],
  green: ['Pond After Rain', 'Moss on the North Side', 'Pea Soup Fog', 'Granny Smith', 'Fern Gully'],
  teal: ['Swimming Pool Tiles', 'Patina Penny', 'Mermaid Tail', 'Hospital Scrubs', 'Glacier Melt'],
  blue: ['Denim Day', 'Sky Before Snow', 'Ballpoint Pen', 'Deep End', 'Blue Hour Commute'],
  purple: ['Overripe Plum', 'Moth Wing', 'Lavender Soap', 'Bruised Grape', 'Thunderstorm Violet'],
  pink: ['Bubblegum Underfoot', 'Flamingo Knees', 'Strawberry Milk', 'Salmon Sushi', 'Blush Mode'],
  neutral: ['Wet Concrete', 'Elephant in the Room', 'Morning Porridge', 'Pigeon Feather', 'Dryer Lint'],
};

const familyOf = (hex: string): string => {
  const { l, a, b } = hexToOklab(hex);
  if (Math.hypot(a, b) < 0.04 || l < 0.2) return 'neutral';
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (h < 20 || h >= 350) return 'pink';
  if (h < 45) return 'red';
  if (h < 75) return 'orange';
  if (h < 115) return 'yellow';
  if (h < 165) return 'green';
  if (h < 215) return 'teal';
  if (h < 275) return 'blue';
  if (h < 320) return 'purple';
  return 'pink';
};

/** A small seeded random, so the same day loads the same cast. */
const rng = (seed: number): (() => number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const userIdOf = (i: number): string => `${USER_PREFIX}${String(i + 1).padStart(2, '0')}`;
const avatarUrl = (k: number): string => `https://www.redditstatic.com/avatars/defaults/v2/avatar_default_${k}.png`;

/** A run's lit, score and time, from a player's skill. 4,275 is perfect. */
const runFor = (p: Player, rand: () => number): { lit: number; score: number; ms: number; finale: boolean } => {
  const lit = Math.max(5, Math.min(16, Math.round(16 * p.skill + (rand() - 0.5) * 4)));
  const pace = 0.82 + rand() * 0.18;
  const score = lit === 16 && pace > 0.97 ? 4275 : Math.round(((lit / 16) ** 1.7 * 4275 * pace) / 5) * 5;
  const ms = Math.round(48_000 + (1 - p.skill) * 70_000 + rand() * 30_000);
  return { lit, score, ms, finale: lit >= 14 || rand() < p.skill * 0.6 };
};

type SeedRecord = {
  players: string[];
  /** Per plate number: each demo run's lit and whether it got the finale. */
  runs: Record<string, { u: string; lit: number; finale: boolean }[]>;
  mondays: string[];
  crowns: string[];
};

const parseSeed = (raw: string | undefined | null): SeedRecord | null => {
  if (raw === undefined || raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const players: unknown = Reflect.get(v, 'players');
    const runs: unknown = Reflect.get(v, 'runs');
    const mondays: unknown = Reflect.get(v, 'mondays');
    const crowns: unknown = Reflect.get(v, 'crowns');
    if (!Array.isArray(players) || !Array.isArray(mondays) || !Array.isArray(crowns)) return null;
    if (typeof runs !== 'object' || runs === null) return null;
    const out: SeedRecord['runs'] = {};
    for (const [n, list] of Object.entries(runs)) {
      if (!Array.isArray(list)) continue;
      out[n] = list.flatMap((r: unknown) =>
        typeof r === 'object' && r !== null
          ? [{ u: String(Reflect.get(r, 'u')), lit: Number(Reflect.get(r, 'lit')), finale: Reflect.get(r, 'finale') === true }]
          : []
      );
    }
    return { players: players.map(String), runs: out, mondays: mondays.map(String), crowns: crowns.map(String) };
  } catch {
    return null;
  }
};

export type DemoSummary = { players: number; plates: number; crowns: number };

/** Takes every demo player, run and crown back off. False if none was loaded. */
export const clearDemo = async (): Promise<boolean> => {
  const seed = parseSeed(await redis.get(SEED_KEY));
  if (seed === null) return false;
  const ids = seed.players;
  for (const [n, runs] of Object.entries(seed.runs)) {
    const num = Number(n);
    if (ids.length > 0) {
      await redis.zRem(keys.board(num), ids);
      await redis.zRem(keys.fastest(num), ids);
    }
    // Down by one each, and a count back at zero is dropped, as if never seen.
    const down = async (key: string, field: string): Promise<void> => {
      if ((await redis.hIncrBy(key, field, -1)) <= 0) await redis.hDel(key, [field]);
    };
    for (const r of runs) {
      await down(keys.dist(num), String(r.lit));
      await down(keys.finale(num), 'n');
      if (r.finale) await down(keys.finale(num), 'c');
    }
  }
  for (const monday of seed.mondays) {
    if (ids.length === 0) break;
    await redis.zRem(keys.weekBoard(monday), ids);
    await redis.hDel(keys.weekPlays(monday), ids);
  }
  if (ids.length > 0) {
    await redis.zRem(keys.allBoard, ids);
    await redis.hDel(keys.allPlays, ids);
    await redis.zRem(keys.namers, ids);
  }
  for (const id of seed.crowns) {
    const raw = await redis.hGet(keys.crowned, id);
    // Only if it is still the demo's: a real crown since then stays.
    if (raw !== undefined && raw.includes(`"commentId":"${COMMENT_PREFIX}`)) {
      await redis.hDel(keys.crowned, [id]);
      await redis.zRem(keys.atlas, [id]);
    }
  }
  for (const id of ids) await redis.del(keys.user(id));
  await redis.del(SEED_KEY);
  return true;
};

/**
 * Loads the cast for the live plate's day `liveDate`: runs on every plate
 * of its week up to that day, the week and all-time sums, crowns on up to
 * ten plates before it (colours without a real crown only), and the Namers
 * board. Clears an earlier load first.
 */
export const loadDemo = async (liveDate: string): Promise<DemoSummary> => {
  await clearDemo();
  const rand = rng(dateInfo(liveDate).number * 7919);
  const ids = CAST.map((_, i) => userIdOf(i));
  const monday = mondayOf(liveDate);
  const seed: SeedRecord = { players: ids, runs: {}, mondays: [monday], crowns: [] };
  const weekSum = new Map<string, { score: number; plays: number }>();

  // This week's plates, Monday to today.
  const days: Plate[] = [];
  for (let d = monday; d <= liveDate; d = addDays(d, 1)) {
    const plate = await getPlateForDate(d);
    if (plate !== null) days.push(plate);
  }
  for (const plate of days) {
    const today = plate.date === liveDate;
    const runs: SeedRecord['runs'][string] = [];
    for (const [i, p] of CAST.entries()) {
      // Everyone with a streak played today; other days by turnout.
      if (!(today ? p.streak > 0 || rand() < p.turnout : rand() < p.turnout)) continue;
      const id = ids[i] ?? '';
      const r = runFor(p, rand);
      await redis.zAdd(keys.board(plate.number), { member: id, score: boardScore(r.score, r.ms) });
      if (r.lit >= FASTEST_MIN_LIT) await redis.zAdd(keys.fastest(plate.number), { member: id, score: r.ms });
      await redis.hIncrBy(keys.dist(plate.number), String(r.lit), 1);
      await redis.hIncrBy(keys.finale(plate.number), 'n', 1);
      if (r.finale) await redis.hIncrBy(keys.finale(plate.number), 'c', 1);
      runs.push({ u: id, lit: r.lit, finale: r.finale });
      const w = weekSum.get(id) ?? { score: 0, plays: 0 };
      weekSum.set(id, { score: w.score + r.score, plays: w.plays + 1 });
    }
    seed.runs[String(plate.number)] = runs;
  }

  // The week's and all time: this week plus a past of their own.
  for (const [i, p] of CAST.entries()) {
    const id = ids[i] ?? '';
    const w = weekSum.get(id);
    if (w !== undefined) {
      await redis.zAdd(keys.weekBoard(monday), { member: id, score: w.score });
      await redis.hSet(keys.weekPlays(monday), { [id]: String(w.plays) });
    }
    // A past longer than the game's own, like the streaks: the boards as a
    // season in would look, not as plate № 7 does.
    const past = Math.round(Math.max(p.best, p.streak) * 1.3 + rand() * 6);
    const avg = runFor(p, rand).score;
    const total = (w?.score ?? 0) + Math.round((past * avg * (0.92 + rand() * 0.08)) / 5) * 5;
    const plays = (w?.plays ?? 0) + past;
    if (plays > 0) {
      await redis.zAdd(keys.allBoard, { member: id, score: total });
      await redis.hSet(keys.allPlays, { [id]: String(plays) });
    }
  }

  // Crowns on the ten plates before today: the featured colour, and a second.
  const crownsBy = new Map<string, number>();
  let k = 0;
  for (let back = 1; back <= 10; back++) {
    const plate = await getPlateForDate(addDays(liveDate, -back));
    if (plate === null) continue;
    const colours = [plate.featured.toUpperCase(), ...plateColours(plate).filter((h) => h !== plate.featured.toUpperCase())];
    const pick = colours.slice(0, back <= 3 ? 3 : 2);
    for (const hex of pick) {
      const id = colourId(hex);
      if ((await redis.hGet(keys.crowned, id)) !== undefined) continue;
      const namer = Math.floor(rand() * rand() * CAST.length);
      const p = CAST[namer];
      if (p === undefined) continue;
      const bank = NAMES[familyOf(hex)] ?? NAMES.neutral ?? [];
      const name = bank[k % bank.length] ?? 'Mystery Swatch';
      k++;
      const record = {
        plate: plate.number,
        name,
        by: p.name,
        hex: `#${id}`,
        commentId: `${COMMENT_PREFIX}${String(k).padStart(3, '0')}`,
        byMod: false,
        date: plate.date,
        userId: ids[namer] ?? '',
      };
      await redis.hSet(keys.crowned, { [id]: JSON.stringify(record) });
      await redis.zAdd(keys.atlas, { member: id, score: plate.number });
      seed.crowns.push(id);
      crownsBy.set(record.userId, (crownsBy.get(record.userId) ?? 0) + 1);
    }
  }
  // Namers: crowns × 10⁶ + duel wins, as `bumpNamer` scores them.
  for (const [i, p] of CAST.entries()) {
    const id = ids[i] ?? '';
    const wins = Math.round(p.skill * 6 + rand() * 6) - 3;
    const score = (crownsBy.get(id) ?? 0) * 1_000_000 + Math.max(0, wins);
    if (score > 0) await redis.zAdd(keys.namers, { member: id, score });
  }

  // The players themselves, flair and all.
  const flairBg = days.at(-1)?.featured ?? '#6F5BD0';
  for (const [i, p] of CAST.entries()) {
    const id = ids[i] ?? '';
    const played = (seed.runs[String(days.at(-1)?.number ?? -1)] ?? []).some((r) => r.u === id);
    const hash: Record<string, string> = {
      name: p.name,
      disc: p.disc,
      avatar: p.avatar === null ? '' : avatarUrl(p.avatar),
      plays: String(Math.max(1, p.best + 3)),
      streak: String(p.streak),
      bestStreak: String(p.best),
      streakDate: played ? liveDate : addDays(liveDate, -1),
      bosses: String(p.bosses),
      flairTier: String(p.best >= 100 ? 100 : p.best >= 30 ? 30 : p.best >= 10 ? 10 : 0),
      flairBosses: String(p.bosses),
      flairBg: CAST.indexOf(p) % 3 === 0 ? flairBg : p.disc,
      demo: '1',
    };
    if (p.flair !== null) hash.flair = p.flair;
    await redis.hSet(keys.user(id), hash);
  }

  await redis.set(SEED_KEY, JSON.stringify(seed));
  return { players: CAST.length, plates: days.length, crowns: seed.crowns.length };
};
