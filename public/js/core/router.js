import { wsUnsubscribe } from './live.js';
import { state } from './state.js';
import { $, $$ } from './util.js';
import { renderAccount } from '../pages/account.js';
import { renderActivity } from '../pages/activity.js';
import { renderConnections } from '../pages/connections.js';
import { renderDashboard } from '../pages/dashboard.js';
import { renderNodes } from '../pages/nodes.js';
import { renderServerDetail } from '../pages/server/detail.js';
import { renderServers } from '../pages/servers.js';
import { renderSettings } from '../pages/settings.js';
import { renderTemplates } from '../pages/templates.js';
import { renderTemplateBuilder } from '../pages/template-builder.js';
import { renderAudit } from '../pages/audit.js';
import { renderStaff } from '../pages/staff.js';
import { renderBans } from '../pages/bans.js';
import { renderNetworks } from '../pages/networks.js';
import { renderClusters } from '../pages/clusters.js';
import { renderCommunity } from '../pages/community.js';
import { renderClusterTransfers } from '../pages/server/ark-transfers.js';
import { renderUsers } from '../pages/users.js';
import { renderOps } from '../pages/ops.js';
import { renderPlayerHub } from '../pages/player-hub.js';
import { renderExtPage } from '../ui/ext.js';
import { closeSidebar, renderSidebarServers } from '../ui/sidebar.js';
import { reducedMotion } from '../ui/fx.js';
import { navSweep } from '../ui/motion.js';
import { skeleton } from '../ui/skeleton.js';

/* ---------------------------------------------------------------- router */

/**
 * One row per page: the hash it answers to, the names of its captured
 * parts, and the function that draws it into #view.
 */
const ROUTES = [
  { pattern: /^\/?(dashboard)?$/, name: 'dashboard', page: renderDashboard },
  { pattern: /^\/servers$/, name: 'servers', page: renderServers },
  { pattern: /^\/servers\/([^/]+)(?:\/([^/]+))?$/, name: 'server', keys: ['id', 'tab'], page: renderServerDetail },
  { pattern: /^\/(?:templates|deploy)$/, name: 'templates', page: renderTemplates },
  { pattern: /^\/templates\/(new|edit)(?:\/([^/]+))?$/, name: 'template-builder', keys: ['mode', 'id'], page: renderTemplateBuilder },
  { pattern: /^\/activity$/, name: 'activity', page: renderActivity },
  { pattern: /^\/audit$/, name: 'audit', page: renderAudit },
  { pattern: /^\/staff$/, name: 'staff', page: renderStaff },
  { pattern: /^\/bans$/, name: 'bans', page: renderBans },
  { pattern: /^\/networks$/, name: 'networks', page: renderNetworks },
  { pattern: /^\/clusters$/, name: 'clusters', page: renderClusters },
  { pattern: /^\/community$/, name: 'community', page: renderCommunity },
  { pattern: /^\/clusters\/([^/]+)\/transfers$/, name: 'cluster-transfers', keys: ['id'], page: renderClusterTransfers },
  { pattern: /^\/ops(?:\/([^/]+))?$/, name: 'ops', keys: ['tab'], page: renderOps },
  { pattern: /^\/player-hub(?:\/([^/]+))?$/, name: 'player-hub', keys: ['tab'], page: renderPlayerHub },
  { pattern: /^\/nodes$/, name: 'nodes', page: renderNodes },
  { pattern: /^\/account$/, name: 'account', page: renderAccount },
  { pattern: /^\/users$/, name: 'users', page: renderUsers },
  { pattern: /^\/connections$/, name: 'connections', page: renderConnections },
  { pattern: /^\/x\/([^/]+)\/([^/]+)$/, name: 'ext', keys: ['ext', 'page'], page: renderExtPage },
  { pattern: /^\/settings(?:\/([^/]+))?$/, name: 'settings', keys: ['section'], page: renderSettings },
];

function parseRoute() {
  const hash = location.hash.replace(/^#/, '') || '/dashboard';
  for (const route of ROUTES) {
    const match = hash.match(route.pattern);
    if (match) {
      const params = {};
      (route.keys || []).forEach((key, i) => {
        if (match[i + 1]) params[key] = decodeURIComponent(match[i + 1]);
      });
      return { name: route.name, params };
    }
  }
  return { name: 'dashboard', params: {} };
}

export function handleRoute() {
  // Signed out: the sign-in screen is showing, and pages need an account to draw.
  if (!state.user) return;
  const previous = state.route;
  state.route = parseRoute();

  if (previous.name === 'server' && previous.params.id !== state.route.params.id) {
    wsUnsubscribe(`console:${previous.params.id}`);
  }

  // A nav link is active when its page is the one showing ("Servers" stays lit on a server's page).
  $$('.nav-item').forEach((el) => {
    const page = el.dataset.page;
    el.classList.toggle('active', page === state.route.name || (page === 'servers' && state.route.name === 'server') || (page === 'templates' && state.route.name === 'template-builder'));
  });

  closeSidebar();
  renderSidebarServers();
  render();

  // A new page rises in under a lime sweep; on the same server only the new tab's content fades.
  if (reducedMotion) return;
  const sameServer = previous.name === 'server' && state.route.name === 'server' && previous.params.id === state.route.params.id;
  if (sameServer) {
    $('#tab-content')?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
    return;
  }
  navSweep();
  $('#view')?.animate?.([{ opacity: 0, transform: 'translateY(14px) scale(0.99)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

/* ----------------------------------------------------------------- views */

export function render() {
  const view = $('#view');
  const route = ROUTES.find((r) => r.name === state.route.name);
  // Scopes the dashboard's motion (tilt, ripples, sparks) to the dashboard.
  view.classList.toggle('is-dash', state.route.name === 'dashboard');
  // Pages that fetch before drawing show the page's shape meanwhile, not the last page.
  if (route?.page.constructor.name === 'AsyncFunction') view.innerHTML = skeleton('page');
  if (route) route.page(view);
  else view.innerHTML = '<div class="empty"><h3>Page not found</h3></div>';
}

export function setCrumbs(html) {
  $('#crumbs').innerHTML = html;
}
