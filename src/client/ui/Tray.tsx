/**
 * The tray of chips (PLAN §5.2: at least 56 px inline, 72 px expanded; one
 * row, or 2×2 when there is room). `order` maps tray position to choice
 * index: stored order for match rounds, ring order for harmony (§9.16).
 * On a keyboard, 1–4 (or 1–n) picks the chip in that tray position (M11);
 * Tab and Enter work as on any button.
 */
import { useEffect, type RefObject } from 'react';
import type { Swatch } from '../../shared/types';

export type TrayProps = {
  choices: readonly Swatch[];
  order: readonly number[];
  live: boolean;
  picked: number | null;
  /** The right chip, called out after a miss (§9.71): outlined, pulsed, underlined. */
  answer: number | null;
  /** The feedback beat on the picked chip (ANIMATIONS.md items 1–2). */
  verdict: 'right' | 'wrong' | null;
  chipRefs: RefObject<(HTMLButtonElement | null)[]>;
  onPick: (choice: number, el: HTMLButtonElement) => void;
};

/** Keys go to the page, not to a text box or a shortcut. */
const typing = (e: KeyboardEvent): boolean => {
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  const t = e.target;
  return (
    t instanceof HTMLElement &&
    (t.isContentEditable || t.closest('input, textarea, select') !== null)
  );
};

/** Digit keys pick by tray position while the round takes picks (M11). */
const useDigitKeys = ({ live, order, chipRefs, onPick }: TrayProps): void => {
  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || typing(e)) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > order.length) return;
      const choice = order[n - 1];
      const el = choice === undefined ? null : (chipRefs.current[choice] ?? null);
      if (choice === undefined || el === null || el.disabled) return;
      e.preventDefault();
      onPick(choice, el);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [live, order, chipRefs, onPick]);
};

export const Tray = (p: TrayProps) => {
  useDigitKeys(p);
  return (
    <section className="tray">
      <div className={p.answer === null ? 'chips' : 'chips has-answer'} data-n={p.choices.length}>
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
              aria-keyshortcuts={String(pos + 1)}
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
};
