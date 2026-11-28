/**
 * The header menu (PLAN §9.13): Leaderboard, This week (M8, §9.54),
 * Swatch Book (the Swatch Book until §9.60; M8b), Sound and Join r/….
 * Join is its own item, never merged with another action, and goes once
 * used (§2.7). Next week's colours shows from Thursday to Sunday (§9.62).
 * Flair On/Off shows once a flair is earned (M10).
 * Practice, Field guide and Hue marks arrive with their milestones, not as
 * dead items.
 */
import { useEffect, useRef } from 'react';

export type MenuItem = 'leaderboard' | 'week' | 'atlas' | 'vote' | 'flair' | 'sound' | 'join';

export const Menu = ({
  sound,
  join,
  vote,
  flair,
  onPick,
  onClose,
}: {
  sound: boolean;
  /** "Join r/name", or null once joined or when logged out. */
  join: string | null;
  /** Show "Next week's colours" (Thursday to Sunday). */
  vote: boolean;
  /** Flair worn (true) or not (false); null hides the item (nothing earned). */
  flair: boolean | null;
  onPick: (item: MenuItem) => void;
  onClose: () => void;
}) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector('button')?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      const t = e.target;
      if (!(t instanceof Node) || box.current?.contains(t)) return;
      if (t instanceof Element && t.closest('[data-menu-button]')) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);
  return (
    <div ref={box} className="menu" role="menu" aria-label="Menu">
      <button className="menu-item" type="button" role="menuitem" onClick={() => onPick('leaderboard')}>
        Leaderboard
      </button>
      <button className="menu-item" type="button" role="menuitem" onClick={() => onPick('week')}>
        This week
      </button>
      <button className="menu-item" type="button" role="menuitem" onClick={() => onPick('atlas')}>
        Swatch Book
      </button>
      {vote ? (
        <button className="menu-item" type="button" role="menuitem" onClick={() => onPick('vote')}>
          Next week's colours
        </button>
      ) : null}
      {flair === null ? null : (
        <button
          className="menu-item"
          type="button"
          role="menuitemcheckbox"
          aria-checked={flair}
          onClick={() => onPick('flair')}
        >
          Flair <span className="menu-state">{flair ? 'On' : 'Off'}</span>
        </button>
      )}
      <button
        className="menu-item"
        type="button"
        role="menuitemcheckbox"
        aria-checked={sound}
        onClick={() => onPick('sound')}
      >
        Sound <span className="menu-state">{sound ? 'On' : 'Off'}</span>
      </button>
      {join === null ? null : (
        <button className="menu-item" type="button" role="menuitem" onClick={() => onPick('join')}>
          {join}
        </button>
      )}
    </div>
  );
};
