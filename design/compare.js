// Side-by-side: each column embeds a candidate page showing one frame
// (#frame-size-theme), scaled down to the column width.
(() => {
  'use strict';
  const SIZES = { '390x512': [390, 512], '720x512': [720, 512], '390x844': [390, 844] };
  const form = document.getElementById('controls');
  const cols = document.getElementById('cols');
  const boxes = [...cols.querySelectorAll('.col')];

  const fit = () => {
    const [w, h] = SIZES[form.elements.size.value];
    for (const col of boxes) {
      const box = col.querySelector('.box');
      const frame = box.querySelector('iframe');
      const k = Math.min(1, box.clientWidth / w);
      frame.width = String(w);
      frame.height = String(h);
      frame.style.transform = k < 1 ? `scale(${k})` : '';
      box.style.height = `${h * k}px`;
      box.style.maxWidth = `${w}px`;
    }
  };

  const update = () => {
    const f = form.elements;
    const hash = `#${f.frame.value}-${f.size.value}-${f.theme.value}${f.hold.checked ? '-hold' : ''}`;
    cols.dataset.layout = f.layout.value;
    for (const col of boxes) {
      const frame = col.querySelector('iframe');
      const src = `${col.dataset.cand}.html${hash}`;
      // Same page, new hash: the candidate page re-renders on hashchange.
      if (frame.getAttribute('src') !== src) frame.setAttribute('src', src);
    }
    fit();
  };

  form.addEventListener('change', update);
  form.addEventListener('submit', (e) => e.preventDefault());
  new ResizeObserver(fit).observe(cols);
  if (window.matchMedia('(max-width: 700px)').matches) form.elements.layout.value = 'stacked';
  update();
})();
