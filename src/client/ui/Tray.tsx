/**
 * The tray of chips (PLAN §5.2: at least 56 px inline, 72 px expanded; one
 * row, or 2×2 when there is room). `order` maps tray position to choice
 * index: stored order for match rounds, ring order for harmony (§9.16).
 */
import type { RefObject } from 'react';
import type { Swatch } from '../../shared/types';

export type TrayProps = {
  choices: readonly Swatch[];
  order: readonly number[];
  live: boolean;
  picked: number | null;
  /** The right chip, outlined while it glides in after a harmony miss. */
  answer: number | null;
  /** The feedback beat on the picked chip (ANIMATIONS.md items 1–2). */
  verdict: 'right' | 'wrong' | null;
  dim: boolean;
  chipRefs: RefObject<(HTMLButtonElement | null)[]>;
  onPick: (choice: number, el: HTMLButtonElement) => void;
};

export const Tray = (p: TrayProps) => (
  <section className={`tray${p.dim ? ' has-tip' : ''}`}>
    <div className="chips" data-n={p.choices.length}>
      {p.order.map((choice, pos) => {
        const c = p.choices[choice];
        if (c === undefined) return null;
        const cls = [
          'chip',
          p.picked === choice ? 'is-picked' : '',
          p.picked === choice && p.verdict !== null ? `is-${p.verdict}` : '',
          p.answer === choice ? 'is-answer' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <button
            key={choice}
            ref={(el) => {
              p.chipRefs.current[choice] = el;
            }}
            className={cls}
            type="button"
            disabled={!p.live}
            aria-label={`Colour ${pos + 1} of ${p.choices.length}`}
            style={{ '--c': c.hex }}
            onClick={(e) => p.onPick(choice, e.currentTarget)}
          >
            <span className="chip-face" />
          </button>
        );
      })}
    </div>
  </section>
);
