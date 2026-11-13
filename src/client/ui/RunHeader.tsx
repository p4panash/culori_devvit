/**
 * The header (PLAN §5.2): plate, 12 pips, score × multiplier, clock, and
 * the two controls, expand or collapse, and menu. Below ~360 px the pips
 * drop to a strip under it (CSS, PLAN §9.16).
 */
import { useEffect, useState, type MouseEvent } from 'react';
import { clockText, fmt } from './copy';

export type PipState = 'todo' | 'now' | 'lit' | 'miss';
export type Pip = { state: PipState; hex: string };

const Icon = ({ name }: { name: 'expand' | 'collapse' | 'menu' | 'close' }) => {
  const paths =
    name === 'expand'
      ? ['M12 3h5v5', 'M17 3l-5.5 5.5', 'M8 17H3v-5', 'M3 17l5.5-5.5']
      : name === 'collapse'
        ? ['M16 9h-5V4', 'M11 9l5.5-5.5', 'M4 11h5v5', 'M9 11l-5.5 5.5']
        : name === 'close'
          ? ['M5 5l10 10', 'M15 5L5 15']
          : ['M3 6h14', 'M3 10h14', 'M3 14h14'];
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
  onCollapse: (e: MouseEvent) => void;
  onMenu: (e: MouseEvent) => void;
};

export const HeaderControls = ({ mode, onExpand, onCollapse, onMenu }: Controls) => (
  <>
    {mode === 'inline' ? (
      <button className="hd-btn" type="button" aria-label="Full screen" onClick={onExpand}>
        <Icon name="expand" />
      </button>
    ) : (
      <button className="hd-btn" type="button" aria-label="Leave full screen" onClick={onCollapse}>
        <Icon name="collapse" />
      </button>
    )}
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

export const RunHeader = (p: RunHeaderProps) => {
  const now = useTick(p.running);
  return (
    <header className="hd">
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
        onCollapse={p.onCollapse}
        onMenu={p.onMenu}
      />
    </header>
  );
};
