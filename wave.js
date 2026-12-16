/* The drawing engine shared by the scroll story and the simulator.
   Level lines stand in for still air. A clap raises a ridge through them as it passes.
   Geometry is the real build: mics 6.000 in from the turret axis, 120 degrees apart. */
(() => {
  const MIC_R = 0.1524;            // metres
  const C = 343;                   // speed of sound, m/s
  const RAD = Math.PI / 180;
  const MICS = [0, 120, 240];      // bearings, counter-clockwise from straight ahead
  const INK = '#f5f5f5', PAPER = '#111111', COL = ['#ffb547', '#ffb547', '#ffb547'];
  const FONT = '"Archivo","Helvetica Neue",Arial,sans-serif';
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;

  /* Same method as the Pico: for each bearing, predict the three times,
     remove the mean, and keep the bearing with the smallest squared error. */
  const FLIGHT = MIC_R / C * 1e6;
  function error(times, deg) {
    const mean = (times[0] + times[1] + times[2]) / 3;
    return MICS.reduce((s, a, i) => s + (-FLIGHT * Math.cos((deg - a) * RAD) - times[i] + mean) ** 2, 0);
  }
  function solve(times) {
    let best = 0, low = Infinity;
    const scan = (from, to, step) => { for (let b = from; b <= to; b += step) { const e = error(times, b); if (e < low) { low = e; best = b; } } };
    scan(-180, 179, 1); scan(best - 1, best + 1, 0.1);
    return Math.round(best * 10) / 10;
  }

  class Field {
    constructor(canvas, layout) {
      this.cv = canvas; this.g = canvas.getContext('2d'); this.layout = layout;
      this.resize();
    }
    resize() {
      const r = this.cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
      this.w = r.width; this.h = r.height;
      this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d);
      this.g.setTransform(d, 0, 0, d, 0, 0);
      Object.assign(this, this.layout(this.w, this.h));   // cx, cy, R, gap, fade, edge(y)
      this.k = this.R / MIC_R;                            // pixels per metre
      this.mics = MICS.map(a => this.at(a, this.R));
      this.phase ??= 0;
      this.ink = this.g.createLinearGradient(...(this.fade.y ? [0, this.fade.a, 0, this.fade.b] : [this.fade.a, 0, this.fade.b, 0]));
      this.ink.addColorStop(0, this.fade.y ? INK : INK + '00'); this.ink.addColorStop(1, this.fade.y ? INK + '00' : INK);
    }
    at(deg, r) { return { x: this.cx - Math.sin(deg * RAD) * r, y: this.cy - Math.cos(deg * RAD) * r }; }
    dist(p) { return this.mics.map(m => Math.hypot(m.x - p.x, m.y - p.y)); }

    /* s: {waves:[{x,y,r,a}], hit:[0..1 x3], deg, paths, labels, sweep, times, clock, strip} */
    draw(s) {
      const g = this.g, W = this.w, H = this.h, hit = s.hit || [0, 0, 0];
      g.clearRect(0, 0, W, H);
      const waves = (s.waves || []).filter(w => w.a > 0.01);
      this.lines(waves, hit);
      for (const w of waves) {                                     // the front itself
        if (w.r < 1) continue;
        g.globalAlpha = 0.5 * w.a; g.strokeStyle = this.ink; g.lineWidth = 1.25;
        g.beginPath(); g.arc(w.x, w.y, w.r, 0, 7); g.stroke();
      }
      g.globalAlpha = 1;
      if (s.sweep > 0) this.sweep(s);
      if (s.paths) this.mics.forEach((m, i) => {                   // how far the sound went
        if (hit[i] < 0.02) return;
        g.globalAlpha = s.paths * hit[i]; g.strokeStyle = COL[i]; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(s.src.x, s.src.y); g.lineTo(m.x, m.y); g.stroke();
      });
      g.globalAlpha = 1;
      if (s.src && s.srcA > 0) {
        g.globalAlpha = s.srcA; g.fillStyle = INK; g.beginPath(); g.arc(s.src.x, s.src.y, 7, 0, 7); g.fill();
        this.text('Clap', s.src.x + 14, s.src.y + 5, 'left', 650); g.globalAlpha = 1;
      }
      this.board(s, hit);
      if (s.strip > 0) this.strip(s);
    }
    /* One pass per line, top to bottom. Each line hides what is behind it, so ridges read as relief. */
    lines(waves, hit) {
      const g = this.g, W = this.w, STEP = 6, reach = this.R * 0.75, ph = this.phase, live = waves.length || hit.some(v => v > 0.02);
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (let y0 = this.gap; y0 < this.h + 30; y0 += this.gap) {
        const edge = this.edge(y0); if (edge < 0.02) continue;
        const base = new Path2D(), hot = [null, null, null], tint = [null, null, null];
        let px = 0, py = 0;
        for (let x = -STEP; x <= W + STEP; x += STEP) {
          let lift = 2.6 * Math.sin(x * 0.006 + ph + y0 * 0.013) + 1.8 * Math.sin(x * 0.013 - ph * 0.7 + y0 * 0.021), heat = 0, near = -1, glow = 0;
          if (live) {
            for (const w of waves) {
              const u = w.r - Math.hypot(x - w.x, y0 - w.y);
              if (u < -70 || u > 420) continue;
              const a = w.a / (1 + w.r / 1500), crest = Math.exp(-((u / 23) ** 2));
              const wake = u > 0 ? Math.sin(u / 12) * Math.exp(-u / 85) * 0.5 : 0;
              lift += (crest * 17 + wake * 12) * a; heat += (crest + Math.max(0, wake) * 0.7) * a;
            }
            this.mics.forEach((m, i) => {
              if (hit[i] < 0.02) return;
              const q = Math.hypot(m.x - x, m.y - y0) / reach; if (q > 1) return;
              const v = hit[i] * (1 - q * q); if (v > glow) { glow = v; near = i; }
            });
            lift += glow * 5;
          }
          const y = y0 - lift * edge;
          x < 0 ? base.moveTo(x, y) : base.lineTo(x, y);
          if (x >= 0) {
            if (glow > 0.12) { const p = tint[near] ??= new Path2D(); p.moveTo(px, py); p.lineTo(x, y); }
            else if (heat > 0.16) { const k = heat > 0.7 ? 2 : heat > 0.4 ? 1 : 0, p = hot[k] ??= new Path2D(); p.moveTo(px, py); p.lineTo(x, y); }
          }
          px = x; py = y;
        }
        if (live) { const under = new Path2D(base); under.lineTo(W + STEP, y0 + this.gap); under.lineTo(-STEP, y0 + this.gap); g.globalAlpha = 1; g.fillStyle = PAPER; g.fill(under); }
        g.strokeStyle = this.ink; g.globalAlpha = 0.3 * edge; g.lineWidth = 1; g.stroke(base);
        hot.forEach((p, k) => { if (p) { g.globalAlpha = [0.5, 0.78, 1][k] * edge; g.lineWidth = [1.2, 1.7, 2.3][k]; g.stroke(p); } });
        tint.forEach((p, k) => { if (p) { g.globalAlpha = edge; g.strokeStyle = COL[k]; g.lineWidth = 2; g.stroke(p); } });
      }
      g.globalAlpha = 1; g.lineCap = 'butt'; g.lineJoin = 'miter';
    }
    board(s, hit) {
      const g = this.g, R = this.R;
      g.strokeStyle = INK; g.lineWidth = 1.5;
      g.beginPath(); for (let i = 0; i < 6; i++) { const p = this.at(i * 60 , R * 1.28); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); } g.closePath(); g.stroke();
      this.mics.forEach((m, i) => {
        const r = Math.max(7, R * 0.085);
        g.beginPath(); g.arc(m.x, m.y, r + 4, 0, 7); g.fillStyle = PAPER; g.fill();
        g.beginPath(); g.arc(m.x, m.y, r * (1 + hit[i] * 0.25), 0, 7);
        g.fillStyle = PAPER; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
        if (hit[i] > 0.02) { g.globalAlpha = Math.min(1, hit[i] * 1.5); g.fillStyle = g.strokeStyle = COL[i]; g.fill(); g.stroke(); g.globalAlpha = 1; }
        if (s.labels) {
          const o = this.at(MICS[i], R * 1.28 + 10), al = i === 1 ? 'right' : i === 2 ? 'left' : 'left';
          const lx = i === 0 ? o.x + 8 : o.x + (i === 1 ? -4 : 4), ly = i === 0 ? o.y - 16 : o.y + 10;
          g.globalAlpha = s.labels;
          this.text(`Mic ${i + 1}`, lx, ly, al, 650);
          if (s.times && s.times[i] != null && hit[i] > 0.5) this.text(`${Math.round(s.times[i])} µs`, lx, ly + 19, al, 400);
          g.globalAlpha = 1;
        }
      });
      // Turret: a disc with a nose
      g.save(); g.translate(this.cx, this.cy); g.rotate(-(s.deg || 0) * RAD);
      g.fillStyle = PAPER; g.beginPath(); g.arc(0, 0, R * 0.4, 0, 7); g.fill();
      g.fillStyle = INK; g.beginPath(); g.arc(0, 0, R * 0.29, 0, 7); g.fill();
      g.beginPath(); g.moveTo(-R * 0.1, 0); g.lineTo(-R * 0.065, -R * 0.62); g.lineTo(R * 0.065, -R * 0.62); g.lineTo(R * 0.1, 0); g.fill();
      g.fillStyle = PAPER; g.beginPath(); g.arc(0, 0, R * 0.075, 0, 7); g.fill();
      g.restore();
    }
    /* Error for every bearing, drawn around the board. The dent is the answer. */
    sweep(s) {
      const g = this.g, R = this.R, t = s.solveTimes;
      if (this._key !== t.join()) { this._key = t.join(); this._e = []; for (let b = 0; b <= 360; b++) this._e.push(Math.sqrt(error(t, b - 180))); this._max = Math.max(...this._e); this._min = Math.min(...this._e); }
      const rad = i => R * (1.5 + 1.05 * (this._e[i] - this._min) / (this._max - this._min));
      const end = Math.floor(360 * clamp(s.sweep));
      g.globalAlpha = s.sweepA; g.strokeStyle = INK; g.lineCap = 'round';
      for (let i = 0; i <= end; i += 3) {
        const a = this.at(i - 180, R * 1.42), b = this.at(i - 180, rad(i));
        g.lineWidth = 1.6; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }
      const ans = solve(t);
      if (s.sweep >= 1 || end - 180 > ans) {
        const a = this.at(ans, R * 0.7), b = this.at(ans, R * 2.75);
        g.lineWidth = 4; g.strokeStyle = INK; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
        const L = this.at(ans, R * 2.75 + 16);
        this.text(`${ans.toFixed(0)}° left`, L.x - 4, L.y + 34, 'right', 700, 20);
      }
      g.lineCap = 'butt'; g.globalAlpha = 1;
    }
    /* Stopwatch: where each arrival falls inside the longest gap physics allows. */
    strip(s) {
      const g = this.g, { x0, x1, y } = this.stripBox, at = t => lerp(x0, x1, t / 800);
      g.globalAlpha = s.strip; g.strokeStyle = INK; g.lineWidth = 1.5;
      g.fillStyle = PAPER; g.fillRect(x0 - 16, y - 46, x1 - x0 + 32, 78);
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      for (let t = 0; t <= 800; t += 100) { g.beginPath(); g.moveTo(at(t), y); g.lineTo(at(t), y + 5); g.stroke(); if (t % 400 === 0) { this.text(t === 800 ? '800 µs' : String(t), at(t), y + 23, t ? (t === 800 ? 'right' : 'center') : 'left', 400, 14); g.strokeStyle = INK; g.lineWidth = 1.5; } }
      g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y); g.lineTo(at(s.clock), y); g.stroke();
      s.times.forEach((t, i) => { if (s.hit[i] < 0.5) return; g.fillStyle = COL[i]; g.beginPath(); g.arc(at(t), y, 8, 0, 7); g.fill(); });
      this.text(`${Math.round(s.clock)} µs`, x0, y - 18, 'left', 700, 22);
      g.globalAlpha = 1;
    }
    text(str, x, y, align = 'left', weight = 400, size = 16) {
      const g = this.g; g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align;
      const tw = g.measureText(str).width, tx = align === 'right' ? x - tw : align === 'center' ? x - tw / 2 : x;
      g.fillStyle = PAPER; g.fillRect(tx - 4, y - size * 0.85, tw + 8, size * 1.15);
      g.fillStyle = INK; g.fillText(str, x, y);
    }
  }

  /* A slow-motion clap in the plane of the board, used when someone taps. */
  class Clap {
    constructor(field, x, y, missed = []) {
      this.f = field; this.x = x; this.y = y; this.r = 0; this.a = 1; this.deg = null;
      this.d = field.dist(this);
      const first = Math.min(...this.d);
      this.times = this.d.map(d => (d - first) / field.k / C * 1e6);
      this.missed = missed; this.heard = missed.length === 0;
      this.bearing = solve(this.times);
      this.last = Math.max(...this.d);
    }
    step(dt, speed) {
      this.r += dt * speed;
      this.a = 1 - smooth(this.last + 60, this.last + 420, this.r);
      return this.done;
    }
    get done() { return this.r > this.last + 420; }
    get landed() { return this.r > this.last + 25; }
    hits() { return this.d.map((d, i) => this.missed.includes(i) ? 0 : smooth(d - 4, d + 22, this.r) * (1 - smooth(this.last + 260, this.last + 420, this.r))); }
  }
  /* The angle nearest to `from` that points the same way as `to`, so the turret takes the short way round */
  const turn = (from, to) => from + (((to - from) % 360) + 540) % 360 - 180;
  window.Wave = { turn, Field, Clap, solve, MIC_R, C, MICS, COL, INK, PAPER, RAD, clamp, smooth, lerp, still: matchMedia('(prefers-reduced-motion: reduce)').matches };
})();
