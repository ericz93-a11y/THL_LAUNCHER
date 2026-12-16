/* Small explanatory figures, plus the photo and video slots. */
(() => {
  const { COL, INK, PAPER } = Wave, DIM = '#5c5c5c';
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (host, w, h, inner, label) => {
    const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', `0 0 ${w} ${h}`);
    s.setAttribute('role', 'img'); s.setAttribute('aria-label', label); s.innerHTML = inner; host.prepend(s);
  };
  const $ = q => document.querySelector(q);

  /* Photos and videos: put media/NAME.mp4 (or .jpg, .png ...) in the folder and it appears here. */
  const TYPES = ['mp4', 'jpg', 'jpeg', 'png'];
  document.querySelectorAll('[data-media]').forEach(fig => {
    const name = fig.dataset.media, types = name === 'final-demo' ? ['mp4'] : TYPES, text = fig.querySelector('figcaption').textContent;
    const attempt = i => {
      if (i >= types.length) return;
      const video = i < 1, el = document.createElement(video ? 'video' : 'img');
      const show = () => fig.querySelector('.slot')?.replaceWith(el);
      if (video) { el.controls = true; el.playsInline = true; el.preload = 'metadata'; el.setAttribute('aria-label', text); el.onloadedmetadata = show; }
      else { el.alt = text; el.onload = show; }
      el.onerror = () => attempt(i + 1);
      el.src = `media/${name}.${types[i]}`;
    };
    attempt(0);
  });

  /* Bench readings on one shared time axis */
  document.querySelectorAll('.reading').forEach(row => {
    const t = row.dataset.t.split(',').map(Number), narrow = row.querySelector('.fig').clientWidth < 520;
    const W = narrow ? 360 : 700, pad = 14, x = v => pad + v / 900 * (W - pad * 2 - 10), y = 62;
    const order = t.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    let s = `<line x1="${x(0)}" x2="${x(900)}" y1="${y}" y2="${y}" stroke="${INK}" stroke-width="1.5"/>
      <line x1="${x(770)}" x2="${x(770)}" y1="${y - 22}" y2="${y + 22}" stroke="${INK}" stroke-width="1.5" stroke-dasharray="3 4"/>
      <text x="${x(770)}" y="${y + 42}" text-anchor="middle" font-size="15">limit, 770 µs</text>`;
    order.forEach(([v, i], k) => {
      const crowd = k && v - order[k - 1][0] < (narrow ? 215 : 160);
      s += `<circle cx="${x(v)}" cy="${y}" r="11" fill="${COL[i]}" stroke="${PAPER}" stroke-width="3"/><text x="${k ? x(v) : x(0) - 11}" y="${crowd ? y - 40 : y - 20}" text-anchor="${k ? 'middle' : 'start'}" font-size="16" font-weight="650">Mic ${i + 1}, ${v}${narrow ? '' : ' µs'}</text>`;
    });
    svg(row.querySelector('.fig'), W, 110, s, `Mic 1 at ${t[0]}, mic 2 at ${t[1]} and mic 3 at ${t[2]} microseconds`);
  });

  if ($('#picofig')) {
    const W = $('#picofig').clientWidth < 520 ? 440 : 640, x = v => 2 + v / 770 * (W - 4);
    svg($('#picofig'), W, 250, `
      <text x="2" y="22" font-size="17" font-weight="650">Longest gap between two mics, 770 µs</text>
      <line x1="${x(0)}" x2="${x(770)}" y1="44" y2="44" stroke="${INK}" stroke-width="12"/>
      <text x="2" y="104" font-size="17" font-weight="650">Interrupt, 15 to 100 µs late</text>
      <line x1="${x(0)}" x2="${x(770)}" y1="126" y2="126" stroke="${DIM}" stroke-width="1.5"/>
      <rect x="${x(15)}" y="120" width="${x(100) - x(15)}" height="12" fill="${COL[0]}"/>
      <text x="2" y="186" font-size="17" font-weight="650">Our loop, 0.40 µs per check</text>
      <line x1="${x(0)}" x2="${x(770)}" y1="208" y2="208" stroke="${DIM}" stroke-width="1.5"/>
      <rect x="${x(0)}" y="199" width="1" height="18" fill="${INK}"/>`, 'Timing error of an interrupt, 15 to 100 microseconds, against 0.40 for our loop and a 770 microsecond window');
  }

  if ($('#basefig')) {
    const S = 34, cx = 320, cy = 285, P = [[0, 6], [-5.196, 3], [-5.196, -3], [0, -6], [5.196, -3], [5.196, 3]];
    const X = p => cx + p[0] * S, Y = p => cy - p[1] * S, use = { 0: 0, 2: 1, 4: 2 };
    let s = `<polygon points="${P.map(p => `${cx + p[0] * S * 1.22},${cy - p[1] * S * 1.22}`).join(' ')}" fill="none" stroke="${INK}" stroke-width="2"/>
      <polygon points="${[0, 2, 4].map(i => `${X(P[i])},${Y(P[i])}`).join(' ')}" fill="none" stroke="${INK}" stroke-width="1" stroke-dasharray="3 5"/>
      <line x1="${cx}" y1="${cy}" x2="${X(P[0])}" y2="${Y(P[0])}" stroke="${INK}"/>
      <circle cx="${cx}" cy="${cy}" r="26" fill="${INK}"/>
      <text x="${cx + 12}" y="${cy - 52}" font-size="17">6.000 in</text>
      <text x="${cx}" y="${cy + 3 * S + 28}" font-size="17" text-anchor="middle">10.39 in between mics</text>`;
    P.forEach((p, i) => {
      const on = i in use, side = i === 0 || i === 3 ? 0 : p[0] < 0 ? 1 : -1;
      s += `<circle cx="${X(p)}" cy="${Y(p)}" r="13" fill="${on ? INK : PAPER}" stroke="${INK}" stroke-width="2"/>`;
      if (on) s += i === 0 ? `<text x="${X(p) + 22}" y="${Y(p) + 6}" font-size="17" font-weight="650">Mic 1</text>`
        : `<text x="${X(p)}" y="${Y(p) - 24}" font-size="17" font-weight="650" text-anchor="middle">Mic ${use[i] + 1}</text>`;
    });
    svg($('#basefig'), 460, 516, `<g transform="translate(-90 -27)">${s}</g>`, 'Hexagon base with six mic holes six inches from the center, three in use');
  }

  const fit = c => { const r = c.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2), g = c.getContext('2d'); c.width = r.width * d; c.height = r.height * d; g.setTransform(d, 0, 0, d, 0, 0); g.font = '600 15px Archivo, sans-serif'; return { g, w: r.width, h: r.height }; };
  const redraw = [];

  if ($('#micfig')) {
    const cv = $('#micfig canvas'), sl = $('#sens'), out = $('#sensout');
    const peaks = [[200, 45, 0.5], [380, 50, -0.62], [550, 50, 0.96], [730, 50, -0.7], [900, 55, 0.6], [1080, 55, -0.4], [1250, 55, 0.3]];
    const v = t => peaks.reduce((s, [m, w, a]) => s + a * Math.exp(-(((t - m) / w) ** 2)), 0) + 0.035 * Math.sin(t * 0.21) + 0.025 * Math.sin(t * 0.097 + 1);
    const draw = () => {
      const { g, w, h } = fit(cv), thr = 1.12 - sl.value / 100 * 1.12, T = 1400, mid = h * 0.4, A = h * 0.33, base = h * 0.93;
      const x = t => t / T * w; let first = null, noise = false;
      for (let t = 0; t < T; t++) if (v(t) > thr) { if (t < 100) noise = true; first ??= t; }
      g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); for (let t = 0; t <= T; t += 3) g.lineTo(x(t), mid - v(t) * A); g.stroke();
      const ty = mid - thr * A; g.setLineDash([4, 5]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, ty); g.lineTo(w, ty); g.stroke(); g.setLineDash([]);
      g.fillStyle = INK; g.textAlign = 'right'; g.fillText('Trigger level', w, ty - 8);
      const up = noise ? 0 : first;
      g.strokeStyle = COL[0]; g.lineWidth = 4; g.beginPath(); g.moveTo(0, noise ? base - 34 : base);
      if (up !== null && !noise) { g.lineTo(x(up), base); g.lineTo(x(up), base - 34); }
      g.lineTo(w, up === null ? base : base - 34); g.stroke();
      if (up !== null && !noise) { g.setLineDash([2, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x(up), base - 34); g.lineTo(x(up), ty); g.stroke(); g.setLineDash([]); g.fillStyle = COL[0]; g.beginPath(); g.arc(x(up), ty, 6, 0, 7); g.fill(); }
      g.fillStyle = INK; g.textAlign = 'left'; g.fillText('Output to the Pico', 0, base - 44);
      const msg = noise ? 'Threshold too low. Background noise keeps the output on.' : first === null ? 'Threshold too high. The clap is not detected.' : first > 400 ? 'Threshold too high. The sensor triggers on a later peak, which causes an angle error.' : 'Correct threshold. The sensor triggers on the first peak.';
      if (out.textContent !== msg) out.textContent = msg;
    };
    sl.addEventListener('input', draw); redraw.push(draw);
  }

  if ($('#servofig')) {
    const cv = $('#servofig canvas'), sl = $('#ang');
    const draw = () => {
      const { g, w, h } = fit(cv), right = +sl.value, pulse = 1510 + right * 10.67;   // left is positive in the code, and REVERSE flips it
      const L = Math.min(h * 0.62, w * 0.36), cx = w / 2, cy = h * 0.66;
      g.strokeStyle = DIM; g.lineWidth = 1.5;
      for (let a = -80; a <= 80; a += 10) { const r = a * Math.PI / 180; g.beginPath(); g.moveTo(cx + Math.sin(r) * L, cy - Math.cos(r) * L); g.lineTo(cx + Math.sin(r) * (L + 10), cy - Math.cos(r) * (L + 10)); g.stroke(); }
      g.save(); g.translate(cx, cy); g.rotate(right * Math.PI / 180); g.fillStyle = INK;
      g.beginPath(); g.arc(0, 0, 24, 0, 7); g.fill(); g.beginPath(); g.moveTo(-9, 0); g.lineTo(-5, -L + 8); g.lineTo(5, -L + 8); g.lineTo(9, 0); g.fill(); g.restore();
      const y = h - 12, x0 = w * 0.06, s = (w * 0.88) / 3000, a = x0 + 260 * s, b = a + pulse * s;
      g.strokeStyle = COL[0]; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y); g.lineTo(a, y); g.lineTo(a, y - 34); g.lineTo(b, y - 34); g.lineTo(b, y); g.lineTo(x0 + w * 0.88, y); g.stroke();
      g.fillStyle = INK; g.textAlign = 'center'; g.fillText(`${Math.round(pulse)} µs`, (a + b) / 2, y - 11);
      $('#angout').textContent = right === 0 ? 'straight ahead' : `${Math.abs(right)}° ${right < 0 ? 'left' : 'right'}`;
    };
    sl.addEventListener('input', draw); redraw.push(draw);
  }
  const all = () => redraw.forEach(d => d()); all();
  document.fonts?.ready.then(all); addEventListener('resize', all);
})();
