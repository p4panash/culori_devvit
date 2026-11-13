// Candidate page: every frame at every size, or one frame alone when the hash
// names it (#match-390x844-dark), which is what the comparison page embeds.
(() => {
  'use strict';
  const F = window.CuloriFrames;
  const main = document.getElementById('frames');
  const store = {
    get: (k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch {
        /* per-viewer convenience only */
      }
    },
  };

  /** Scales a frame down to the width it is given, never up. */
  const tile = (frame, size, theme) => {
    const sz = F.SIZES[size];
    const outer = document.createElement('div');
    outer.className = 'tile-box';
    outer.style.maxWidth = `${sz.w}px`;
    const inner = F.mount({ frame, size, theme });
    inner.classList.add('tile-frame');
    outer.append(inner);
    const fit = () => {
      const k = Math.min(1, outer.clientWidth / sz.w);
      inner.style.transform = k < 1 ? `scale(${k})` : '';
      outer.style.height = `${sz.h * k}px`;
    };
    new ResizeObserver(fit).observe(outer);
    return outer;
  };

  const parseHash = () => {
    const m = /^#(start|match|harmony|result|board|name)-(390x512|720x512|390x844)(?:-(light|dark))?(-hold)?$/.exec(location.hash);
    return m ? { frame: m[1], size: m[2], theme: m[3] || null, hold: m[4] !== undefined } : null;
  };

  const single = (one) => {
    document.documentElement.classList.add('is-single');
    F.setHold(one.hold);
    if (one.theme) document.documentElement.dataset.theme = one.theme;
    else delete document.documentElement.dataset.theme;
    main.replaceChildren(tile(one.frame, one.size, one.theme));
  };

  const themeBtns = [...document.querySelectorAll('[data-set-theme]')];
  const holdBox = document.getElementById('hold');

  const all = (mode) => {
    document.documentElement.classList.remove('is-single');
    if (mode === 'light' || mode === 'dark') document.documentElement.dataset.theme = mode;
    else delete document.documentElement.dataset.theme;
    for (const b of themeBtns) b.setAttribute('aria-pressed', String(b.dataset.setTheme === mode));
    const themes = mode === 'both' ? ['light', 'dark'] : [mode === 'system' ? null : mode];
    const sections = Object.entries(F.FRAMES).map(([frame, title]) => {
      const sec = document.createElement('section');
      sec.className = 'frame-row';
      const hd = document.createElement('h2');
      hd.textContent = title;
      sec.append(hd);
      const grid = document.createElement('div');
      grid.className = 'tiles';
      for (const size of Object.keys(F.SIZES)) {
        for (const theme of themes) {
          const fig = document.createElement('figure');
          fig.className = `tile tile-${size}`;
          fig.append(tile(frame, size, theme));
          const cap = document.createElement('figcaption');
          const a = document.createElement('a');
          a.href = `#${frame}-${size}${theme ? `-${theme}` : ''}`;
          a.textContent = `${F.SIZES[size].label}${theme ? ` · ${theme}` : ''}`;
          a.title = 'Open this frame alone, at full size';
          cap.append(a);
          fig.append(cap);
          grid.append(fig);
        }
      }
      sec.append(grid);
      return sec;
    });
    main.replaceChildren(...sections);
  };

  const route = () => {
    const one = parseHash();
    if (one) single(one);
    else all(store.get('culori-s1-theme') || 'system');
  };

  for (const b of themeBtns) {
    b.addEventListener('click', () => {
      store.set('culori-s1-theme', b.dataset.setTheme);
      if (location.hash) history.replaceState(null, '', location.pathname);
      all(b.dataset.setTheme);
    });
  }
  if (holdBox) {
    holdBox.addEventListener('change', () => F.setHold(holdBox.checked));
  }
  window.addEventListener('hashchange', route);
  route();
})();
