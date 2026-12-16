/* Overview page: scroll position is the clock. One real bench reading, 0 / 283 / 549 µs. */
(() => {
  const { Field, Clap, smooth, lerp, clamp, MIC_R, C, RAD, still } = Wave;
  const cv = document.querySelector('#story'), stage = document.querySelector('.stage');
  const copies = [...document.querySelectorAll('.copy')], last = copies.length - 1;
  const READ = [0, 283, 549], ANSWER = 29;
  // A clap here, 0.475 m above the board and 0.5 m out, gives those times.
  const SRC = { b: 31.2, d: 0.5, h: 0.475 };

  // Lines start only where the text column ends
  const right = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right; };
  const textEnd = () => 12 + Math.max(...[...document.querySelectorAll('.hero h1 span, .goals, .tag, .hint')].map(right));
  const layout = (w, h) => {
    if (w <= 680) return {
      cx: w * 0.6, cy: h * 0.35, R: Math.min(w * 0.135, h * 0.068), gap: 9, fade: { y: true, a: h * 0.46, b: h * 0.57 }, edge: y => smooth(50, 100, y) * (y < h * 0.58 ? 1 : 0),
      stripBox: { x0: 24, x1: w - 24, y: h * 0.53 }
    };
    return {
      cx: w * 0.7, cy: h * 0.6, R: Math.min(w * 0.085, h * 0.14), gap: 13, fade: { a: textEnd(), b: textEnd() + w * 0.12 }, edge: y => smooth(15, 110, y),
      stripBox: { x0: w * 0.5, x1: w * 0.94, y: h - 52 }
    };
  };
  const f = new Field(cv, layout);
  let src, dist, claps = [], deg = 0, aim = 0, p = 0, shown = -1, dirty = true, prev = 0, letters = [];

  // Headline letters narrow as the pressure front crosses them
  const h1 = document.querySelector('.hero h1'), words = h1.textContent.trim().split(' ');
  h1.setAttribute('aria-label', h1.textContent.trim()); h1.textContent = '';
  words.forEach((word, i) => {
    const box = document.createElement('span'); box.setAttribute('aria-hidden', 'true');
    [...word].forEach(c => { const s = document.createElement('i'); s.style.fontStyle = 'normal'; s.textContent = c; box.append(s); letters.push({ el: s }); });
    h1.append(box, i < words.length - 1 ? ' ' : '');
  });

  function measure() {
    f.resize();
    const o = f.at(SRC.b, SRC.d * f.k); src = o; dist = f.dist(o);
    letters.forEach(l => { l.el.style.fontVariationSettings = ''; const r = l.el.getBoundingClientRect(), c = cv.getBoundingClientRect(); l.x = r.left + r.width / 2; l.y = r.top - c.top + r.height / 2; });
    claps = []; dirty = true; onScroll();
  }
  function onScroll() {
    const span = stage.offsetHeight - innerHeight;
    p = clamp(-stage.getBoundingClientRect().top / span) * last; dirty = true;
    copies.forEach((c, i) => {
      const o = 1 - smooth(0.3, 0.46, Math.abs(p - i)); c.style.opacity = o;
      c.style.visibility = ''; });
  }
  const ease = (a, b, t) => lerp(a, b, smooth(0.22, 0.78, t));

  function storyState() {
    const [d1, d2, d3] = dist, far = Math.hypot(f.w, f.h) * 1.5;
    const keys = [0, 0, d1 * 0.62, d1 + 5, d2 + 5, d3 + 5, far, far];
    const i = Math.min(Math.floor(p), last - 1), r = ease(keys[i], keys[i + 1], p - i);
    const hit = dist.map(d => smooth(d - 14, d + 4, r));
    // Path length in 3D, from the radius drawn on the board plane
    const tAt = px => Math.hypot(px / f.k, SRC.h) / C * 1e6;
    const clock = clamp(tAt(Math.max(0, r - 5)) - tAt(d1), 0, READ[2]);
    const sweep = smooth(5.45, 6.0, p) , turn = smooth(6.3, 6.85, p);
    return {
      waves: r > 1 ? [{ ...src, r, a: 1, story: true }] : [{ ...src, r: 12, a: smooth(0.5, 1, p) }],
      hit, src, srcA: smooth(0.5, 0.75, p), paths: 0.9 * (1 - smooth(5.3, 5.6, p)), labels: smooth(1.2, 1.7, p) * (1 - smooth(5.3, 5.6, p)),
      times: READ, clock, strip: smooth(2.2, 2.6, p) * (1 - smooth(5.3, 5.6, p)),
      solveTimes: READ, sweep, sweepA: sweep > 0 ? lerp(1, 0.28, turn) : 0, deg: ANSWER * turn
    };
  }

  function warp() {
    const c = claps[claps.length - 1];
    for (const l of letters) {
      const u = c ? (c.r - Math.hypot(l.x - c.x, l.y - c.y)) / 60 : 9;
      const v = c && Math.abs(u) < 3 ? Math.exp(-u * u) : 0;
      if (v > 0.01 || l.on) { l.el.style.fontVariationSettings = v > 0.01 ? `"wdth" ${(125 - 63 * v).toFixed(1)}` : ''; l.on = v > 0.01; }
    }
  }
  function tick(now) {
    const dt = Math.min(0.04, (now - prev) / 1000 || 0); prev = now;
    if (p < 0.5) {
      const speed = Math.max(340, f.w * 0.36);
      for (const c of claps) { c.step(dt, speed); if (c.landed && c.heard && !c.used) { c.used = true; if (Math.abs(c.bearing) <= 80) aim = c.bearing; } }
      claps = claps.filter(c => !c.done);
      const moving = claps.length || Math.abs(aim - deg) > 0.05;
      deg += (aim - deg) * (1 - Math.exp(-dt * 9));
      const drift = !still && !document.hidden; if (drift) f.phase += dt * 0.35;
      if (moving || dirty || drift) {
        const c = claps[claps.length - 1];
        f.draw({ waves: claps, hit: c ? c.hits() : [0, 0, 0], deg: deg * (1 - smooth(0.25, 0.5, p)) }); warp(); dirty = false;
      }
    } else if (dirty) { if (claps.length) { claps = []; warp(); } aim = deg = 0; f.draw(storyState()); dirty = false; }
    requestAnimationFrame(tick);
  }

  cv.addEventListener('click', e => { if (p > 0.5) return; const r = cv.getBoundingClientRect(); claps = [new Clap(f, e.clientX - r.left, e.clientY - r.top)]; });
  addEventListener('scroll', onScroll, { passive: true });
  let w0 = innerWidth, h0 = innerHeight;
  addEventListener('resize', () => { if (innerWidth === w0 && Math.abs(innerHeight - h0) < 120) return; w0 = innerWidth; h0 = innerHeight; measure(); });
  measure(); requestAnimationFrame(tick);
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    measure();
    if (!still && p < 0.2) setTimeout(() => { if (!claps.length && p < 0.2) claps = [new Clap(f, src.x, src.y)]; }, 500);
  });
})();
