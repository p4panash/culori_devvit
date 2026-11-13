// Style round S1 (PLAN §5.2): the four frames, live. Shared by all three
// candidates; each page sets <html data-cand="…"> and its own CSS does the
// look. Colours come from data.js (generated from the engine), never by hand.
// Motion: Web Animations API and CSS transitions only.
(() => {
  'use strict';
  const D = window.CULORI;
  const CAND = document.documentElement.dataset.cand || 'instrument';
  const SVGNS = 'http://www.w3.org/2000/svg';

  /** Per-candidate drawing choices that CSS alone can't make. */
  const LOOKS = {
    instrument: { ringR: 74, band: 6, ticks: true, bulbs: false, dotR: 6.5, dot: 'circle', line: 1, flyRadius: '2px' },
    swatch: { ringR: 70, band: 15, ticks: false, bulbs: false, dotR: 9, dot: 'square', line: 3, flyRadius: '3px' },
    window: { ringR: 76, band: 0, ticks: false, bulbs: true, dotR: 7, dot: 'glow', line: 0.8, flyRadius: '6px' },
    // D: Window's light and layout, Swatch's painted band, bold header and
    // colour names; nothing tilted.
    lantern: { ringR: 70, band: 15, ticks: false, bulbs: false, dotR: 9, dot: 'glow', line: 1.6, flyRadius: '6px', names: true, motion: true, tips: true, playfulStart: true, pickDisc: true, harmonyMs: [1200, 2200], words: true, board: true, naming: true },
  };
  const LOOK = LOOKS[CAND] || LOOKS.instrument;

  const SIZES = {
    '390x512': { w: 390, h: 512, mode: 'inline', label: '390 × 512 · inline, phone' },
    '720x512': { w: 720, h: 512, mode: 'inline', label: '720 × 512 · inline, desktop' },
    '390x844': { w: 390, h: 844, mode: 'expanded', label: '390 × 844 · expanded' },
  };
  const FRAMES = {
    start: 'Inline start',
    match: 'Match round',
    harmony: 'Harmony round, S1',
    result: 'Result card',
    ...(LOOK.board ? { board: 'Leaderboard' } : {}),
    ...(LOOK.naming ? { name: 'Name this colour' } : {}),
  };

  const CORRECT_MS = 700;
  const MISS_MS = 1400;
  /**
   * Harmony feedback can run longer than a match's, so the picked colour
   * stays on the wheel long enough to see (PLAN §9.9).
   */
  const [H_CORRECT_MS, H_MISS_MS] = LOOK.harmonyMs || [CORRECT_MS, MISS_MS];
  const PICK_MS = 140;
  /** Chip flight to the goal or the ring, and the miss's lopsided pause. */
  const FLY_MS = 300;
  const LOPSIDED_MS = 380;
  const FOG_DEG = 50;

  let hold = false;
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => reducedQuery.matches;

  // ------------------------------------------------------------ helpers

  const h = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
      else if (k === 'style') n.style.cssText = v;
      else n.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid);
    return n;
  };
  const s = (tag, attrs) => {
    const n = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
    return n;
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const fmt = (n) => n.toLocaleString('en-US');
  const mult = (m) => `×${m.toFixed(1)}`;
  const norm = (x) => ((x % 360) + 360) % 360;
  const hueDist = (a, b) => {
    const d = Math.abs(norm(a) - norm(b));
    return d > 180 ? 360 - d : d;
  };
  const ringHex = (hue) => D.ring.hexes[Math.floor(norm(hue) / D.ring.step) % D.ring.hexes.length];

  /** Yellow at 12 o'clock, hue falling clockwise so warm colours run clockwise. */
  const ringPoint = (hue, r) => {
    const a = ((D.topHue - hue) * Math.PI) / 180;
    return [100 + r * Math.sin(a), 100 - r * Math.cos(a)];
  };

  /** conic-gradient of the ring for the wordmark glyph and the start ring. */
  const conic = () => {
    const stops = [];
    for (let t = 0; t <= 360; t += 5) stops.push(`${ringHex(D.topHue - t)} ${t}deg`);
    return `conic-gradient(from 0deg, ${stops.join(', ')})`;
  };

  /** Ends feedback after `ms`, or on the next tap while feedback is held. */
  const settle = (ctx, ms) =>
    hold
      ? new Promise((r) => {
          ctx.root.classList.add('is-held');
          const done = () => {
            ctx.root.classList.remove('is-held');
            r();
          };
          ctx.root.addEventListener('click', done, { once: true, capture: true });
        })
      : wait(reduced() ? Math.min(ms, 900) : ms);

  // ------------------------------------------------------------ icons

  const icon = (name) => {
    const svg = s('svg', { viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true', class: 'ico' });
    const p = (d) => svg.append(s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'square' }));
    if (name === 'expand') {
      p('M12 3h5v5'); p('M17 3l-5.5 5.5'); p('M8 17H3v-5'); p('M3 17l5.5-5.5');
    } else if (name === 'collapse') {
      p('M16 9h-5V4'); p('M11 9l5.5-5.5'); p('M4 11h5v5'); p('M9 11l-5.5 5.5');
    } else if (name === 'close') {
      p('M5 5l10 10'); p('M15 5L5 15');
    } else {
      p('M3 6h14'); p('M3 10h14'); p('M3 14h14');
    }
    return svg;
  };

  // ------------------------------------------------------------ header

  const wordmark = () =>
    h('span', { class: 'wordmark' }, h('span', { class: 'wordmark-ring', style: `background:${conic()}`, 'aria-hidden': 'true' }), h('span', { class: 'wordmark-text' }, D.game));

  const controls = (ctx) => [
    h('button', { class: 'hd-btn', type: 'button', 'aria-label': ctx.mode === 'inline' ? 'Expand' : 'Collapse', on: { click: press } }, icon(ctx.mode === 'inline' ? 'expand' : 'collapse')),
    h('button', { class: 'hd-btn', type: 'button', 'aria-label': 'Menu', on: { click: press } }, icon('menu')),
  ];

  const header = (ctx, st) => {
    if (st === null) return h('header', { class: 'hd hd-start' }, wordmark(), h('span', { class: 'hd-gap' }), ...controls(ctx));
    const pips = h('span', { class: 'pips', 'aria-label': `Round ${st.slot} of 12` }, st.pips.map((p) => h('span', { class: 'pip', 'data-state': p.state, style: `--c:${p.hex}` })));
    const score = h('span', { class: 'score' }, h('span', { class: 'score-n' }, fmt(st.score)), h('span', { class: 'score-x' }, mult(st.multiplier)));
    const clock = h('span', { class: 'clock' }, st.clock);
    ctx.hd = { pips, score, clock, st };
    return h('header', { class: 'hd' }, h('span', { class: 'hd-plate' }, `№ ${st.plate}`), pips, score, clock, ...controls(ctx));
  };

  const setPip = (ctx, slot, state) => {
    const pip = ctx.hd.pips.children[slot - 1];
    if (!pip) return;
    pip.dataset.state = state;
    if (LOOK.motion && !reduced()) pip.animate([{ scale: 0.3 }, { scale: 1.8, offset: 0.55 }, { scale: 1 }], { duration: 380, easing: 'ease-out' });
  };
  const setScore = (ctx, score, m) => {
    ctx.hd.score.querySelector('.score-n').textContent = fmt(score);
    ctx.hd.score.querySelector('.score-x').textContent = mult(m);
    if (LOOK.motion && !reduced()) {
      // The new number rolls up into place.
      ctx.hd.score.querySelector('.score-n').animate([{ transform: 'translateY(70%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1)' });
      return;
    }
    ctx.hd.score.animate(reduced() ? [{ opacity: 0.4 }, { opacity: 1 }] : [{ transform: 'translateY(-3px)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  };

  function press(e) {
    const b = e.currentTarget;
    b.animate([{ transform: 'scale(0.92)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
  }

  // ------------------------------------------------------------ geometry

  /** Point in frame-local px for an SVG user-space point. */
  const svgToLocal = (ctx, svg, x, y) => {
    const pt = svg.createSVGPoint();
    pt.x = x;
    pt.y = y;
    const c = pt.matrixTransform(svg.getScreenCTM());
    return clientToLocal(ctx, c.x, c.y);
  };
  const scaleOf = (ctx) => ctx.root.getBoundingClientRect().width / ctx.w || 1;
  const clientToLocal = (ctx, x, y) => {
    const fr = ctx.root.getBoundingClientRect();
    const k = scaleOf(ctx);
    return { x: (x - fr.left) / k, y: (y - fr.top) / k };
  };
  const localRect = (ctx, el) => {
    const r = el.getBoundingClientRect();
    const k = scaleOf(ctx);
    const o = clientToLocal(ctx, r.left, r.top);
    return { x: o.x, y: o.y, w: r.width / k, h: r.height / k };
  };

  /** A copy of the chip flies from the tray to a target box, then goes. */
  const fly = (ctx, fromEl, hex, to, endRadius) => {
    const a = localRect(ctx, fromEl);
    const clone = h('div', { class: 'fly', style: `left:${a.x}px;top:${a.y}px;width:${a.w}px;height:${a.h}px;background:${hex};border-radius:${LOOK.flyRadius}` });
    ctx.root.append(clone);
    const dx = to.x - a.x;
    const dy = to.y - a.y;
    const frames = reduced()
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { transform: 'translate(0,0) scale(1,1)', borderRadius: LOOK.flyRadius },
          { transform: `translate(${dx}px,${dy}px) scale(${to.w / a.w},${to.h / a.h})`, borderRadius: endRadius },
        ];
    const anim = clone.animate(frames, { duration: reduced() ? 200 : FLY_MS, easing: 'cubic-bezier(.25,.8,.25,1)', fill: 'forwards' });
    return anim.finished.then(() => clone.remove());
  };

  const floatGain = (ctx, fromEl, gain) => {
    const a = localRect(ctx, fromEl);
    const n = h('div', { class: 'gain', style: `left:${a.x + a.w / 2}px;top:${a.y}px` }, `+${gain}`);
    ctx.root.append(n);
    const target = localRect(ctx, ctx.hd.score);
    const dy = target.y - a.y;
    const dx = target.x + target.w / 2 - (a.x + a.w / 2);
    const frames = reduced()
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }]
      : [
          { transform: 'translate(-50%, 0)', opacity: 0 },
          { transform: 'translate(-50%, -14px)', opacity: 1, offset: 0.25 },
          { transform: `translate(calc(-50% + ${dx}px), ${dy}px)`, opacity: 0 },
        ];
    n.animate(frames, { duration: 650, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(() => n.remove());
  };

  // ------------------------------------------------------------ ring

  /**
   * The hue ring with the shape inscribed. `fog` is the socket hue for S1
   * (ring fades out ±50° around it) or null for a lit ring.
   */
  const ring = ({ fog, verts, corners, socket, small }) => {
    const R = LOOK.ringR;
    const svg = s('svg', { viewBox: '0 0 200 200', class: `ring${small ? ' ring-small' : ''}`, role: 'img', 'aria-label': 'Hue ring' });
    const segs = s('g', { class: 'ring-segs' });
    const step = D.ring.step;
    for (let hue = 0; hue < 360; hue += step) {
      const mid = hue + step / 2;
      const d = fog === null ? 999 : hueDist(mid, fog);
      const op = d >= FOG_DEG ? 1 : Math.pow(d / FOG_DEG, 1.6);
      if (LOOK.bulbs) {
        const [x, y] = ringPoint(mid, R);
        segs.append(s('circle', { cx: x, cy: y, r: 2.3, fill: ringHex(mid), 'data-op': op, style: `opacity:${op}` }));
      } else {
        // Opaque segments overlap a hair to hide seams; fogged ones don't,
        // or the overlaps show as stripes.
        const lap = op >= 1 ? 0.3 : 0;
        const [x1, y1] = ringPoint(hue - lap, R);
        const [x2, y2] = ringPoint(hue + step + lap, R);
        // Hue falls clockwise, so rising hue sweeps anticlockwise (flag 0).
        segs.append(s('path', { d: `M${x1} ${y1} A${R} ${R} 0 0 0 ${x2} ${y2}`, stroke: ringHex(mid), 'stroke-width': LOOK.band, fill: 'none', 'data-op': op, style: `opacity:${op}` }));
      }
    }
    if (LOOK.ticks) {
      const ticks = s('g', { class: 'ring-ticks' });
      for (let t = 0; t < 360; t += 15) {
        const long = t % 90 === 0;
        const [x1, y1] = ringPoint(D.topHue - t, R + LOOK.band / 2 + 3);
        const [x2, y2] = ringPoint(D.topHue - t, R + LOOK.band / 2 + (long ? 10 : 6));
        ticks.append(s('line', { x1, y1, x2, y2 }));
      }
      svg.append(s('circle', { cx: 100, cy: 100, r: R - LOOK.band / 2 - 2.5, class: 'ring-hair', fill: 'none' }));
      svg.append(ticks);
    }
    if (LOOK.bulbs) {
      // A blurred copy under the bulbs: the ring reads as light, not paint.
      const glow = segs.cloneNode(true);
      glow.setAttribute('class', 'ring-glow');
      glow.setAttribute('filter', 'url(#glow)');
      svg.append(glow);
    }
    svg.append(segs);
    svg.append(s('polygon', { class: 'shape', points: polyPoints(verts, R), fill: 'none', 'stroke-width': LOOK.line }));
    const dots = s('g', { class: 'dots' });
    svg.append(dots);
    for (const k of corners) dots.append(dot(k.h, k.hex, R, 'corner'));
    if (socket !== null) dots.append(socketMark(socket, R));
    if (LOOK.dot === 'glow') {
      const defs = s('defs');
      const f = s('filter', { id: 'glow', x: '-50%', y: '-50%', width: '200%', height: '200%' });
      f.append(s('feGaussianBlur', { stdDeviation: 4 }));
      defs.append(f);
      svg.prepend(defs);
    }
    return svg;
  };

  /** Hue order is perimeter order for every inscribed (convex) shape (§9.4). */
  const polyPoints = (hues, R) =>
    [...hues]
      .sort((a, b) => norm(a) - norm(b))
      .map((x) => ringPoint(x, R).map((v) => v.toFixed(2)).join(','))
      .join(' ');

  const dot = (hue, hex, R, cls) => {
    const [x, y] = ringPoint(hue, R);
    const r = LOOK.dotR;
    const g = s('g', { class: `dot ${cls}`, 'data-h': hue, style: `transform-origin:${x}px ${y}px` });
    if (LOOK.dot === 'glow') g.append(s('circle', { cx: x, cy: y, r: r + 3, fill: hex, class: 'halo', filter: 'url(#glow)' }));
    if (LOOK.dot === 'square') {
      g.append(s('rect', { x: x - r, y: y - r, width: r * 2, height: r * 2, fill: hex, class: 'dot-fill', transform: `rotate(${(D.topHue - hue) % 90} ${x} ${y})` }));
    } else {
      g.append(s('circle', { cx: x, cy: y, r, fill: hex, class: 'dot-fill' }));
    }
    return g;
  };

  const socketMark = (hue, R) => {
    const [x, y] = ringPoint(hue, R);
    const r = LOOK.dotR;
    const g = s('g', { class: 'socket', style: `transform-origin:${x}px ${y}px` });
    if (LOOK.dot === 'square') {
      g.append(s('rect', { x: x - r, y: y - r, width: r * 2, height: r * 2, class: 'socket-ring', transform: `rotate(${(D.topHue - hue) % 90} ${x} ${y})` }));
    } else {
      g.append(s('circle', { cx: x, cy: y, r, class: 'socket-ring' }));
    }
    if (LOOK.ticks) {
      g.append(s('line', { x1: x - r - 4, y1: y, x2: x - r + 2, y2: y, class: 'socket-cross' }));
      g.append(s('line', { x1: x + r - 2, y1: y, x2: x + r + 4, y2: y, class: 'socket-cross' }));
      g.append(s('line', { x1: x, y1: y - r - 4, x2: x, y2: y - r + 2, class: 'socket-cross' }));
      g.append(s('line', { x1: x, y1: y + r - 2, x2: x, y2: y + r + 4, class: 'socket-cross' }));
    }
    return g;
  };

  const liftFog = (svg) => {
    for (const seg of svg.querySelectorAll('.ring-segs > *, .ring-glow > *')) {
      const from = Number(seg.dataset.op);
      if (from >= 1) continue;
      seg.animate([{ opacity: from }, { opacity: 1 }], { duration: 480, easing: 'ease-out', fill: 'forwards' });
    }
  };

  // ------------------------------------------------------------ chips

  const chips = (choices, onPick) =>
    h(
      'div',
      { class: 'chips', 'data-n': choices.length },
      choices.map((c, i) =>
        h(
          'button',
          {
            class: 'chip',
            type: 'button',
            style: `--c:${c.hex};--tilt:${[-1.4, 0.9, -0.6, 1.2][i % 4]}deg`,
            'aria-label': `Colour ${i + 1} of ${choices.length}`,
            on: { click: (e) => onPick(i, e.currentTarget) },
          },
          h('span', { class: 'chip-face' }),
          h('span', { class: 'chip-tag' }, String.fromCharCode(65 + i))
        )
      )
    );

  // ------------------------------------------------------------ frames

  const renderStart = (ctx) => {
    const st = D.start;
    const svg = ring({ fog: null, verts: st.vertices.map((v) => v.h), corners: st.vertices, socket: null, small: true });
    const play = h('button', { class: 'play', type: 'button', on: { click: async (e) => {
      press(e);
      await wait(220);
      ctx.frame = 'match';
      ctx.round = 0;
      render(ctx);
    } } }, 'Play');
    return [
      header(ctx, null),
      h('main', { class: 'body' },
        h('section', { class: 'stage stage-start' },
          h('div', { class: 'start-ring' }, svg),
          h('div', { class: 'start-meta' },
            h('span', { class: 'start-plate' }, `Plate № ${st.plate}`),
            h('span', { class: 'start-date' }, st.dateLabel))),
        h('section', { class: 'tray tray-start' }, play, h('span', { class: 'played' }, st.played))),
    ];
  };

  const renderMatch = (ctx) => {
    const rounds = D.match.rounds;
    const r = rounds[ctx.round % rounds.length];
    const goal = h('div', { class: 'goal', style: `--c:${r.goal}` }, h('span', { class: 'goal-name' }, r.goalName || ''));
    const stage = h('section', { class: 'stage stage-match' }, goal, h('span', { class: 'stage-label' }, r.label));
    const onPick = async (i, chip) => {
      if (ctx.busy) return;
      ctx.busy = true;
      chip.classList.add('is-picked');
      ctx.root.classList.add('is-feedback');
      await wait(PICK_MS);
      const st = ctx.hd.st;
      if (i === r.answer) {
        const g = localRect(ctx, goal);
        const flight = fly(ctx, chip, r.choices[i].hex, g, getComputedStyle(goal).borderRadius);
        floatGain(ctx, chip, st.gain);
        await flight;
        stage.classList.add('is-correct');
        if (LOOK.motion) ripple(stage);
        goal.animate(reduced() ? [{ opacity: 0.7 }, { opacity: 1 }] : [{ transform: 'scale(1.035)' }, { transform: 'none' }], { duration: 360, easing: 'ease-out' });
        setPip(ctx, st.slot, 'lit');
        setScore(ctx, st.score + st.gain, st.multiplierAfter);
        // 700 ms from tap to next round, flight included (PLAN §5.2).
        await settle(ctx, CORRECT_MS - PICK_MS - FLY_MS);
      } else {
        // D says how the pick differed in words; A–C show ΔE × 100.
        const miss = LOOK.words
          ? h('div', { class: 'reveal reveal-words' },
              h('div', { class: 'reveal-half', style: `background:${r.goal}` }, h('span', { class: 'reveal-tag' }, 'Target')),
              h('div', { class: 'reveal-half', style: `background:${r.choices[i].hex}` }, h('span', { class: 'reveal-tag' }, 'Yours')),
              h('span', { class: 'reveal-diff' }, r.choices[i].diff))
          : h('div', { class: 'reveal' },
              h('div', { class: 'reveal-half', style: `background:${r.goal}` }),
              h('div', { class: 'reveal-half', style: `background:${r.choices[i].hex}` }),
              h('span', { class: 'reveal-n' }, String(r.choices[i].miss)));
        stage.append(miss);
        stage.classList.add('is-miss');
        miss.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ clipPath: 'inset(0 50% 0 50%)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 300, easing: 'cubic-bezier(.3,.7,.2,1)' });
        setPip(ctx, st.slot, 'miss');
        setScore(ctx, st.score, 1);
        if (LOOK.tips && !ctx.seen.match) {
          ctx.seen.match = true;
          await wait(500);
          await tip(ctx, TIPS.match());
        }
        await settle(ctx, MISS_MS - PICK_MS);
      }
      ctx.round++;
      render(ctx);
    };
    return [
      header(ctx, r.header),
      h('main', { class: 'body' }, stage, h('section', { class: 'tray' }, chips(r.choices, onPick))),
    ];
  };

  const renderHarmony = (ctx) => {
    const rounds = D.harmony.rounds;
    const r = rounds[ctx.round % rounds.length];
    const R = LOOK.ringR;
    const hues = [...r.corners.map((c) => c.h), r.socket];
    const svg = ring({ fog: r.socket, verts: hues, corners: r.corners, socket: r.socket, small: false });
    const stage = h('section', { class: 'stage stage-harmony' }, h('div', { class: 'ring-box' }, svg), h('span', { class: 'stage-label' }, r.label));
    const shape = svg.querySelector('.shape');
    const dots = svg.querySelector('.dots');
    const socket = svg.querySelector('.socket');
    const box = (hue) => {
      const [x, y] = ringPoint(hue, R);
      const c = svgToLocal(ctx, svg, x, y);
      const e = svgToLocal(ctx, svg, x + LOOK.dotR, y);
      const rad = Math.abs(e.x - c.x) || 6;
      return { x: c.x - rad, y: c.y - rad, w: rad * 2, h: rad * 2 };
    };
    const endRadius = LOOK.dot === 'square' ? '2px' : '50%';
    const onPick = async (i, chip) => {
      if (ctx.busy) return;
      ctx.busy = true;
      chip.classList.add('is-picked');
      ctx.root.classList.add('is-feedback');
      await wait(PICK_MS);
      const st = ctx.hd.st;
      const pick = r.choices[i];
      const flight = fly(ctx, chip, pick.hex, box(pick.h), endRadius);
      if (i === r.answer) floatGain(ctx, chip, st.gain);
      await flight;
      const placed = dot(pick.h, pick.hex, R, 'placed');
      dots.append(placed);
      const disc = LOOK.pickDisc ? pickDisc(svg, shape, pick.hex) : null;
      if (!reduced()) placed.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.6)', offset: 0.4 }, { transform: 'scale(1.3)' }], { duration: 420, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'forwards' });
      shape.setAttribute('points', polyPoints([...r.corners.map((c) => c.h), pick.h], R));
      liftFog(svg);
      if (LOOK.names) showName(stage, r.socketHex, r.socketName);
      if (i === r.answer) {
        socket.style.opacity = '0';
        stage.classList.add('is-correct');
        if (!reduced()) {
          shape.animate([{ strokeWidth: LOOK.line * 2.4 }, { strokeWidth: LOOK.line }], { duration: 520, easing: 'ease-out' });
          if (!LOOK.pickDisc) placed.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' });
        }
        setPip(ctx, st.slot, 'lit');
        setScore(ctx, st.score + st.gain, st.multiplierAfter);
        await settle(ctx, H_CORRECT_MS - PICK_MS - FLY_MS);
      } else {
        stage.classList.add('is-miss');
        shape.classList.add('is-lopsided');
        setPip(ctx, st.slot, 'miss');
        setScore(ctx, st.score, 1);
        await wait(reduced() ? 250 : LOPSIDED_MS);
        // The right chip glides in and the shape trues up.
        const answerChip = chip.parentElement.children[r.answer];
        answerChip.classList.add('is-answer');
        await fly(ctx, answerChip, r.socketHex, box(r.socket), endRadius);
        placed.classList.add('is-ghost');
        socket.style.opacity = '0';
        dots.append(dot(r.socket, r.socketHex, R, 'placed'));
        if (disc) splitDisc(disc, r.socketHex, pick.hex);
        shape.classList.remove('is-lopsided');
        shape.setAttribute('points', polyPoints(hues, R));
        if (!reduced()) shape.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 300 });
        const tipKey = `harmony-${r.shape}`;
        if (LOOK.tips && !ctx.seen[tipKey] && TIPS.harmony[r.shape]) {
          ctx.seen[tipKey] = true;
          await wait(700);
          await tip(ctx, TIPS.harmony[r.shape]);
        }
        // In all: pick, flight, lopsided pause, the answer's flight, rest.
        await settle(ctx, H_MISS_MS - PICK_MS - FLY_MS - LOPSIDED_MS - FLY_MS);
      }
      ctx.round++;
      render(ctx);
    };
    return [
      header(ctx, r.header),
      h('main', { class: 'body' }, stage, h('section', { class: 'tray' }, chips(r.choices, onPick))),
    ];
  };

  /**
   * `panel` replaces only the result card (the left half) on wide frames,
   * so the actions stay beside it (PLAN §9.15).
   */
  const renderResult = (ctx, panel = null) => {
    const res = D.result;
    const st = {
      plate: res.plate,
      slot: 12,
      score: res.score,
      multiplier: 1,
      clock: res.time,
      pips: res.windows.map((w) => ({ state: w.lit ? 'lit' : 'miss', hex: w.hex })),
    };
    const hd = header(ctx, st);
    ctx.hd.score.querySelector('.score-x').textContent = '';
    const windows = h('div', { class: 'windows', 'aria-label': `${res.lit} of 12 lit` }, res.windows.map((w, i) => h('span', { class: 'win', 'data-lit': w.lit ? '1' : '0', 'data-kind': w.kind, style: `--c:${w.hex};--i:${i}` })));
    const sticker = h('div', { class: 'sticker' },
      h('span', { class: 'big' }, fmt(res.score)),
      h('span', { class: 'sub' }, h('span', { class: 'sub-lit' }, `${res.lit}/12 in ${res.time}`), h('span', { class: 'sub-streak' }, `Streak ${res.streak}`)));
    const standing = h('button', { class: 'standing', type: 'button', on: { click: async (e) => {
      press(e);
      if (!LOOK.board) return;
      await wait(160);
      ctx.frame = 'board';
      ctx.tab = 'today';
      render(ctx);
    } } },
      h('span', { class: 'avatars' }, res.top.map((c) => h('span', { class: 'av', style: `--c:${c}` }))),
      h('span', { class: 'standing-t' }, res.standing));
    const card = h('section', { class: 'stage stage-result', on: { click: (e) => {
      if (e.target.closest('button')) return;
      play();
    } } },
      windows, sticker, h('p', { class: 'line' }, res.line), standing);
    const go = async (e, frame) => {
      press(e);
      if (!frame) return;
      await wait(160);
      ctx.frame = frame;
      ctx.tab = 'today';
      render(ctx);
    };
    const play = () => {
      if (reduced()) return;
      [...windows.children].forEach((w, i) => {
        const lit = w.dataset.lit === '1';
        w.animate([{ opacity: 0.12 }, { opacity: lit ? 1 : 0.12, offset: 0.6 }, { opacity: 1 }], { duration: 420, delay: 80 + i * 70, easing: 'ease-out', fill: 'backwards' });
      });
      sticker.animate([{ opacity: 0, transform: 'translateY(6px) scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 80 + 12 * 70, easing: 'cubic-bezier(.3,1.3,.5,1)', fill: 'backwards' });
    };
    if (!panel) requestAnimationFrame(play);
    const boardOpen = panel !== null && ctx.frame === 'board';
    return [
      hd,
      h('main', { class: 'body' }, panel || card,
        h('section', { class: 'tray tray-result' },
          h('div', { class: 'actions' },
            h('button', { class: 'act act-primary', type: 'button', on: { click: press } }, 'Share'),
            h('button', { class: 'act', type: 'button', on: { click: (e) => go(e, LOOK.naming ? 'name' : null) } }, h('span', { class: 'act-swatch', style: `--c:${res.featured}` }), 'Name this colour')),
          // "More" is gone: the leaderboard takes its place and the rest is
          // in the header menu (PLAN §9.13). A–C have no board frame, so the
          // link only presses there.
          h('button', { class: 'more', type: 'button', 'aria-pressed': LOOK.board ? String(boardOpen) : undefined, on: { click: (e) => go(e, !LOOK.board ? null : boardOpen ? 'result' : 'board') } }, 'Leaderboard'))),
    ];
  };

  /**
   * After a harmony pick: the answer's name. Ring colours have no names, so
   * the nearest named colour stands in, marked ≈ (PLAN §9.7).
   */
  const showName = (stage, hex, n) => {
    if (!n || !n.name) return;
    const tag = h('span', { class: 'name-tag' }, h('span', { class: 'name-dot', style: `--c:${hex}` }), `≈ ${n.name}`);
    stage.append(tag);
    tag.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
  };

  // ------------------------------------------------------------ round 3: tips

  /**
   * One card, shown once: on the first screen, and after the first miss of
   * each round kind (PLAN §9.8). It covers the tray, so nothing can be picked
   * behind it, and the clock is stopped while it is up.
   */
  const art = (kind) => {
    if (kind === 'match') {
      return h('span', { class: 'tip-art art-match', 'aria-hidden': 'true' },
        h('span', { class: 'am-goal', style: `--c:${ringHex(160)}` }),
        h('span', { class: 'am-chips' }, [140, 160, 185].map((x) => h('span', { style: `--c:${ringHex(x)}` }))));
    }
    if (kind === 'ring') {
      const svg = s('svg', { viewBox: '0 0 40 40', class: 'tip-art', 'aria-hidden': 'true' });
      for (let k = 0; k < 360; k += 10) {
        const a1 = ((D.topHue - k) * Math.PI) / 180;
        const a2 = ((D.topHue - k - 10.5) * Math.PI) / 180;
        svg.append(s('path', { d: `M${20 + 15 * Math.sin(a1)} ${20 - 15 * Math.cos(a1)} A15 15 0 0 0 ${20 + 15 * Math.sin(a2)} ${20 - 15 * Math.cos(a2)}`, stroke: ringHex(k + 5), 'stroke-width': 4, fill: 'none' }));
      }
      const pts = [0, 120, 240].map((t) => [20 + 15 * Math.sin((t * Math.PI) / 180), 20 - 15 * Math.cos((t * Math.PI) / 180)]);
      svg.append(s('polygon', { points: pts.map((p) => p.join(',')).join(' '), fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2 }));
      pts.forEach(([x, y], i) => svg.append(s('circle', { cx: x, cy: y, r: 3.2, fill: i === 0 ? 'var(--ground)' : ringHex(D.topHue - (i * 120)), stroke: 'currentColor', 'stroke-width': 1, 'stroke-dasharray': i === 0 ? '1.5 1' : 'none' })));
      return svg;
    }
    return h('span', { class: 'tip-art art-pips', 'aria-hidden': 'true' }, Array.from({ length: 12 }, (_, i) => h('span', { style: `--c:${ringHex(D.topHue - i * 30)}` })));
  };

  // Short, plain, and each says why the round exists (PLAN §9.9). The theory
  // name may appear here, on a miss, as well as after the first correct
  // answer (§2.3).
  const why = 'The answer is the colour the ring shows under the empty dot.';
  const TIPS = {
    intro: {
      title: 'How to play',
      lines: [
        ['match', 'Tap the chip that matches the colour.'],
        ['ring', 'On the wheel, pick the colour that finishes the shape.'],
        ['pips', 'Twelve rounds a day. Quick answers score more.'],
      ],
    },
    match: () => ({
      // The reveal already says how this pick differed; the tip says why.
      title: 'How colours differ',
      lines: [
        [null, 'Any two colours differ in three ways: lighter or darker, redder or greener, yellower or bluer. Your eye compares them along the same three.'],
        [null, 'The closest chips differ by just a touch on one of them.'],
      ],
    }),
    harmony: {
      bridge: {
        title: 'Bridge: complementary colours',
        lines: [
          [null, 'A bridge joins two colours straight across the wheel. Side by side, each makes the other look stronger.'],
          [null, why],
        ],
      },
      triangle: {
        title: 'Triangle: a triad',
        lines: [
          [null, 'Three colours a third of the wheel apart. They are as far from each other as three hues can be, so none takes over.'],
          [null, why],
        ],
      },
      square: {
        title: 'Square: a tetrad',
        lines: [
          [null, 'Four colours a quarter of the wheel apart: two pairs of opposites. Rich, but one of them should lead.'],
          [null, why],
        ],
      },
    },
  };

  /** Inside the ring: a disc of the colour you picked, so it reads at size. */
  const pickDisc = (svg, shape, hex) => {
    const r = LOOK.ringR - LOOK.band / 2 - 16;
    const g = s('g', { class: 'pick-disc', style: 'transform-origin:100px 100px' });
    g.append(s('circle', { cx: 100, cy: 100, r, fill: hex }));
    svg.insertBefore(g, shape);
    if (!reduced()) g.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 360, easing: 'cubic-bezier(.2,1.3,.4,1)' });
    return g;
  };

  /** On a miss the disc splits: the answer on the left, your pick on the right. */
  const splitDisc = (g, answerHex, pickHex) => {
    const r = LOOK.ringR - LOOK.band / 2 - 16;
    const left = s('path', { d: `M100 ${100 - r} A${r} ${r} 0 0 0 100 ${100 + r} Z`, fill: answerHex });
    const right = s('path', { d: `M100 ${100 - r} A${r} ${r} 0 0 1 100 ${100 + r} Z`, fill: pickHex });
    const seam = s('line', { x1: 100, y1: 100 - r, x2: 100, y2: 100 + r, class: 'disc-seam' });
    const label = (x, text) => {
      const t = s('text', { x, y: 104, class: 'disc-label', 'text-anchor': 'middle' });
      t.textContent = text;
      return t;
    };
    g.replaceChildren(left, right, seam, label(100 - r / 2, 'Answer'), label(100 + r / 2, 'Yours'));
    if (!reduced()) left.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  };

  const tip = (ctx, t) =>
    new Promise((resolve) => {
      const ok = h('button', { class: 'tip-ok', type: 'button' }, 'Got it');
      const card = h('div', { class: 'tip', role: 'dialog', 'aria-modal': 'false', 'aria-label': t.title },
        h('p', { class: 'tip-title' }, t.title),
        h('div', { class: 'tip-lines' }, t.lines.map(([kind, text]) => h('p', { class: `tip-line${kind ? '' : ' tip-line-plain'}` }, kind ? art(kind) : null, h('span', null, text)))),
        ok);
      ctx.root.append(card);
      ctx.root.classList.add('has-tip');
      if (!reduced()) {
        card.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1)' });
        [...card.querySelectorAll('.tip-line')].forEach((l, i) => l.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 280, delay: 120 + i * 90, easing: 'ease-out', fill: 'backwards' }));
      }
      ok.focus({ preventScroll: true });
      ok.addEventListener('click', async (e) => {
        e.stopPropagation();
        ctx.root.classList.remove('has-tip');
        if (!reduced()) await card.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished;
        card.remove();
        resolve();
      }, { once: true });
    });

  // ------------------------------------------------------------ round 3: motion

  const ripple = (stage) => {
    if (reduced()) return;
    const r = h('span', { class: 'ripple' });
    stage.append(r);
    r.animate([{ transform: 'translate(-50%,-50%) scale(0.2)', opacity: 0.55 }, { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }], { duration: 600, easing: 'cubic-bezier(.2,.7,.3,1)' }).finished.then(() => r.remove());
  };

  /** How a round arrives: colour pours in, the ring sweeps round, chips rise. */
  const ENTER_MS = 420;
  const enter = (ctx) => {
    const root = ctx.root;
    const goal = root.querySelector('.stage-match .goal');
    if (goal) goal.animate([{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], { duration: ENTER_MS, easing: 'cubic-bezier(.3,.7,.2,1)' });
    const segs = [...root.querySelectorAll('.ring-segs > *')];
    if (segs.length) {
      // Sweep clockwise from 12 o'clock: hue falls clockwise, so order by
      // distance clockwise from the top hue.
      const order = (el, i) => ((D.topHue - (i * D.ring.step + D.ring.step / 2)) % 360 + 360) % 360;
      segs.forEach((seg, i) => {
        const op = Number(seg.dataset.op);
        seg.animate([{ opacity: 0 }, { opacity: op }], { duration: 200, delay: (order(seg, i) / 360) * 360, easing: 'ease-out', fill: 'backwards' });
      });
      const shape = root.querySelector('.shape');
      if (shape) {
        // Perimeter from the points: getTotalLength throws before the frame
        // is in the document.
        const pts = shape.getAttribute('points').trim().split(/\s+/).map((p) => p.split(',').map(Number));
        const len = pts.reduce((sum, p, i) => {
          const q = pts[(i + 1) % pts.length];
          return sum + Math.hypot(q[0] - p[0], q[1] - p[1]);
        }, 0);
        shape.style.strokeDasharray = `${len}`;
        shape.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 380, delay: 260, easing: 'ease-in-out', fill: 'backwards' }).finished.then(() => {
          shape.style.strokeDasharray = '';
        });
      }
      root.querySelectorAll('.dots > *').forEach((d, i) => d.animate([{ scale: 0 }, { scale: 1.25, offset: 0.7 }, { scale: 1 }], { duration: 320, delay: 420 + i * 60, easing: 'ease-out', fill: 'backwards' }));
    }
    root.querySelectorAll('.chip').forEach((c, i) => c.animate([{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { duration: 300, delay: 80 + i * 50, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }));
    const label = root.querySelector('.stage-label');
    if (label) label.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 120, fill: 'backwards' });
  };

  // ------------------------------------------------------------ round 3: start

  /**
   * The start screen: the name and a handful of the wheel's colours floating
   * round it. They are ring colours, never today's answers.
   */
  const BLOB_SIZES = [22, 12, 18, 30, 14, 20, 10, 26, 16, 24, 12, 20, 15, 28];
  const renderStartPlayful = (ctx) => {
    const st = D.start;
    const n = BLOB_SIZES.length;
    const blobs = BLOB_SIZES.map((size, i) => {
      // Evenly round an ellipse, alternating in and out, so no two touch and
      // none sits on the name.
      const a = (i / n) * Math.PI * 2 + (i % 2) * 0.12;
      const rx = i % 2 ? 42 : 36;
      const ry = i % 2 ? 40 : 34;
      const x = 50 + rx * Math.cos(a);
      const y = 46 + ry * Math.sin(a);
      return h('span', { class: 'blob', style: `--c:${ringHex(D.topHue - (i * 360) / n)};left:${x}%;top:${y}%;width:${size}px;height:${size}px`, 'data-x': x, 'data-y': y });
    });
    const word = h('h1', { class: 'hello-word', 'aria-label': D.game }, [...D.game].map((ch) => h('span', { 'aria-hidden': 'true' }, ch)));
    const meta = h('p', { class: 'hello-meta' }, `Plate № ${st.plate} · ${st.dateLabel}`);
    const stage = h('section', { class: 'stage stage-hello' }, h('div', { class: 'blobs' }, blobs), word, meta);
    const play = h('button', { class: 'play', type: 'button', on: { click: async (e) => {
      if (ctx.busy) return;
      ctx.busy = true;
      press(e);
      if (!reduced()) {
        // The colours gather into the name, then the first round arrives.
        await Promise.all(blobs.map((b, i) => b.animate([{ left: `${b.dataset.x}%`, top: `${b.dataset.y}%`, scale: 1 }, { left: '50%', top: '46%', scale: 0 }], { duration: 380, delay: i * 18, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'forwards' }).finished));
      }
      ctx.frame = 'match';
      ctx.round = 0;
      render(ctx);
    } } }, 'Play');
    const how = LOOK.tips
      ? h('button', { class: 'how', type: 'button', on: { click: (e) => {
          if (ctx.busy) return;
          press(e);
          tip(ctx, TIPS.intro);
        } } }, 'How to play')
      : null;
    const tray = h('section', { class: 'tray tray-start' }, play, h('span', { class: 'played' }, st.played), how);
    requestAnimationFrame(() => {
      if (reduced()) return;
      blobs.forEach((b, i) => {
        b.animate([{ left: '50%', top: '46%', scale: 0 }, { left: `${b.dataset.x}%`, top: `${b.dataset.y}%`, scale: 1 }], { duration: 700, delay: 60 + i * 45, easing: 'cubic-bezier(.2,1.5,.4,1)', fill: 'backwards' });
        // A slow drift each, all out of step, so the group never repeats.
        const dx = ((i * 5) % 9) - 4;
        const dy = ((i * 7) % 11) - 5;
        b.animate([{ translate: '0 0' }, { translate: `${dx}px ${dy}px` }], { duration: 2400 + ((i * 431) % 1900), delay: (i * 173) % 900, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' });
        if (i % 3 === 0) b.animate([{ scale: 1 }, { scale: 1.14 }], { duration: 1800 + i * 90, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out', composite: 'add' });
      });
      [...word.children].forEach((l, i) => l.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 240 + i * 55, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }));
      meta.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 700, fill: 'backwards' });
      play.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 800, easing: 'ease-out', fill: 'backwards' });
    });
    return [
      h('header', { class: 'hd hd-start' }, h('span', { class: 'hd-gap' }), ...controls(ctx)),
      h('main', { class: 'body' }, stage, tray),
    ];
  };

  // ------------------------------------------------------------ leaderboard

  /**
   * Today, this week, all time (PLAN §9.12). Avatars are the Reddit avatar
   * in the real board; here a disc with the initial stands in, which is also
   * the fallback for users without one.
   */
  const avatar = (name, colour) => h('span', { class: 'lb-av', style: `--c:${colour}`, 'aria-hidden': 'true' }, name.charAt(0).toUpperCase());

  const streakMark = (n) => h('span', { class: 'lb-streak' }, `${n}-day streak`);

  const renderBoard = (ctx) => {
    const B = D.board;
    const tabKey = ctx.tab || 'today';
    const keys = Object.keys(B.tabs);
    const list = h('ol', { class: 'lb-list' });
    const caption = h('p', { class: 'lb-caption' });
    const fastest = h('p', { class: 'lb-fastest' });
    const you = h('div', { class: 'lb-you' });
    const thumb = h('span', { class: 'lb-thumb', 'aria-hidden': 'true' });
    const tabs = h('div', { class: 'lb-tabs', role: 'tablist', style: `--n:${keys.length}` }, thumb,
      keys.map((k) => h('button', { class: 'lb-tab', type: 'button', role: 'tab', 'data-k': k, on: { click: () => show(k, true) } }, B.tabs[k].label)));

    const row = (r) =>
      h('li', { class: `lb-row${r.rank <= 3 ? ' lb-top' : ''}` },
        h('span', { class: 'lb-rank' }, String(r.rank)),
        avatar(r.name, r.colour),
        h('span', { class: 'lb-who' }, h('span', { class: 'lb-name' }, `u/${r.name}`), streakMark(r.streak)),
        h('span', { class: 'lb-score' }, h('span', { class: 'lb-points' }, fmt(r.score)), h('span', { class: 'lb-sub' }, r.sub)));

    const show = (k, animate) => {
      ctx.tab = k;
      const t = B.tabs[k];
      const i = keys.indexOf(k);
      thumb.style.transform = `translateX(${i * 100}%)`;
      for (const b of tabs.querySelectorAll('.lb-tab')) b.setAttribute('aria-selected', String(b.dataset.k === k));
      caption.textContent = t.caption;
      fastest.textContent = t.fastest || '';
      fastest.hidden = !t.fastest;
      list.replaceChildren(...t.rows.map(row));
      you.replaceChildren(
        h('span', { class: 'lb-rank' }, ''),
        avatar('you', D.result.featured),
        h('span', { class: 'lb-who' }, h('span', { class: 'lb-name' }, 'You'), h('span', { class: 'lb-place' }, t.you.place)),
        h('span', { class: 'lb-score' }, h('span', { class: 'lb-points' }, fmt(t.you.score)), h('span', { class: 'lb-sub' }, t.you.sub)));
      if (animate && LOOK.motion && !reduced()) {
        [...list.children].forEach((li, j) => li.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 260, delay: j * 30, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }));
        you.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 260 });
      }
    };
    show(tabKey, false);
    requestAnimationFrame(() => {
      if (!LOOK.motion || reduced()) return;
      [...list.children].forEach((li, j) => li.animate([{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { duration: 320, delay: 60 + j * 40, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }));
      you.animate([{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { duration: 320, delay: 200, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' });
    });

    const close = h('button', { class: 'hd-btn', type: 'button', 'aria-label': 'Close leaderboard', on: { click: async (e) => {
      press(e);
      await wait(140);
      ctx.frame = 'result';
      render(ctx);
    } } }, icon('close'));
    const content = [tabs, h('div', { class: 'lb-head' }, caption, fastest), list, you];
    if (ctx.w >= 600) {
      // Wide: the board takes the result card's half; Share, Name and the
      // Leaderboard link stay on the right.
      const panel = h('section', { class: 'stage lb-panel' },
        h('div', { class: 'lb-panel-head' }, h('span', { class: 'lb-title' }, 'Leaderboard'), close),
        h('div', { class: 'lb' }, ...content));
      if (LOOK.motion && !reduced()) requestAnimationFrame(() => panel.animate([{ opacity: 0, translate: '-12px 0' }, { opacity: 1, translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1)' }));
      return renderResult(ctx, panel);
    }
    return [
      h('header', { class: 'hd hd-board' }, h('span', { class: 'lb-title' }, 'Leaderboard'), h('span', { class: 'hd-gap' }), close),
      h('main', { class: 'lb' }, ...content),
    ];
  };

  // ------------------------------------------------------------ naming

  /**
   * Name today's colour (PLAN §2.7, §9.13). The sheet shows the colour at
   * size and the leading names; "Suggest a name" opens Reddit's own form
   * (`showForm`), drawn here as a stand-in. Submitting posts a comment as
   * the player; votes happen on the comments.
   */
  const NAME_RE = /^[A-Za-z][A-Za-z' -]*[A-Za-z]$/;
  const checkName = (raw, taken) => {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 24) return { error: 'Use 2 to 24 letters.' };
    if (!NAME_RE.test(name)) return { error: 'Letters, spaces, hyphens and apostrophes only.' };
    if (name.split(' ').length > 3) return { error: 'Three words at most.' };
    if (taken.some((t) => t.toLowerCase() === name.toLowerCase())) return { error: 'Already suggested. Upvote it in the comments instead.' };
    return { name };
  };

  const renderName = (ctx) => {
    const N = D.naming;
    const mine = ctx.myName || null;
    const leading = [...N.leading];
    const rows = h('ol', { class: 'nm-list' },
      (mine ? [{ name: mine, by: 'you', votes: 1, mine: true }, ...leading] : leading).map((r, i) =>
        h('li', { class: `nm-row${r.mine ? ' nm-mine' : ''}` },
          h('span', { class: 'nm-rank' }, r.mine ? '' : String(i + (mine ? 0 : 1))),
          h('span', { class: 'nm-who' }, h('span', { class: 'nm-name' }, r.name), h('span', { class: 'nm-by' }, r.mine ? 'Your name · posted as a comment' : `u/${r.by}`)),
          h('span', { class: 'nm-votes' }, `${r.votes} ${r.votes === 1 ? 'vote' : 'votes'}`))));
    const suggest = h('button', { class: 'act act-primary nm-go', type: 'button', disabled: mine ? true : undefined, on: { click: (e) => {
      press(e);
      openForm(ctx, leading.map((l) => l.name));
    } } }, mine ? 'One name per plate' : 'Suggest a name');
    const close = h('button', { class: 'hd-btn', type: 'button', 'aria-label': 'Close', on: { click: async (e) => {
      press(e);
      await wait(140);
      ctx.frame = 'result';
      render(ctx);
    } } }, icon('close'));
    const swatch = h('div', { class: 'nm-swatch', style: `--c:${N.hex}` }, h('span', { class: 'nm-hex' }, N.hex));
    requestAnimationFrame(() => {
      if (!LOOK.motion || reduced()) return;
      swatch.animate([{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], { duration: 420, easing: 'cubic-bezier(.3,.7,.2,1)' });
      [...rows.children].forEach((li, j) => li.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 300, delay: 160 + j * 50, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }));
    });
    return [
      h('header', { class: 'hd hd-board' }, h('span', { class: 'lb-title' }, 'Name this colour'), h('span', { class: 'hd-gap' }), close),
      h('main', { class: 'nm' },
        swatch,
        h('p', { class: 'nm-lede' }, `The colour of Plate № ${N.plate}'s finale. Suggest a name; the most upvoted one is crowned at the next plate and comes back in later matches.`),
        h('p', { class: 'nm-head' }, h('span', null, 'Leading names'), h('span', { class: 'nm-closes' }, N.closes)),
        rows,
        suggest),
    ];
  };

  /** Stand-in for Reddit's native form: it can't be styled in the real app. */
  const openForm = (ctx, taken) => {
    const input = h('input', { class: 'nf-input', id: `nf-${Math.random().toString(36).slice(2)}`, type: 'text', maxlength: '24', autocomplete: 'off', value: D.naming.suggestion });
    const err = h('p', { class: 'nf-error', role: 'alert' });
    const scrim = h('div', { class: 'nf-scrim' });
    const done = () => {
      scrim.remove();
    };
    const submit = h('button', { class: 'nf-submit', type: 'submit' }, 'Comment as u/you');
    const form = h('form', { class: 'nf', on: { submit: async (e) => {
      e.preventDefault();
      const r = checkName(input.value, taken);
      if (r.error) {
        err.textContent = r.error;
        return;
      }
      done();
      ctx.myName = r.name;
      render(ctx);
    } } },
      h('p', { class: 'nf-kicker' }, 'Reddit form (native, shown by showForm)'),
      h('p', { class: 'nf-title' }, `Name Plate № ${D.naming.plate}'s colour`),
      h('label', { class: 'nf-label', for: input.id }, 'Your name for it'),
      input,
      h('p', { class: 'nf-help' }, '2–24 letters, up to three words. Posted as a comment from your account.'),
      err,
      h('div', { class: 'nf-actions' }, h('button', { class: 'nf-cancel', type: 'button', on: { click: done } }, 'Cancel'), submit));
    scrim.append(form);
    ctx.root.append(scrim);
    if (!reduced()) form.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    input.focus({ preventScroll: true });
  };

  const RENDER = { start: LOOK.playfulStart ? renderStartPlayful : renderStart, match: renderMatch, harmony: renderHarmony, result: renderResult, board: renderBoard, name: renderName };

  const render = (ctx) => {
    ctx.busy = false;
    ctx.hd = null;
    ctx.root.classList.remove('is-feedback', 'is-held');
    ctx.root.dataset.frame = ctx.frame;
    ctx.root.replaceChildren(...RENDER[ctx.frame](ctx));
    ctx.clockStart = performance.now();
    if (LOOK.motion && !reduced() && (ctx.frame === 'match' || ctx.frame === 'harmony')) {
      enter(ctx);
      // The round clock starts once the round is fully drawn (PLAN §2.6).
      ctx.clockStart += ENTER_MS;
    }
  };

  const live = new Set();

  /** Mounts one frame. `theme` is 'light', 'dark' or null (follow the page). */
  const mount = ({ frame, size, theme }) => {
    const sz = SIZES[size];
    const root = h('div', {
      class: 'frame',
      'data-cand': CAND,
      'data-mode': sz.mode,
      'data-size': size,
      'data-theme': theme || undefined,
      style: `width:${sz.w}px;height:${sz.h}px`,
    });
    const ctx = { root, frame, w: sz.w, h: sz.h, mode: sz.mode, round: 0, busy: false, hd: null, seen: {} };
    render(ctx);
    live.add(ctx);
    return root;
  };

  // The run clock counts up while a round waits for a pick, and stops during
  // feedback (PLAN §5.2).
  setInterval(() => {
    for (const ctx of live) {
      if (!ctx.root.isConnected) {
        live.delete(ctx);
        continue;
      }
      if (ctx.busy || !ctx.hd || (ctx.frame !== 'match' && ctx.frame !== 'harmony')) continue;
      const [m, sec] = ctx.hd.st.clock.split(':').map(Number);
      const t = m * 60 + sec + Math.floor((performance.now() - ctx.clockStart) / 1000);
      ctx.hd.clock.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    }
  }, 250);

  window.CuloriFrames = {
    SIZES,
    FRAMES,
    mount,
    setHold: (v) => {
      hold = v;
    },
  };
})();
