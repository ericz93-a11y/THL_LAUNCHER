/* Simulator on the demo page. Tap to clap, or use the slider and button. */
(() => {
  const { Field, Clap, clamp, smooth } = Wave;
  const cv = document.querySelector('#sim'), out = document.querySelector('#simout');
  const dir = document.querySelector('#dir'), dirout = document.querySelector('#dirout'), miss = document.querySelector('#miss');
  const f = new Field(cv, (w, h) => ({
    cx: w / 2, cy: h * 0.54, R: Math.min(w * 0.14, h * 0.17), gap: w < 800 ? 10 : 13, fade: { a: -w, b: 0 },
    edge: y => smooth(0, 90, y) * (1 - smooth(h - 70, h, y))
  }));
  let clap = null, deg = 0, aim = 0, prev = 0, dirty = true;
  const START = 'Ready.';
  const name = b => Math.abs(b) < 0.5 ? 'straight ahead' : `${Math.abs(Math.round(b))}° ${b > 0 ? 'left' : 'right'}`;
  const label = () => { dirout.textContent = Math.abs(dir.value) === 180 ? 'directly behind' : name(-dir.value); };
  out.textContent = START; label();
  function go(x, y) { clap = new Clap(f, x, y, miss.checked ? [2] : []); out.textContent = 'Listening…'; }
  function report(c) {
    const t = c.times.map((v, i) => c.missed.includes(i) ? "'--'" : `'${Math.round(v)}'`).join(', ');
    const b = Math.round(c.bearing);
    const reach = Math.abs(b) <= 80;
    if (c.heard && reach) aim = c.bearing;
    out.textContent = `times us: [${t}] -> ` + (!c.heard ? 'ignored, missed detection on one microphone' : reach ? `bearing ${b} deg, aiming` : `bearing ${b} deg, outside the 80 degree servo range`);
  }
  cv.addEventListener('click', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    dir.value = Math.round(Math.atan2(x - f.cx, f.cy - y) * 180 / Math.PI); label(); go(x, y);
  });
  dir.addEventListener('input', label);
  document.querySelector('#clap').addEventListener('click', () => {
    const p = f.at(-dir.value, Math.min(f.h * 0.48, f.w * 0.42)); go(p.x, p.y);
  });
  function tick(now) {
    const dt = Math.min(0.04, (now - prev) / 1000 || 0); prev = now;
    if (clap || dirty || Math.abs(aim - deg) > 0.05) {
      if (clap) { clap.step(dt, 300); if (clap.landed && !clap.told) { clap.told = true; report(clap); } }
      deg += (aim - deg) * (1 - Math.exp(-dt * 8));
      f.draw({ waves: clap ? [clap] : [], hit: clap ? clap.hits() : [0, 0, 0], times: clap ? clap.times : null, labels: 1, deg, src: clap, srcA: clap ? clap.a : 0 });
      if (clap && clap.done) clap = null; dirty = !!clap;
    }
    requestAnimationFrame(tick);
  }
  let w0 = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== w0) { w0 = innerWidth; clap = null; f.resize(); dirty = true; } });
  document.fonts?.ready.then(() => { dirty = true; });
  requestAnimationFrame(tick);
})();
