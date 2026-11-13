/**
 * The first-miss tip (PLAN §5.1, §9.8–§9.11): one flat card over the tray,
 * never modal over the stage. The clock is stopped while it is up (the run
 * is in feedback) and it closes on "Got it".
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Tip } from './copy';
import { reducedMotion } from './motion';

export const TipCard = ({
  tip,
  onClose,
  arts,
}: {
  tip: Tip;
  onClose: () => void;
  /** A small picture per line (How to play, PLAN §9.9). */
  arts?: readonly ReactNode[];
}) => {
  const [closing, setClosing] = useState(false);
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ok.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!closing) return;
    const id = setTimeout(onClose, reducedMotion() ? 0 : 180);
    return () => clearTimeout(id);
  }, [closing, onClose]);
  return (
    <div
      className={`tip${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="false"
      aria-label={tip.title}
    >
      <p className="tip-title">{tip.title}</p>
      {tip.lines.map((line, i) =>
        arts?.[i] === undefined ? (
          <p key={line} className="tip-line">
            {line}
          </p>
        ) : (
          <p key={line} className="tip-line has-art">
            {arts[i]}
            <span>{line}</span>
          </p>
        )
      )}
      <button
        ref={ok}
        className="tip-ok"
        type="button"
        disabled={closing}
        onClick={() => setClosing(true)}
      >
        Got it
      </button>
    </div>
  );
};
