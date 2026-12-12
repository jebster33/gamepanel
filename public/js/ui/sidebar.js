import { state } from '../core/state.js';
import { $, esc } from '../core/util.js';
import { isPinned, pinnedFirst } from './ux-prefs.js';

/* --------------------------------------------------------------- sidebar */

// Live stats arrive every couple of seconds. Rebuilding these from scratch each
// time restarted their animations (the meters refilled from zero), so both
// update in place and only rebuild when what they show has changed.
let listKey = '';

export function renderSidebarServers() {
  const list = $('#sidebar-server-list');
  if (!list) return;
  const count = $('#sidebar-server-count');
  if (count) count.textContent = state.servers.length ? String(state.servers.length) : '';
  if (!state.servers.length) {
    listKey = '';
    list.innerHTML = '<div class="sidebar-empty">No servers yet</div>';
    return;
  }
  const servers = pinnedFirst(state.servers);
  const key = JSON.stringify([state.route.params.id, servers.map((s) => [s.id, s.name, s.status, isPinned(s.id), s.node?.name])]);
  if (key !== listKey) {
    listKey = key;
    list.innerHTML = servers
      .map(
        (s) => `
      <a class="sidebar-server ${state.route.params.id === s.id ? 'active' : ''}" href="#/servers/${esc(s.id)}" data-sid="${esc(s.id)}" title="${esc(s.name)}">
        <span class="status ${esc(s.status)}" style="padding:0;background:none"><i class="dot"></i></span>
        <span class="name">${esc(s.name)}</span>${isPinned(s.id) ? '<span class="ux-pin" title="Pinned" aria-label="Pinned">★</span>' : ''}<span class="sidebar-server-meta"></span>
      </a>`
      )
      .join('');
  }
  // Players online (or the node it runs on) change often; only that text is touched.
  for (const s of servers) {
    const meta = list.querySelector(`[data-sid="${CSS.escape(s.id)}"] .sidebar-server-meta`);
    if (!meta) continue;
    const text = s.status === 'running' && Number.isFinite(s.players) ? `${s.players}${s.maxPlayers ? `/${s.maxPlayers}` : ''}` : s.node?.name || '';
    if (meta.textContent !== text) meta.textContent = text;
  }
}

const HOST_ROWS = [
  ['cpu', 'CPU', 'success'],
  ['mem', 'RAM', 'accent'],
  ['disk', 'Disk', 'warning'],
];

export function renderHostMini() {
  const host = state.host;
  const box = $('#host-mini');
  if (!host || !box) return;
  const values = {
    cpu: host.cpu.percent,
    mem: host.memory.total ? (host.memory.used / host.memory.total) * 100 : 0,
    disk: host.disk.total ? (host.disk.used / host.disk.total) * 100 : 0,
  };
  if (!box.querySelector('[data-host="cpu"]')) {
    box.innerHTML = HOST_ROWS.map(
      ([id, label, tone]) => `
    <div class="host-mini-row" data-host="${id}"><span class="label">${label}</span>
      <div class="meter ${tone}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100"><i></i></div>
      <span class="value"></span></div>`
    ).join('');
  }
  for (const [id] of HOST_ROWS) {
    const row = box.querySelector(`[data-host="${id}"]`);
    const pct = Math.max(0, Math.min(100, values[id] || 0));
    const shown = `${pct.toFixed(0)}%`;
    // The bar glides from where it is to the new value (a CSS transition on width).
    row.querySelector('.meter > i').style.width = `${pct.toFixed(1)}%`;
    row.querySelector('.meter').setAttribute('aria-valuenow', pct.toFixed(0));
    const value = row.querySelector('.value');
    if (value.textContent !== shown) value.textContent = shown;
  }
}

/** "Connections" only exists while the bridge is on (and only for admins). */
export function setBridgeNav(enabled) {
  $('#nav-connections')?.classList.toggle('hidden', !(enabled && state.user?.role === 'admin'));
}

export function closeSidebar() {
  $('#sidebar').classList.remove('open');
  $('#sidebar-backdrop').classList.remove('show');
}
