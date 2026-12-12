// Dashboard hero: a grid of 2D squares that slowly fade in and out,
// lime to transparent, thinning and shrinking toward the bottom edge so
// the grid breaks up into the page instead of ending in a hard fade.
//
// On top of the slow breathing it reacts:
//   boot     on a fresh visit a diagonal wave powers the grid on
//   pointer  squares near the cursor light up and swell
//   press    a press anywhere over the grid sends out a shockwave
//   glint    every few seconds a band of light sweeps across
// It draws at a calm 20 fps while idle and at full rate only while one of
// those is playing. With reduced motion it draws one still frame.

const CELL = 28;
const HEIGHT = 240;
const IDLE_MS = 80;
const ACTIVE_MS = 16;
const GLOW_RADIUS = 130;
const WAVE_SPEED = 0.55; // px per ms
const WAVE_LIFE = 1300;
const BOOT_SPEED = 1.5; // px per ms along the diagonal
const BOOT_BAND = 260;
const GLINT_MS = 1700;

function hash(x, y) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function mountHero(canvas, { boot = false } = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let w = 0;
  let h = 0;
  let rgb = '198,244,50';
  let lastColor = 0;
  let last = 0;

  let bootAt = boot && !reduce.matches ? performance.now() : 0;
  const pointer = { x: 0, y: 0, at: 0, inside: false };
  const waves = [];
  let glintAt = performance.now() + 2600;
  let glintStart = 0;

  const readColor = (now) => {
    if (now - lastColor < 1000 && lastColor) return;
    lastColor = now;
    const cs = getComputedStyle(canvas);
    const light = document.documentElement.dataset.theme === 'light';
    const c = (cs.getPropertyValue(light ? '--lime-text' : '--lime') || '#c6f432').trim();
    const m = /^#([0-9a-f]{6})$/i.exec(c);
    if (m) rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(',');
  };

  const size = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = r.width;
    h = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  /** Whether anything beyond the slow breathing is playing, so the loop runs at full rate. */
  const busy = (now) => bootAt || (pointer.inside && now - pointer.at < 1500) || waves.length > 0 || glintStart;

  const draw = (now) => {
    readColor(now);
    ctx.clearRect(0, 0, w, h);
    const t = now / 1000;
    const cols = Math.ceil(w / CELL);
    const rows = Math.ceil(h / CELL);

    const bootFront = bootAt ? (now - bootAt) * BOOT_SPEED : Infinity;
    if (bootAt && bootFront > w + h * 1.4 + BOOT_BAND) bootAt = 0;
    const glow = pointer.inside ? Math.max(0, 1 - (now - pointer.at) / 1500) : 0;
    for (let k = waves.length - 1; k >= 0; k--) if (now - waves[k].at > WAVE_LIFE) waves.splice(k, 1);
    if (!glintStart && now >= glintAt) glintStart = now;
    let glintX = -Infinity;
    if (glintStart) {
      const g = (now - glintStart) / GLINT_MS;
      if (g >= 1) {
        glintStart = 0;
        glintAt = now + 7000 + Math.random() * 6000;
      } else glintX = -200 + g * (w + 400);
    }

    for (let j = 0; j < rows; j++) {
      const v = j / rows; // 0 top .. 1 bottom
      const keep = 1 - v * v; // chance a square exists at this depth
      for (let i = 0; i < cols; i++) {
        const a = hash(i, j);
        if (a > keep) continue;
        const cx = i * CELL + CELL / 2;
        const cy = j * CELL + CELL / 2;

        // Boot: squares stay dark until the diagonal front reaches them, flare, then settle.
        let boost = 0;
        if (bootAt) {
          const behind = bootFront - (cx + cy * 1.4);
          if (behind < 0) continue;
          if (behind < BOOT_BAND) boost += (1 - behind / BOOT_BAND) ** 2 * 0.75;
        }
        if (glow) {
          const d = Math.hypot(cx - pointer.x, cy - pointer.y);
          if (d < GLOW_RADIUS) boost += (1 - d / GLOW_RADIUS) ** 2 * 0.5 * glow;
        }
        for (const ring of waves) {
          const age = now - ring.at;
          const off = Math.abs(Math.hypot(cx - ring.x, cy - ring.y) - age * WAVE_SPEED);
          if (off < 34) boost += (1 - off / 34) * 0.7 * (1 - age / WAVE_LIFE);
        }
        if (glintStart) {
          const off = Math.abs(cx - glintX - cy * 0.6);
          if (off < 70) boost += (1 - off / 70) ** 2 * 0.32;
        }

        const b = hash(j + 91, i + 17);
        // slow, per-square breathing: ~12-30s cycles
        const breath = 0.5 + 0.5 * Math.sin(t * (0.2 + b * 0.3) + a * 40);
        const alpha = Math.min(0.85, breath * breath * 0.2 * (1 - v * 0.7) + boost * (1 - v * 0.5));
        if (alpha < 0.012) continue;
        const s = (CELL - 6) * (1 - v * 0.45) * (1 + Math.min(boost, 0.6) * 0.35);
        ctx.fillStyle = `rgba(${rgb},${alpha.toFixed(3)})`;
        ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
      }
    }
  };

  const listen = new AbortController();
  const local = (event) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: event.clientX - r.left,
      y: event.clientY - r.top,
      inside: event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom,
    };
  };

  // Scrolled out of sight, the hero skips drawing until it comes back.
  let visible = true;
  const seen = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
  });
  seen.observe(canvas);
  const loop = (now) => {
    if (!canvas.isConnected) {
      listen.abort();
      seen.disconnect();
      return;
    }
    if (visible && !document.hidden && now - last >= (busy(now) ? ACTIVE_MS : IDLE_MS)) {
      last = now;
      draw(now);
    }
    if (!reduce.matches) requestAnimationFrame(loop);
  };

  size();
  const ro = new ResizeObserver(() => {
    if (!canvas.isConnected) return ro.disconnect();
    size();
    if (reduce.matches) draw(performance.now());
  });
  ro.observe(canvas);
  if (reduce.matches) {
    seen.disconnect();
    draw(2000);
    return;
  }
  // The hero sits under the page, so it listens on the window and only reacts inside its own box.
  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      const p = local(event);
      pointer.inside = p.inside;
      if (!p.inside) return;
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.at = performance.now();
    },
    { passive: true, signal: listen.signal }
  );
  window.addEventListener(
    'pointerdown',
    (event) => {
      const p = local(event);
      if (!p.inside || waves.length > 4) return;
      waves.push({ x: p.x, y: p.y, at: performance.now() });
    },
    { passive: true, signal: listen.signal }
  );
  requestAnimationFrame(loop);
}

export const HERO_HEIGHT = HEIGHT;
