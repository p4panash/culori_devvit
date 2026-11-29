/**
 * Flair text and colour (PLAN §2.6, §9.63), shared so the server and the
 * test harness agree.
 */
import { hexToRgb } from './color/hex';
import { srgbToLinear } from './color/oklab';

/** Background before any award has a colour of its own. */
export const FLAIR_DEFAULT_BG = '#6f5bd0';

/** Streak tiers, highest first (PLAN §2.6). */
export const FLAIR_TIERS: readonly number[] = [100, 30, 10];

export const tierOf = (bestStreak: number): number =>
  FLAIR_TIERS.find((t) => bestStreak >= t) ?? 0;

/**
 * `30 days · 3 Sunday plates`, `10 days`, `1 Sunday plate`. Null when
 * nothing is earned. Players never see "boss" (§9.71); the code keeps it.
 */
export const flairText = (tier: number, bosses: number): string | null => {
  const parts: string[] = [];
  if (tier > 0) parts.push(`${tier} days`);
  if (bosses > 0) parts.push(bosses === 1 ? '1 Sunday plate' : `${bosses} Sunday plates`);
  return parts.length === 0 ? null : parts.join(' · ');
};

/** WCAG relative luminance of a `#RRGGBB`. */
const luminance = (hex: string): number => {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
};

/** Dark or light text, whichever has more contrast on the background (WCAG). */
export const flairFg = (bg: string): 'dark' | 'light' => {
  const y = luminance(bg);
  // Against black (0) and white (1): (y + 0.05) / 0.05 versus 1.05 / (y + 0.05).
  return (y + 0.05) / 0.05 >= 1.05 / (y + 0.05) ? 'dark' : 'light';
};
