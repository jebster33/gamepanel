/* ---------------------------------------------------------------- charts */

/** Accept #rrggbb or any CSS colour and return it with an alpha channel. */
function hexAlpha(color, alpha) {
  const value = String(color).trim();
  if (value.startsWith('#') && (value.length === 7 || value.length === 4)) {
    const full =
      value.length === 4 ? `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}` : value;
    const r = parseInt(full.slice(1, 3), 16);
    const g = parseInt(full.slice(3, 5), 16);
    const b = parseInt(full.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return value;
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const TWEEN_MS = 520;
/** What each canvas showed last, so the next draw can move from it. */
const drawn = new WeakMap();

/** Where each sample sits on a canvas of this size. */
function geometry(data, width, height, options) {
  const pad = options.pad ?? 4;
  const padRight = options.padRight ?? pad;
  const max = options.max ?? Math.max(...data, 1) * 1.15;
  const min = options.min ?? 0;
  const span = max - min || 1;
  const stepX = (width - pad - padRight) / (data.length - 1);
  return {
    stepX,
    x: (i) => pad + i * stepX,
    y: (v) => height - pad - ((v - min) / span) * (height - pad * 2),
  };
}

/**
 * Where each new point starts when the chart animates. A series that moved
 * on by one sample slides left a step; one that grew by a sample stretches
 * out to it; anything else morphs from the old values.
 */
function startPoints(prev, data, geo, prevGeo) {
  const n = data.length;
  if (prev.length === n && prev.every((v, i) => v === data[i])) return null;
  if (prev.length === n && prev[1] === data[0] && prev[n - 1] === data[n - 2]) {
    return data.map((v, i) => [geo.x(i + 1), i < n - 1 ? prevGeo.y(v) : geo.y(v)]);
  }
  if (prev.length === n - 1 && prev[0] === data[0] && prev[n - 2] === data[n - 2]) {
    return data.map((v, i) => (i < n - 1 ? [prevGeo.x(i), prevGeo.y(v)] : [prevGeo.x(n - 2), prevGeo.y(data[n - 2])]));
  }
  return data.map((v, i) => [geo.x(i), prevGeo.y(prev[Math.min(i, prev.length - 1)])]);
}

function paint(ctx, points, width, height, options) {
  ctx.clearRect(0, 0, width, height);
  const color = options.color || '#4ade80';

  // grid
  if (options.grid !== false) {
    ctx.strokeStyle = 'rgba(148,163,184,.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (height / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  const path = new Path2D();
  points.forEach(([x, y], i) => {
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });

  const [lastX, lastY] = points[points.length - 1];
  const fill = new Path2D(path);
  fill.lineTo(lastX, height);
  fill.lineTo(points[0][0], height);
  fill.closePath();

  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, hexAlpha(color, 0.22));
  gradient.addColorStop(1, hexAlpha(color, 0));
  ctx.fillStyle = gradient;
  ctx.fill(fill);

  ctx.save();
  ctx.lineJoin = 'round';
  // The glow is a wide faint stroke under the line. A canvas shadow blur looks
  // the same but costs far more, and these redraw every frame while they move.
  if (options.glow) {
    ctx.strokeStyle = hexAlpha(color, 0.16);
    ctx.lineWidth = 6;
    ctx.stroke(path);
    ctx.strokeStyle = hexAlpha(color, 0.28);
    ctx.lineWidth = 3;
    ctx.stroke(path);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.restore();

  // The newest sample gets a lit dot; its pulse ring is CSS (.chart-head), placed through two variables.
  if (options.head) {
    ctx.save();
    ctx.fillStyle = hexAlpha(color, 0.25);
    ctx.beginPath();
    ctx.arc(lastX, lastY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(lastX, lastY, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const host = ctx.canvas.parentElement;
    host?.style.setProperty('--hx', `${lastX.toFixed(1)}px`);
    host?.style.setProperty('--hb', `${(height - lastY).toFixed(1)}px`);
  }
}

/**
 * Draw a line chart of `series` into `canvas`.
 *
 * Options: color, max, min, pad, padRight, grid (default true), and
 *   animate  move from what this canvas showed last instead of jumping
 *   glow     a soft glow under the line
 *   head     a lit dot on the newest sample (plus --hx/--hb on the parent)
 */
export function drawChart(canvas, series, options = {}) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 300;
  const height = canvas.clientHeight || 120;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const data = series.filter((n) => Number.isFinite(n));
  const before = drawn.get(canvas);
  if (before?.frame) cancelAnimationFrame(before.frame);
  const entry = { data, width, height, frame: 0 };
  drawn.set(canvas, entry);

  if (data.length < 2) {
    ctx.fillStyle = 'rgba(148,163,184,.35)';
    ctx.font = '12px system-ui';
    ctx.fillText('Collecting data…', 10, height / 2);
    return;
  }

  const geo = geometry(data, width, height, options);
  const target = data.map((v, i) => [geo.x(i), geo.y(v)]);
  const prev = before?.data;
  const tween =
    options.animate && !reducedMotion && !document.hidden && prev?.length >= 2 && before.width === width && before.height === height
      ? startPoints(prev, data, geo, geometry(prev, width, height, options))
      : null;
  if (!tween) {
    paint(ctx, target, width, height, options);
    return;
  }

  const started = performance.now();
  const frame = (now) => {
    const p = Math.min(1, (now - started) / TWEEN_MS);
    const e = 1 - (1 - p) ** 3;
    paint(ctx, target.map(([x, y], i) => [tween[i][0] + (x - tween[i][0]) * e, tween[i][1] + (y - tween[i][1]) * e]), width, height, options);
    entry.frame = p < 1 && canvas.isConnected ? requestAnimationFrame(frame) : 0;
  };
  frame(started);
  // A throttled tab may never run the frames: land on the real values regardless.
  setTimeout(() => {
    if (!entry.frame || drawn.get(canvas) !== entry) return;
    cancelAnimationFrame(entry.frame);
    entry.frame = 0;
    paint(ctx, target, width, height, options);
  }, TWEEN_MS + 300);
}
