/**
 * The header (PLAN §5.2): plate, pips, score × multiplier, clock, sound,
 * expand (inline only; full screen has Reddit's own collapse and close) and
 * menu. What shows is measured, not guessed from the width (§9.83, §9.85):
 * everything on one row when it fits (desktop, wide full screen). Inline,
 * the plate and sound give way first (the post title says the plate, the
 * menu has Sound); in full screen only the sound does (no post title in
 * view, §9.86). Then the pips drop to a strip under it (PLAN §9.16).
 */
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { clockText, fmt } from './copy';

export type PipState = 'todo' | 'now' | 'lit' | 'miss';
export type Pip = { state: PipState; hex: string };

type IconName = 'expand' | 'menu' | 'close' | 'sound-on' | 'sound-off';

/** The speaker, then its waves (on) or a cross (off). */
const SPEAKER = 'M3 8h3l4-3.5v11L6 12H3z';

const ICON_PATHS: Record<IconName, string[]> = {
  expand: ['M12 3h5v5', 'M17 3l-5.5 5.5', 'M8 17H3v-5', 'M3 17l5.5-5.5'],
  close: ['M5 5l10 10', 'M15 5L5 15'],
  menu: ['M3 6h14', 'M3 10h14', 'M3 14h14'],
  'sound-on': [SPEAKER, 'M13 7.5a3.5 3.5 0 0 1 0 5', 'M15.2 5a7 7 0 0 1 0 10'],
  'sound-off': [SPEAKER, 'M13 7.5l4 5', 'M17 7.5l-4 5'],
};

const Icon = ({ name }: { name: IconName }) => {
  const paths = ICON_PATHS[name];
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      {paths.map((d) => (
        <path
          key={d}
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="square"
        />
      ))}
    </svg>
  );
};

export const CloseIcon = () => <Icon name="close" />;

export type Controls = {
  mode: 'inline' | 'expanded';
  onExpand: (e: MouseEvent) => void;
  onMenu: (e: MouseEvent) => void;
  sound: boolean;
  onSound: () => void;
};

/** Full screen has Reddit's own collapse and close, so no button of ours. */
export const HeaderControls = ({ mode, onExpand, onMenu, sound, onSound }: Controls) => (
  <>
    <button className="hd-btn hd-sound" type="button" aria-label="Sound" aria-pressed={sound} onClick={onSound}>
      <Icon name={sound ? 'sound-on' : 'sound-off'} />
    </button>
    {mode === 'inline' ? (
      <button className="hd-btn" type="button" aria-label="Full screen" onClick={onExpand}>
        <Icon name="expand" />
      </button>
    ) : null}
    <button
      className="hd-btn"
      type="button"
      aria-label="Menu"
      aria-haspopup="menu"
      data-menu-button
      onClick={onMenu}
    >
      <Icon name="menu" />
    </button>
  </>
);

/** Ticks while `running`, four times a second. */
const useTick = (running: boolean): number => {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(id);
  }, [running]);
  return now;
};

export type RunHeaderProps = Controls & {
  plate: string;
  pips: Pip[];
  /** Index of the pip that just changed, which pops once. */
  fresh: number | null;
  score: number;
  multiplierTenths: number | null;
  /** Header clock at time `now`; ticks only while `running`. */
  clock: (now: number) => number;
  running: boolean;
  round: number;
};

/** Width of everything in the header on one row, the pips at full size. */
const oneRowWidth = (hd: HTMLElement): number => {
  const cs = getComputedStyle(hd);
  const gap = parseFloat(cs.columnGap) || 0;
  let need = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const kids = Array.from(hd.children);
  for (const k of kids) {
    if (!(k instanceof HTMLElement)) continue;
    if (k.classList.contains('pips')) {
      const pips = Array.from(k.children);
      const pg = parseFloat(getComputedStyle(k).columnGap) || 0;
      need += pips.reduce((w, d) => w + (d instanceof HTMLElement ? d.offsetWidth : 0), 0);
      need += pg * Math.max(0, pips.length - 1);
    } else {
      need += Math.max(k.scrollWidth, k.offsetWidth);
    }
  }
  return need + gap * Math.max(0, kids.length - 1);
};

const widthOf = (hd: HTMLElement, sel: string): number => {
  const el = hd.querySelector(sel);
  return el instanceof HTMLElement ? el.offsetWidth : 0;
};

/**
 * Picks the header's layout and keeps it right as the frame or the fonts
 * change size: `data-mute` hides the sound button, `data-lean` (inline
 * only) the plate as well, `data-strip` puts the pips on their own row. Measured with everything
 * shown; the score and clock keep room for their widest (§9.84), so the
 * choice holds for the whole run.
 */
const useFit = (count: number, mode: Controls['mode']) => {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const hd = ref.current;
    if (hd === null) return;
    const fit = () => {
      delete hd.dataset.mute;
      delete hd.dataset.lean;
      delete hd.dataset.strip;
      const room = hd.clientWidth - 2;
      const gap = parseFloat(getComputedStyle(hd).columnGap) || 0;
      let need = oneRowWidth(hd);
      if (need <= room) return;
      // Sound first (it is in the menu), then inline the plate (the post
      // title says it), then the pips take a strip.
      need -= widthOf(hd, '.hd-sound') + gap;
      hd.dataset.mute = '';
      if (need <= room) return;
      if (mode === 'inline') {
        need -= widthOf(hd, '.hd-plate') + gap;
        hd.dataset.lean = '';
        if (need <= room) return;
      }
      hd.dataset.strip = '';
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(hd);
    for (const k of Array.from(hd.children)) if (!k.classList.contains('pips')) ro.observe(k);
    return () => ro.disconnect();
  }, [count, mode]);
  return ref;
};

export const RunHeader = (p: RunHeaderProps) => {
  const now = useTick(p.running);
  const hd = useFit(p.pips.length, p.mode);
  return (
    <header ref={hd} className="hd">
      <span className="hd-plate">{p.plate}</span>
      <span className="pips" role="img" aria-label={`Round ${p.round + 1} of ${p.pips.length}`}>
        {p.pips.map((pip, i) => (
          <span
            key={i}
            className={`pip${p.fresh === i ? ' is-new' : ''}`}
            data-state={pip.state}
            style={{ '--c': pip.hex }}
          />
        ))}
      </span>
      <span className="score" data-score aria-label={`Score ${fmt(p.score)}`}>
        <span key={p.score} className={`score-n${p.score > 0 ? ' is-new' : ''}`}>
          {fmt(p.score)}
        </span>
        {p.multiplierTenths === null ? null : (
          <span className="score-x">×{(p.multiplierTenths / 10).toFixed(1)}</span>
        )}
      </span>
      <span className="clock" aria-label="Time">
        {clockText(p.clock(now))}
      </span>
      <HeaderControls
        mode={p.mode}
        onExpand={p.onExpand}
        onMenu={p.onMenu}
        sound={p.sound}
        onSound={p.onSound}
      />
    </header>
  );
};
