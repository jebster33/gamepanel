import { esc } from '../core/util.js';
import { reducedMotion } from './fx.js';

/* --------------------------------------------------------- dashboard motion

   The dashboard powers on like hardware: the hero grid sweeps on, the title
   decodes, tiles flip into place, counters spin up on rolling reels and the
   server rows slide in with their LEDs lighting one by one. After that the
   motion only explains change: a reel rolls when a number moves, a row
   sweeps in its new colour when a server changes state, a hot tile breathes
   red.

   Only transform, opacity and clip-path are animated, every effect cleans up
   after itself, and none of it runs when the person asks for reduced motion
   (the stylesheet switches off the CSS half, `canAnimate` the script half). */

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

const canAnimate = () => !reducedMotion && 'animate' in Element.prototype;

/** Run a Web Animation and drop the element once it ends (with a backstop for stalled tabs). */
function oneShot(el, keyframes, options) {
  const anim = el.animate(keyframes, options);
  const total = (options.duration || 0) + (options.delay || 0);
  let gone = false;
  const drop = () => {
    if (gone) return;
    gone = true;
    el.remove();
  };
  anim.finished?.then(drop, drop);
  setTimeout(drop, total + 500);
  return anim;
}

/* ---------------------------------------------------------------- reels */

const LOOPS = 3; // each reel holds 0-9 three times, so the boot spin can wrap past zero
const PARK = 20; // live values sit on the third copy and roll straight to the next digit
const isDigit = (ch) => ch >= '0' && ch <= '9';
const reelColumn = (pos) =>
  `<span class="odo-col"><span class="odo-strip" style="transform:translateY(-${(pos * 100) / (LOOPS * 10)}%)">${'<i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i>'.repeat(LOOPS)}</span></span>`;

/**
 * Show a whole number on rolling reels, one per digit. The real number stays
 * in the markup as (transparent) text, so it still reads, copies and keeps
 * the baseline; the reels are drawn over it.
 *
 *   boot: spin up from zero, each reel a little longer than the last
 *   from: the value this element showed before it was redrawn, so a
 *         re-render rolls on from there instead of from zero
 *
 * Returns true when the shown value changed.
 */
export function odometer(el, value, { boot = false, from } = {}) {
  if (!el) return false;
  const text = String(value);
  let ghost = el.querySelector(':scope > .odo-text');
  let reel = el.querySelector(':scope > .odo-reel');
  let before = from == null ? null : String(from);
  if (!ghost) {
    el.classList.add('odo');
    el.innerHTML = '<span class="odo-text"></span><span class="odo-reel" aria-hidden="true"></span>';
    ghost = el.firstElementChild;
    reel = el.lastElementChild;
  } else {
    if (ghost.textContent === text) return false;
    before = ghost.textContent;
  }
  ghost.textContent = text;

  const cols = [...reel.children];
  const sameShape = cols.length === text.length && cols.every((c, i) => isDigit(text[i]) === c.classList.contains('odo-col'));
  if (!sameShape) {
    // Build fresh reels parked on the old digits (right-aligned), then roll to the new ones.
    reel.innerHTML = [...text]
      .map((ch, i) => {
        if (!isDigit(ch)) return `<span class="odo-sym">${esc(ch)}</span>`;
        if (boot && canAnimate()) return reelColumn(0);
        const old = before?.[before.length - (text.length - i)];
        return reelColumn(PARK + (old && isDigit(old) ? Number(old) : 0));
      })
      .join('');
    void reel.offsetWidth; // commit the parked positions so the move below transitions
  }

  const strips = reel.querySelectorAll('.odo-strip');
  let n = 0;
  [...reel.children].forEach((col, i) => {
    if (!col.classList.contains('odo-col')) return;
    const strip = strips[n++];
    strip.style.transitionDuration = boot ? `${1100 + i * 220}ms` : '';
    strip.style.transform = `translateY(-${((PARK + Number(text[i])) * 100) / (LOOPS * 10)}%)`;
  });
  return true;
}

/* ------------------------------------------------------------- scramble */

const GLYPHS = '<>/\\[]{}#%&*+=_ABCDEFX0123456789';

/** Decode a line of text: glyph noise that settles left to right into the real words. */
export function scramble(el, { duration = 700 } = {}) {
  if (!canAnimate() || !el || document.hidden) return;
  const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.data.trim());
  if (!node) return;
  const final = node.data;
  const started = performance.now();
  let lastSwap = 0;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    node.data = final;
  };
  const tick = (now) => {
    if (done) return;
    const p = Math.min(1, (now - started) / duration);
    if (p >= 1) return finish();
    if (now - lastSwap > 38) {
      lastSwap = now;
      const settled = Math.floor(p * p * final.length);
      let out = final.slice(0, settled);
      for (let i = settled; i < final.length; i++) out += /\s/.test(final[i]) ? final[i] : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      node.data = out;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  setTimeout(finish, duration + 400);
}

/* ---------------------------------------------------------- boot sequence */

/** Light a status LED: it pops in and throws off a ring in its own colour. */
function dotPop(dot, delay = 0) {
  if (!dot) return;
  dot.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.9)', offset: 0.55 }, { transform: 'scale(1)' }], { duration: 520, delay, easing: EASE, fill: 'backwards' });
  const ring = document.createElement('i');
  ring.className = 'dot-burst';
  dot.append(ring);
  oneShot(ring, [{ transform: 'scale(0.6)', opacity: 0.9 }, { transform: 'scale(4.2)', opacity: 0 }], { duration: 800, delay: delay + 180, easing: 'cubic-bezier(0, 0, 0.2, 1)', fill: 'backwards' });
}

/** A beam of light crosses a tile as it lands. */
function scanTile(tile, delay) {
  const beam = document.createElement('i');
  beam.className = 'tile-scan';
  tile.append(beam);
  oneShot(beam, [{ transform: 'translateX(-120%) skewX(-18deg)', opacity: 1 }, { transform: 'translateX(320%) skewX(-18deg)', opacity: 0.6 }], { duration: 760, delay, easing: 'cubic-bezier(0.5, 0, 0.3, 1)', fill: 'backwards' });
  tile.animate([{ offset: 0, borderColor: 'rgba(198, 244, 50, 0.7)' }], { duration: 900, delay: delay + 120, easing: 'ease-out' });
}

/** Slide a server row in from the left and light its LED once it lands. */
function rowIn(row, delay) {
  row.animate(
    [
      { opacity: 0, transform: 'translateX(-32px)', clipPath: 'inset(0 100% 0 0)' },
      { opacity: 1, transform: 'none', clipPath: 'inset(0 0% 0 0)' },
    ],
    { duration: 640, delay, easing: EASE, fill: 'backwards' }
  );
  row.querySelector('.srv-icon')?.animate([{ transform: 'scale(0.4) rotate(-25deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 620, delay: delay + 120, easing: SPRING, fill: 'backwards' });
  dotPop(row.querySelector('[data-field="status"] .dot'), delay + 360);
}

const rise = [
  { opacity: 0, transform: 'translateY(18px)' },
  { opacity: 1, transform: 'none' },
];

/**
 * The power-on sequence, for a fresh visit to the dashboard (not for the
 * live re-renders that follow). Widgets play in the order the person
 * arranged them; every delay is capped so the whole thing lands in about
 * a second and a half.
 */
export function bootDashboard(view) {
  if (!canAnimate() || !view) return;
  view.classList.add('booting');
  setTimeout(() => view.classList.remove('booting'), 2600);

  const head = view.querySelector('.page-head');
  if (head) {
    head.animate([{ opacity: 0, transform: 'translateY(-10px)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 560, easing: EASE, fill: 'backwards' });
    // A beat later, so a translated title is decoded in its own language.
    setTimeout(() => {
      scramble(head.querySelector('h1'), { duration: 620 });
      scramble(head.querySelector('.lede'), { duration: 950 });
    }, 50);
  }
  view.querySelector('.ux-bar')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 500, fill: 'backwards' });

  let at = 140;
  const sections = view.querySelectorAll('#ux-widgets > [data-widget]:not(.ux-hidden)');
  for (const section of sections) {
    const tiles = section.querySelectorAll('.tile');
    if (tiles.length) {
      tiles.forEach((tile, i) => {
        const delay = Math.min(at + i * 70, 1100);
        tile.animate(
          [
            { opacity: 0, transform: 'perspective(900px) rotateX(-64deg) translateY(30px) scale(0.9)' },
            { opacity: 1, offset: 0.5 },
            { opacity: 1, transform: 'perspective(900px) rotateX(0deg) translateY(0) scale(1)' },
          ],
          { duration: 940, delay, easing: SPRING, fill: 'backwards' }
        );
        scanTile(tile, delay + 240);
        tile.querySelector('canvas')?.style.setProperty('animation-delay', `${delay + 260}ms`);
        tile.querySelector('.meter > i')?.style.setProperty('animation-delay', `${delay + 300}ms`);
      });
      at += tiles.length * 70 + 60;
      continue;
    }
    const rows = section.querySelectorAll('.srv-row:not(.srv-head)');
    const rest = section.querySelectorAll(':scope > :not(.srv-list), :scope > .srv-list > .srv-head, :scope > .srv-list > .ux-folder-head');
    rest.forEach((el) => el.animate(rise, { duration: 520, delay: Math.min(at, 1200), easing: EASE, fill: 'backwards' }));
    section.querySelector('.srv-list')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: Math.min(at, 1200), fill: 'backwards' });
    [...rows].slice(0, 14).forEach((row, i) => rowIn(row, Math.min(at + 80 + i * 55, 1500)));
    at += Math.min(rows.length, 6) * 55 + 120;
  }
}

/** Fade up content that arrived after the page drew (activity, capacity, checklist). */
export function arrive(box, { rows } = {}) {
  if (!canAnimate() || !box) return;
  [...box.children].forEach((child, i) => child.animate(rise, { duration: 560, delay: i * 70, easing: EASE, fill: 'backwards' }));
  if (rows)
    [...box.querySelectorAll(rows)].slice(0, 12).forEach((row, i) =>
      row.animate([{ opacity: 0, transform: 'translateX(22px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 140 + i * 55, easing: EASE, fill: 'backwards' })
    );
}

/** Animate a box the first time something is drawn into it. */
export function arriveOnFill(box, options) {
  if (!canAnimate() || !box) return;
  if (box.childElementCount) return arrive(box, options);
  const watch = new MutationObserver(() => {
    if (!box.childElementCount) return;
    watch.disconnect();
    arrive(box, options);
  });
  watch.observe(box, { childList: true });
  setTimeout(() => watch.disconnect(), 15000);
}

/* -------------------------------------------------------- status changes */

const TONE = { running: 'good', starting: 'warn', stopping: 'warn', installing: 'warn', crashed: 'bad', install_failed: 'bad' };
const lastStatus = new Map();

/** A server changed state: a sweep of its new colour runs along the row and the pill flips over. */
function statusShift(row, status) {
  const tone = TONE[status] || 'idle';
  const sweep = document.createElement('i');
  sweep.className = 'row-sweep';
  sweep.dataset.tone = tone;
  row.append(sweep);
  oneShot(sweep, [{ transform: 'translateX(-100%)', opacity: 1 }, { transform: 'translateX(100%)', opacity: 0.2 }], { duration: 1100, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
  row.querySelector('[data-field="status"] .status')?.animate([{ transform: 'perspective(300px) rotateX(90deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 560, delay: 120, easing: SPRING, fill: 'backwards' });
  dotPop(row.querySelector('[data-field="status"] .dot'), 260);
  if (tone === 'bad') {
    row.animate(
      [{ transform: 'none' }, { transform: 'translateX(-7px) skewX(4deg)' }, { transform: 'translateX(6px) skewX(-3deg)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(2px)' }, { transform: 'none' }],
      { duration: 460, easing: 'ease-out' }
    );
  }
}

/**
 * Remember every row's status, and on a live re-render animate the rows
 * that changed and slide in the servers that are new.
 */
export function trackStatuses(view, { animate = true } = {}) {
  const rows = view.querySelectorAll('.srv-row[data-card]');
  const known = lastStatus.size > 0;
  rows.forEach((row, i) => {
    row.style.setProperty('--i', String(i));
    const { card: id, status } = row.dataset;
    const prev = lastStatus.get(id);
    if (animate && canAnimate()) {
      if (prev === undefined && known) rowIn(row, 0);
      else if (prev && prev !== status) statusShift(row, status);
    }
    lastStatus.set(id, status);
  });
}

/* ---------------------------------------------------------- page change */

/** A lime bar runs across the top of the window when the page changes. */
export function navSweep() {
  const bar = document.getElementById('nav-sweep');
  if (!bar || !canAnimate()) return;
  bar.getAnimations().forEach((a) => a.cancel());
  bar.animate(
    [
      { transform: 'scaleX(0)', opacity: 1, transformOrigin: 'left' },
      { transform: 'scaleX(1)', opacity: 1, transformOrigin: 'left', offset: 0.6 },
      { transform: 'scaleX(1)', opacity: 0, transformOrigin: 'left' },
    ],
    { duration: 640, easing: EASE }
  );
}

/* ------------------------------------------------- hover and press feedback */

// Tiles tilt toward the pointer, coalesced into one write per frame.
let tiltEl = null;
let tiltEvent = null;
let tiltQueued = false;
const untilt = (el) => {
  el?.style.removeProperty('--rx');
  el?.style.removeProperty('--ry');
};

if (canAnimate()) {
  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      const el = event.target.closest?.('.is-dash .tilt') || null;
      if (el !== tiltEl) untilt(tiltEl);
      tiltEl = el;
      tiltEvent = event;
      if (!el || tiltQueued) return;
      tiltQueued = true;
      requestAnimationFrame(() => {
        tiltQueued = false;
        if (!tiltEl || !tiltEvent) return;
        const r = tiltEl.getBoundingClientRect();
        const x = (tiltEvent.clientX - r.left) / r.width - 0.5;
        const y = (tiltEvent.clientY - r.top) / r.height - 0.5;
        tiltEl.style.setProperty('--rx', `${(-y * 9).toFixed(2)}deg`);
        tiltEl.style.setProperty('--ry', `${(x * 11).toFixed(2)}deg`);
      });
    },
    { passive: true }
  );
  document.documentElement.addEventListener('pointerleave', () => {
    untilt(tiltEl);
    tiltEl = null;
  });

  // Buttons ripple out from where they were pressed.
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0) return;
      const btn = event.target.closest?.('.is-dash .btn');
      if (!btn || btn.disabled) return;
      const r = btn.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 2.4;
      const ripple = document.createElement('span');
      ripple.className = 'ripple';
      ripple.style.cssText = `width:${size}px;height:${size}px;left:${event.clientX - r.left - size / 2}px;top:${event.clientY - r.top - size / 2}px`;
      btn.append(ripple);
      oneShot(ripple, [{ transform: 'scale(0)', opacity: 0.32 }, { transform: 'scale(1)', opacity: 0 }], { duration: 650, easing: 'cubic-bezier(0, 0, 0.2, 1)' });
    },
    { passive: true }
  );

  // Power buttons throw sparks: lime to start, amber to restart, red to stop.
  document.addEventListener('click', (event) => {
    const btn = event.target.closest?.('.is-dash [data-power]');
    if (!btn) return;
    const tone = { start: 'good', restart: 'warn', stop: 'bad' }[btn.dataset.power] || 'good';
    const r = btn.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    for (let i = 0; i < 14; i++) {
      const spark = document.createElement('i');
      spark.className = 'spark';
      spark.dataset.tone = tone;
      spark.style.left = `${cx}px`;
      spark.style.top = `${cy}px`;
      document.body.append(spark);
      const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 28 + Math.random() * 46;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      oneShot(
        spark,
        [
          { transform: `translate(-50%, -50%) rotate(${angle}rad) scaleX(1)`, opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${angle}rad) scaleX(0.2)`, opacity: 0 },
        ],
        { duration: 520 + Math.random() * 280, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' }
      );
    }
  });
}
