import { api } from '../core/api.js';
import { drawChart } from '../core/charts.js';
import { setCrumbs } from '../core/router.js';
import { state } from '../core/state.js';
import { $, can, esc, fmtBytes, fmtDuration, fmtRate, icon } from '../core/util.js';
import { renderCapacity } from './capacity.js';
import { renderHostCard } from './infra2.js';
import { renderServerCards } from './servers.js';
import { flash } from '../ui/fx.js';
import { decorateWidgets, pinnedWidgetShown } from '../ui/dash-widgets.js';
import { renderExtWidgets } from '../ui/ext.js';
import { mountHero } from '../ui/hero.js';
import { arrive, arriveOnFill, bootDashboard, odometer, trackStatuses } from '../ui/motion.js';
import { skeleton } from '../ui/skeleton.js';

/* ------------------------------------------------------------- dashboard */

/** At or above this a host tile runs hot (a slow red pulse). */
const HOT = 90;
/** The numbers on the reels as last shown, so a live re-render rolls on from them. */
const shown = {};
/** The activity list as last drawn, shown straight away on a re-render while it refreshes. */
let feedCache = '';
/** True while the dashboard is drawn for a fresh visit (and plays its power-on sequence). */
let entering = false;

export function renderDashboard(view) {
  setCrumbs('Dashboard');
  // A live re-render finds the old dashboard still in place; a fresh visit does not.
  entering = !view.querySelector(':scope > .dash-hero');
  const host = state.host;
  const overview = state.overview || { total: 0, running: 0, players: 0, crashes: 0 };
  const memPct = host?.memory.total ? (host.memory.used / host.memory.total) * 100 : 0;
  const diskPct = host?.disk.total ? (host.disk.used / host.disk.total) * 100 : 0;

  view.innerHTML = `
    <div class="dash-hero" aria-hidden="true"><canvas></canvas></div>
    <div class="page-head">
      <div>
        <h1>Overview</h1>
        <div class="lede">${esc(host?.hostname || '')} · up ${fmtDuration((host?.uptime || 0) * 1000)}</div>
      </div>
    </div>
    <div id="checklist"></div>
    <div id="ext-widgets"></div>

    <div id="ux-widgets">
    <section data-widget="host">
    <div class="metrics">
      <div class="tile spot tilt ${hotClass(host?.cpu.percent)}" data-tile="cpu">
        <div class="tile-label">CPU</div>
        <div class="tile-value" data-host="cpu"><span data-odo="cpu">${(host?.cpu.percent ?? 0).toFixed(0)}</span><span class="unit">%</span></div>
        <div class="tile-sub" data-host="cpu-sub">${host?.cpu.cores ?? 0} cores · load ${(host?.load?.[0] ?? 0).toFixed(2)}</div>
        <canvas id="chart-host-cpu"></canvas><i class="chart-head" aria-hidden="true"></i>
      </div>
      <div class="tile spot tilt ${hotClass(memPct)}" data-tile="mem">
        <div class="tile-label">Memory</div>
        <div class="tile-value" data-host="mem"><span data-odo="mem">${memPct.toFixed(0)}</span><span class="unit">%</span></div>
        <div class="tile-sub" data-host="mem-sub">${fmtBytes(host?.memory.used)} of ${fmtBytes(host?.memory.total)}</div>
        <canvas id="chart-host-mem"></canvas><i class="chart-head" aria-hidden="true"></i>
      </div>
      <div class="tile spot tilt">
        <div class="tile-label">Network</div>
        <div class="tile-value" data-host="net" style="font-size:clamp(13px,1.3vw,17px);line-height:1.25">
          ${netRates(host)}
        </div>
        <div class="tile-sub">Total ${fmtBytes(host?.network.rxTotal)} in / ${fmtBytes(host?.network.txTotal)} out</div>
        <canvas id="chart-host-net"></canvas><i class="chart-head" aria-hidden="true"></i>
      </div>
      <div class="tile spot tilt ${hotClass(diskPct)}" data-tile="disk">
        <div class="tile-label">Disk</div>
        <div class="tile-value"><span data-odo="disk">${diskPct.toFixed(0)}</span><span class="unit">%</span></div>
        <div class="tile-sub">${fmtBytes(host?.disk.free)} free of ${fmtBytes(host?.disk.total)}</div>
        <div class="meter ${diskPct >= HOT ? 'danger' : 'warning'}"><i style="width:${diskPct.toFixed(0)}%"></i></div>
      </div>
    </div>

    </section>
    <section data-widget="counts">
    <div class="metrics compact">
      <div class="tile spot tilt">
        <div class="tile-label">Servers online</div>
        <div class="tile-value"><span data-ov="running" data-odo="running">${overview.running}</span><span class="unit">/ ${overview.total}</span></div>
      </div>
      <div class="tile spot tilt">
        <div class="tile-label">Players</div>
        <div class="tile-value"><span data-ov="players" data-odo="players">${overview.players}</span></div>
      </div>
      <div class="tile spot tilt ${overview.crashes ? 'has-crashes' : ''}">
        <div class="tile-label">Crashes</div>
        <div class="tile-value"><span data-ov="crashes" data-odo="crashes">${overview.crashes}</span></div>
      </div>
      <div class="tile spot tilt">
        <div class="tile-label">Version</div>
        <div class="tile-value" style="font-size:17px">${esc(state.version || '1.0.0')}</div>
        <div class="tile-sub">${esc(host?.platform || '')}</div>
      </div>
    </div>

    </section>
    <section data-widget="feed"><div id="activity-feed">${can('activity') ? feedCache || skeleton('list', 'Loading activity…', 3) : ''}</div></section>
    <section data-widget="capacity"><div id="host-health"></div><div id="capacity"></div></section>
    <section data-widget="pinned">
    <h2 class="section-title" ${pinnedWidgetShown() ? '' : 'hidden'}>Pinned</h2>
    ${renderServerCards({ pinnedOnly: true })}
    </section>
    <section data-widget="servers">
    <div class="row" style="margin-bottom:10px">
      <h2 class="section-title" style="margin:0">Servers</h2>
      <div class="spacer" style="flex:1"></div>
      <a class="btn btn-sm" href="#/servers">View all</a>
    </div>
    ${renderServerCards({ hidePinned: pinnedWidgetShown() })}
    </section>
    </div>`;
  decorateWidgets(view);

  drawHostCharts();
  renderExtWidgets($('#ext-widgets'));
  renderFeed();
  if (state.user?.role === 'admin') {
    if (entering) {
      arriveOnFill($('#capacity'));
      arriveOnFill($('#host-health'));
    }
    renderChecklist();
    renderCapacity($('#capacity'), true);
    renderHostCard($('#host-health'), true);
  }
  mountHero(view.querySelector('.dash-hero canvas'), { boot: entering });

  // Every counter rides a reel: spun up from zero on a fresh visit, rolled on from the last value otherwise.
  const values = { cpu: Math.round(host?.cpu.percent ?? 0), mem: Math.round(memPct), disk: Math.round(diskPct), running: overview.running, players: overview.players, crashes: overview.crashes };
  for (const [key, value] of Object.entries(values)) {
    odometer(view.querySelector(`[data-odo="${key}"]`), value, entering ? { boot: true } : { from: shown[key] ?? value });
    shown[key] = value;
  }
  trackStatuses(view, { animate: !entering });
  if (entering) bootDashboard(view);
}

function hotClass(pct) {
  return pct >= HOT ? 'is-hot' : '';
}

/** Chart colours come from the stylesheet so they follow the theme. */
export function themeColor(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function drawHostCharts() {
  const accent = themeColor('--accent', '#5e6ad2');
  // Live: each new sample slides in from the right with a lit head (see charts.js).
  const live = { color: accent, grid: false, pad: 0, padRight: 8, animate: true, glow: true, head: true };
  drawChart($('#chart-host-cpu'), state.hostHistory.cpu, { ...live, max: 100 });
  drawChart($('#chart-host-mem'), state.hostHistory.mem, { ...live, max: 100 });
  drawChart($('#chart-host-net'), state.hostHistory.net, live);
}

export function patchDashboard() {
  const host = state.host;
  const overview = state.overview;
  if (!host) return;
  const memPct = host.memory.total ? (host.memory.used / host.memory.total) * 100 : 0;
  const set = (sel, html, glow = true) => {
    const el = $(sel);
    if (!el || el.innerHTML === html) return;
    el.innerHTML = html;
    if (glow) flash(el);
  };
  // A changed number rolls its reel and its tile value glows for a moment.
  const roll = (key, value) => {
    const el = $(`[data-odo="${key}"]`);
    if (el && odometer(el, value)) flash(el.closest('.tile-value'));
    shown[key] = value;
  };
  const heat = (key, pct) => $(`[data-tile="${key}"]`)?.classList.toggle('is-hot', pct >= HOT);
  roll('cpu', Math.round(host.cpu.percent));
  heat('cpu', host.cpu.percent);
  set('[data-host="cpu-sub"]', `${host.cpu.cores} cores · load ${(host.load?.[0] ?? 0).toFixed(2)}`, false);
  roll('mem', Math.round(memPct));
  heat('mem', memPct);
  set('[data-host="mem-sub"]', `${fmtBytes(host.memory.used)} of ${fmtBytes(host.memory.total)}`, false);
  set('[data-host="net"]', netRates(host), false);
  if (overview) {
    // The "/ total" unit lives in a sibling span, so only the number is rolled.
    roll('running', overview.running);
    roll('players', overview.players);
    roll('crashes', overview.crashes);
    $('[data-odo="crashes"]')?.closest('.tile')?.classList.toggle('has-crashes', overview.crashes > 0);
  }
  drawHostCharts();
  if (state.user?.role === 'admin') renderCapacity($('#capacity'));
}

/* --------------------------------------------------------- activity feed */

/** Who did what lately: the last few things staff and the panel did. */
async function renderFeed() {
  const box = $('#activity-feed');
  if (!box || !can('activity')) return;
  let data;
  try {
    data = await api('/api/activity-feed?limit=8');
  } catch {
    if (box.isConnected && !feedCache) box.innerHTML = '';
    return;
  }
  if (!box.isConnected) return;
  if (!data.items.length) {
    feedCache = '';
    box.innerHTML = '';
    return;
  }
  const ago = (t) => {
    const s = (Date.now() - t) / 1000;
    return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
  };
  const html = `
    <div class="row" style="margin-bottom:10px"><h2 class="section-title" style="margin:0">Recent activity</h2><div class="spacer" style="flex:1"></div><a class="btn btn-sm" href="#/activity">See all</a></div>
    <div class="card" style="padding:6px 16px">${data.items
      .map((i) => `<div class="row feed-row" style="gap:10px;padding:7px 0;border-bottom:1px solid var(--border, rgba(127,127,127,.18))">${i.who ? `<span class="badge accent">${esc(i.who)}</span>` : '<span class="badge">panel</span>'}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${i.serverId ? `<a href="#/servers/${esc(i.serverId)}">${esc(i.text)}</a>` : esc(i.text)}</span><span class="faint" style="white-space:nowrap">${ago(i.at)}</span></div>`)
      .join('')}</div>`;
  // Only touch the list when it changed, so a live re-render does not replay anything.
  if (html === feedCache && box.querySelector('.feed-row')) return;
  const fresh = !feedCache;
  feedCache = html;
  box.innerHTML = html;
  if (entering || fresh) arrive(box, { rows: '.feed-row' });
}

/* ----------------------------------------------------------- checklist */

/** What a fresh panel still needs. Hidden once everything is done or dismissed. */
async function renderChecklist() {
  let data;
  try {
    data = await api('/api/system/checklist');
  } catch {
    return;
  }
  const box = $('#checklist');
  if (!box || data.dismissed || data.items.every((i) => i.done)) return;
  const done = data.items.filter((i) => i.done).length;
  box.innerHTML = `
    <div class="card checklist">
      <img class="line-art" src="/img/empty-rack.png" alt="" width="150" height="145" />
      <div>
        <div class="row mb-16">
          <h3 style="font-size:16px">Get your panel ready</h3>
          <span class="badge accent">${done} of ${data.items.length}</span>
          <div class="spacer"></div>
          <button class="btn btn-sm btn-ghost" id="checklist-dismiss">Hide</button>
        </div>
        <ol>${data.items
          .map(
            (i) => `<li class="${i.done ? 'done' : ''}"><a href="${esc(i.link)}"><span class="tick">${icon('check', 12)}</span><span class="text">${esc(i.label)}</span></a></li>`
          )
          .join('')}</ol>
      </div>
    </div>`;
  if (entering) arrive(box, { rows: '.checklist li' });
  $('#checklist-dismiss').addEventListener('click', async () => {
    box.innerHTML = '';
    await api('/api/settings', { method: 'PATCH', body: { checklistDismissed: true } }).catch(() => {});
  });
}

/** Down and up rates; they wrap onto two lines when the tile is narrow. */
function netRates(host) {
  return `<span class="nowrap">↓ ${fmtRate(host?.network.rxBytesPerSec)}</span> <span class="nowrap">↑ ${fmtRate(host?.network.txBytesPerSec)}</span>`;
}
