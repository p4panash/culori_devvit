/**
 * Motion (PLAN §5.2): Web Animations API and CSS only. Under
 * `prefers-reduced-motion` movement becomes a fade or nothing.
 *
 * Timings from the tap (PLAN §5.2, §9.9): match 1,100 ms right / 1,400
 * wrong, harmony 1,200 / 2,200. Match right was 700 until 16 Nov; it grew
 * so the colour's name stays up long enough to read (HANDOFF §1A). The
 * round clock is stopped through all of it.
 */

export const TIMING = {
  /** Round entry; the clock starts when it ends (PLAN §9.8). */
  enter: 420,
  enterReduced: 200,
  /** The chip dips before it flies. */
  pick: 140,
  fly: 300,
  /** A harmony miss shows the lopsided shape this long. */
  lopsided: 380,
  /** S4: the wheel fades in round the pick before it lands (§9.53). */
  assemble: 420,
  match: { right: 1100, wrong: 1400 },
  harmony: { right: 1200, wrong: 2200 },
  /** A first-miss caption holds the reveal this much longer. */
  captionHold: 1200,
};

export const reducedMotion = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

export const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export type Box = { x: number; y: number; w: number; h: number };

/** `el`'s box relative to `layer`. */
export const boxIn = (layer: Element, el: Element): Box => {
  const a = layer.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  return { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height };
};

/** The header score, where gained points fly to. */
export const scoreBox = (layer: HTMLElement): Box | null => {
  const el = document.querySelector('[data-score]');
  return el === null ? null : boxIn(layer, el);
};

const settled = (a: Animation): Promise<void> =>
  a.finished.then(
    () => undefined,
    () => undefined
  );

/** A copy of the chip flies from `from` to `to` in the effects layer. */
export const fly = (
  layer: HTMLElement,
  from: Box,
  to: Box,
  hex: string,
  endRadius: string
): Promise<void> => {
  const n = document.createElement('div');
  n.className = 'fly';
  n.style.left = `${from.x}px`;
  n.style.top = `${from.y}px`;
  n.style.width = `${from.w}px`;
  n.style.height = `${from.h}px`;
  n.style.background = hex;
  n.style.borderRadius = '6px';
  layer.append(n);
  const reduced = reducedMotion();
  const frames: Keyframe[] = reduced
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [
        { transform: 'translate(0, 0) scale(1, 1)', borderRadius: '6px' },
        {
          transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(${to.w / from.w}, ${to.h / from.h})`,
          borderRadius: endRadius,
        },
      ];
  const anim = n.animate(frames, {
    duration: reduced ? 200 : TIMING.fly,
    easing: 'cubic-bezier(.25,.8,.25,1)',
    fill: 'forwards',
  });
  return settled(anim).then(() => n.remove());
};

/** "+N" rises from the chip into the score. */
export const floatGain = (
  layer: HTMLElement,
  from: Box,
  to: Box | null,
  points: number
): void => {
  const n = document.createElement('div');
  n.className = 'gain';
  n.textContent = `+${points.toLocaleString('en-US')}`;
  n.style.left = `${from.x + from.w / 2}px`;
  n.style.top = `${from.y}px`;
  layer.append(n);
  const dx = to === null ? 0 : to.x + to.w / 2 - (from.x + from.w / 2);
  const dy = to === null ? -40 : to.y - from.y;
  const frames: Keyframe[] = reducedMotion()
    ? [{ opacity: 0, transform: 'translate(-50%, 0)' }, { opacity: 1, offset: 0.3 }, { opacity: 0 }]
    : [
        { transform: 'translate(-50%, 0)', opacity: 0 },
        { transform: 'translate(-50%, -14px)', opacity: 1, offset: 0.25 },
        { transform: `translate(calc(-50% + ${dx}px), ${dy}px)`, opacity: 0 },
      ];
  void settled(
    n.animate(frames, { duration: 650, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' })
  ).then(() => n.remove());
};

/** Chips rise in turn, all inside the entry. */
export const enterChips = (chips: readonly Element[]): void => {
  const reduced = reducedMotion();
  chips.forEach((c, i) =>
    c.animate(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, translate: '0 12px' },
            { opacity: 1, translate: '0 0' },
          ],
      reduced
        ? { duration: TIMING.enterReduced, fill: 'backwards' }
        : {
            duration: 260,
            delay: 40 + i * 40,
            easing: 'cubic-bezier(.2,.9,.3,1)',
            fill: 'backwards',
          }
    )
  );
};

export const fadeIn = (el: Element, delay = 0, duration = 300): void => {
  el.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: reducedMotion() ? TIMING.enterReduced : duration,
    delay: reducedMotion() ? 0 : delay,
    fill: 'backwards',
  });
};
