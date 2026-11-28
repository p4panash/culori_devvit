/**
 * The start screen (PLAN §2.1, §9.8–§9.9): "Culori" with fourteen ring
 * colours floating round it (never today's answers), the plate line, Play,
 * yesterday's crowned colour name (PLAN §2.7), the player count and a How to
 * play button. On Play the colours gather
 * into the name before round 1 arrives. The drift and breathing are
 * infinite, so they pause while the post is scrolled out of view.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { GAME_NAME } from '../../shared/config';
import { tipClosedDetail } from '../../shared/journeys';
import { journeyTap } from '../state/journeys';
import type { Info } from '../state/useGame';
import { HowArtPic } from './bits';
import { floatingHues, plateRing, ringHex } from './ring';
import { HOW_TO, dateLabel, playedText, plateTitle } from './copy';
import { reducedMotion } from './motion';
import { TipCard } from './TipCard';

const BLOB_SIZES = [22, 12, 18, 30, 14, 20, 10, 26, 16, 24, 12, 20, 15, 28];

type Blob = { hex: string; x: number; y: number; size: number };

/** Evenly round an ellipse, alternating in and out, clear of the name. */
const layout = (hexes: readonly string[]): Blob[] =>
  BLOB_SIZES.map((size, i) => {
    const a = (i / BLOB_SIZES.length) * Math.PI * 2 + (i % 2) * 0.12;
    const rx = i % 2 ? 42 : 36;
    const ry = i % 2 ? 40 : 34;
    return {
      hex: hexes[i] ?? '#888888',
      x: 50 + rx * Math.cos(a),
      y: 46 + ry * Math.sin(a),
      size,
    };
  });

const CENTRE = { left: '50%', top: '46%' };

/**
 * The first start screen of a page follows the loading splash, which
 * already shows the name and the colours, so it skips its entry and Play is
 * ready at once (PLAN §9.26). Later ones (after a reset) play it.
 */
let afterSplash = true;

export const StartScreen = ({
  info,
  onPlay,
  onFree,
}: {
  info: Info;
  onPlay: () => Promise<void>;
  /** Free play (§9.72): unlimited, unscored rounds. */
  onFree: () => void;
}) => {
  const { plate } = info;
  /** An old plate's post (§9.72), as of when the screen opened. */
  const [closed] = useState(() => info.closesAt <= Date.now());
  const ring = plateRing(plate);
  const blobs = useMemo(
    () => layout(floatingHues(plate, BLOB_SIZES.length).map((h) => ringHex(ring, h))),
    [plate, ring]
  );
  /** The entry plays once per screen, never again on a re-render. */
  const entered = useRef(false);
  const [busy, setBusy] = useState(false);
  const [how, setHow] = useState(false);
  const howAt = useRef(0);
  const stage = useRef<HTMLElement>(null);
  const blobEls = useRef<(HTMLSpanElement | null)[]>([]);
  const word = useRef<HTMLHeadingElement>(null);
  const meta = useRef<HTMLParagraphElement>(null);
  const play = useRef<HTMLButtonElement>(null);
  const loops = useRef<Animation[]>([]);

  // Entry, then a slow drift each, all out of step (design/frames.js).
  useEffect(() => {
    if (reducedMotion()) return;
    const first = !entered.current && !afterSplash;
    entered.current = true;
    afterSplash = false;
    const out: Animation[] = [];
    blobEls.current.forEach((el, i) => {
      const b = blobs[i];
      if (el === null || b === undefined) return;
      if (first) el.animate(
        [
          { ...CENTRE, scale: 0 },
          { left: `${b.x}%`, top: `${b.y}%`, scale: 1 },
        ],
        { duration: 700, delay: 60 + i * 45, easing: 'cubic-bezier(.2,1.5,.4,1)', fill: 'backwards' }
      );
      const dx = ((i * 5) % 9) - 4;
      const dy = ((i * 7) % 11) - 5;
      out.push(
        el.animate([{ translate: '0 0' }, { translate: `${dx}px ${dy}px` }], {
          duration: 2400 + ((i * 431) % 1900),
          delay: (i * 173) % 900,
          direction: 'alternate',
          iterations: Infinity,
          easing: 'ease-in-out',
        })
      );
      if (i % 3 === 0) {
        out.push(
          el.animate([{ scale: 1 }, { scale: 1.14 }], {
            duration: 1800 + i * 90,
            direction: 'alternate',
            iterations: Infinity,
            easing: 'ease-in-out',
            composite: 'add',
          })
        );
      }
    });
    if (!first) {
      loops.current = out;
      return () => {
        for (const a of out) a.cancel();
      };
    }
    [...(word.current?.children ?? [])].forEach((l, i) =>
      l.animate(
        [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
        { duration: 520, delay: 240 + i * 55, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }
      )
    );
    meta.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 700, fill: 'backwards' });
    play.current?.animate(
      [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 400, delay: 800, easing: 'ease-out', fill: 'backwards' }
    );
    loops.current = out;
    return () => {
      for (const a of out) a.cancel();
    };
  }, [blobs]);

  // Infinite animations stop while the post is off screen (PLAN §9.8).
  useEffect(() => {
    const el = stage.current;
    if (el === null || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      const visible = entries.some((e) => e.isIntersecting);
      for (const a of loops.current) {
        if (visible) a.play();
        else a.pause();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const start = async () => {
    if (busy) return;
    setBusy(true);
    if (!reducedMotion()) {
      for (const a of loops.current) a.cancel();
      await Promise.all(
        blobEls.current.map((el, i) => {
          const b = blobs[i];
          if (el === null || b === undefined) return Promise.resolve();
          return el
            .animate(
              [
                { left: `${b.x}%`, top: `${b.y}%`, scale: 1 },
                { ...CENTRE, scale: 0 },
              ],
              { duration: 380, delay: i * 18, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'forwards' }
            )
            .finished.then(
              () => undefined,
              () => undefined
            );
        })
      );
    }
    await onPlay();
  };

  return (
    <main className="body body-start">
      <section
        ref={stage}
        className="stage stage-hello"
      >
        <div className="blobs" aria-hidden="true">
          {blobs.map((b, i) => (
            <span
              key={i}
              ref={(el) => {
                blobEls.current[i] = el;
              }}
              className="blob"
              style={{
                '--c': b.hex,
                left: `${b.x}%`,
                top: `${b.y}%`,
                width: b.size,
                height: b.size,
              }}
            />
          ))}
        </div>
        <h1 ref={word} className="hello-word" aria-label={GAME_NAME}>
          {[...GAME_NAME].map((ch, i) => (
            <span key={i} aria-hidden="true">
              {ch}
            </span>
          ))}
        </h1>
        <p ref={meta} className="hello-meta">
          {plateTitle(plate)} · {dateLabel(plate)}
        </p>
        {info.yesterday === null ? null : (
          <p className="hello-named">
            <span className="hello-dot" style={{ '--c': info.yesterday.hex }} aria-hidden="true" />
            <span>
              Yesterday: <em>{info.yesterday.name}</em>, named by u/{info.yesterday.by}
            </span>
          </p>
        )}
        {info.lastName === null || !info.lastName.crowned ? null : (
          <p className="hello-named hello-record">
            <span className="hello-dot" style={{ '--c': info.lastName.hex }} aria-hidden="true" />
            <span>
              Your <em>{info.lastName.name}</em> was crowned
            </span>
          </p>
        )}
      </section>
      <section className={`tray tray-start${how ? ' has-tip' : ''}`}>
        <button
          ref={play}
          className="play"
          type="button"
          disabled={busy}
          onClick={() => void start()}
        >
          Play
        </button>
        {closed ? (
          // An old plate's post: still playable, but it counts nowhere (§9.35, §9.72).
          <span className="played played-past">This plate has closed: play for fun, it won’t count on the leaderboards</span>
        ) : (
          <span className="played">{playedText(info.played)}</span>
        )}
        {info.user === null ? (
          <span className="played">Logged out: this run won’t be saved</span>
        ) : null}
        <div className="start-links">
          <button className="how" type="button" disabled={busy} onClick={() => {
            journeyTap('how_open');
            howAt.current = performance.now();
            setHow(true);
          }}>
            How to play
          </button>
          <button
            className="how"
            type="button"
            disabled={busy}
            onClick={() => {
              journeyTap('free_play', 'start');
              onFree();
            }}
          >
            Free play
          </button>
        </div>
      </section>
      {how ? (
        <TipCard
          tip={{ title: HOW_TO.title, lines: HOW_TO.lines.map((l) => l.text) }}
          arts={HOW_TO.lines.map((l) => (
            <HowArtPic key={l.art} kind={l.art} ring={ring} />
          ))}
          onClose={() => {
            journeyTap('tip_closed', tipClosedDetail('how', performance.now() - howAt.current));
            setHow(false);
          }}
        />
      ) : null}
    </main>
  );
};
