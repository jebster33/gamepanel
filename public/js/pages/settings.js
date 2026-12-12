import { api } from '../core/api.js';
import { copyToClipboard } from '../ui/clipboard.js';
import { loadTemplates } from '../core/boot.js';
import { setCrumbs } from '../core/router.js';
import { state } from '../core/state.js';
import { $, esc, fmtBytes, fmtDuration, fmtTime, icon, toast } from '../core/util.js';
import { confirmModal } from '../ui/modal.js';
import { setBridgeNav } from '../ui/sidebar.js';
import { skeleton } from '../ui/skeleton.js';
import { renderSettingsInfra2 } from './infra2.js';
import { renderExtSettings } from './ext-settings.js';
import { renderSecuritySettings } from './security-settings.js';
import { mountInfraCards } from './infra-hosting.js';
import { mountSettingsTabs } from './settings-tabs.js';

/* -------------------------------------------------------------- settings */

const EVENT_LABELS = {
  'server.crashed': 'A server crashes',
  'server.install_failed': 'An install or update fails',
  'server.installed': 'A server finishes installing',
  'server.ready': 'A server comes online',
  'server.stopped': 'A server stops',
  'server.idle_stopped': 'A server stops because it is empty',
  'server.woken': 'A player wakes a sleeping server by joining',
  'server.resource_alert': 'A server goes over its CPU, memory or disk alert',
  'server.unlisted': 'A server drops off the Steam server list',
  'server.relisted': 'A server is back on the Steam server list',
  'panel.disk_low': "The panel's disk is almost full",
  'panel.memory_pressure': 'The machine is running low on memory',
  'panel.ddns': 'The public address changed and DNS was updated',
  'server.disk_quota': 'A server nears or passes its disk quota',
  'player.warned': 'A player is warned',
  'player.vpn_blocked': 'A VPN or proxy join is blocked',
  'panel.host_health': 'The host machine needs attention (disk health, heat, disk filling up, updates)',
  'panel.update_available': 'A new panel version is available',
  'panel.host_power': 'Someone restarts or shuts down the host machine from the panel',
  'user.lockout': 'Repeated failed sign-ins',
  'user.new_ip': 'Someone signs in from a new address',
  'backup.created': 'A backup is made',
  'backup.failed': 'A backup fails',
  'backup.verify_failed': 'A backup fails its check',
  'backup.test_failed': 'A backup test restore fails',
  'security.flood_blocked': 'A connection flood is blocked',
  'backup.uploaded': 'A backup is copied to the cloud',
  'backup.upload_failed': 'Copying a backup to the cloud fails',
  'schedule.failed': 'A scheduled task fails',
  'panel.updated': 'The panel updates itself',
  'panel.backup': "Someone downloads the panel's settings backup",
  'user.login': 'Someone signs in',
  'server.hung': 'A frozen server is restarted',
  'server.world_reset': 'A world is reset',
  'player.watched': 'A player on the watchlist joins',
  'user.api_key': 'Someone creates an API key',
  'user.policy': 'Sign-in rules change',
  'user.password': 'Someone changes their password',
  'user.2fa_disabled': 'Someone turns off two-factor sign-in',
  'user.sessions_revoked': 'Someone signs out of their other devices',
};

export async function renderSettings(view) {
  setCrumbs('Settings');
  const data = await api('/api/settings').catch((err) => ({ settings: {}, error: err.message }));
  if (state.route.name !== 'settings') return; // the user moved to another page meanwhile
  const s = data.settings;
  const integrations = s.integrations || {};
  const limits = s.limits || {};
  view.innerHTML = `
    <div class="page-head"><h1>Settings</h1></div>
    <div class="tabs settings-tabs" id="settings-tabs" role="tablist" aria-label="Settings categories"></div>

    <div id="settings-body" role="tabpanel">
    <div id="ext-cards"></div>

    <div class="card mb-16" id="notifications">
      <h4>Alerts</h4>
      <p class="faint" style="margin:0 0 14px">Post to a Discord channel when something needs you. In Discord: channel settings, Integrations, Webhooks, New webhook, Copy URL. A Slack webhook or an ntfy topic (https://ntfy.sh/your-secret-topic, for phone push with no account) works too.</p>
      <label class="field"><span>Webhook URL (Discord, Slack or ntfy)</span>
        <div class="input-row">
          <input id="n-webhook" type="url" value="${esc(s.notifications?.discordWebhook || '')}" placeholder="https://discord.com/api/webhooks/…" />
          <button class="btn" id="n-test">Send test</button>
        </div>
      </label>
      <div class="field-label">Send an alert when</div>
      <div class="perm-grid" style="gap:2px 14px">${(data.notificationEvents || [])
        .map(
          (e) => `<label class="perm-row"><input type="checkbox" data-event="${esc(e)}" ${
            (s.notifications?.events || data.notificationEvents).includes(e) ? 'checked' : ''
          } /><span>${esc(EVENT_LABELS[e] || e)}</span></label>`
        )
        .join('')}</div>
      <button class="btn btn-primary mt-16" id="n-save">Save alerts</button>
    </div>

    <div class="card mb-16" id="bridge">
      <h4>GamePanel Bridge</h4>
      <p class="faint" style="margin:0 0 14px;line-height:1.6">
        Let people reach your servers without opening ports for each game, like a private VPN for your panel. Each person gets a personal client
        that connects through this panel's own address; you choose which servers and ports it carries on the Connections page.
      </p>
      <div class="checkbox-row"><input type="checkbox" id="b-enabled" ${s.bridge?.enabled ? 'checked' : ''} /><label for="b-enabled">Turn on GamePanel Bridge (adds the Connections page)</label></div>
      <div class="hint">Turning it off disconnects everyone right away. Connections are kept for when it comes back on.</div>
    </div>

    <div class="card mb-16" id="updates">
      <h4>Panel updates</h4>
      <p class="faint" style="margin:0 0 14px">
        Updates pull the latest code and restart the panel. Servers running in containers keep running —
        the panel re-attaches to them when it comes back.
      </p>
      <div class="row mb-16" style="gap:10px;align-items:center">
        <label style="margin:0;display:flex;align-items:center;gap:10px"><span style="margin:0">Channel</span>
          <select id="update-channel" style="width:auto">
            <option value="stable" ${s.updateChannel === 'stable' ? 'selected' : ''}>Stable: tagged releases only</option>
            <option value="beta" ${s.updateChannel === 'beta' ? 'selected' : ''}>Beta: new features first</option>
          </select></label>
        <span class="faint" id="update-channel-hint" style="font-size:12.5px"></span>
      </div>
      <div class="row"><button class="btn" id="update-check">Check for updates</button>
        <span id="update-status" class="faint"></span></div>
      <div id="update-detail" class="mt-16"></div>
    </div>

    <div class="card mb-16" id="runtime">
      <h4>Runtime</h4>
      <div id="runtime-info" class="faint" style="margin-bottom:12px">Checking Docker…</div>
      <div class="checkbox-row"><input type="checkbox" id="s-containerize" ${
        s.containerize !== false ? 'checked' : ''
      } /><label for="s-containerize">Run each game server in its own container (isolation, hard memory/CPU limits, per-server network stats)</label></div>
      <div class="hint">Applies the next time a server starts. Without Docker the panel falls back to plain processes.</div>
    </div>

    <div class="card mb-16" id="https">
      <div class="card-head"><h4>HTTPS</h4><div class="spacer"></div><label class="switch"><input type="checkbox" id="tls-on" /><i></i></label></div>
      <div id="tls-body">${skeleton('lines')}</div>
    </div>

    <div class="card mb-16" id="sftp">
      <div class="card-head"><h4>SFTP</h4><div class="spacer"></div><label class="switch"><input type="checkbox" id="sftp-on" /><i></i></label></div>
      <div id="sftp-body">${skeleton('lines')}</div>
    </div>

    <div class="card mb-16" id="hosting"><h4>playit.gg tunnel</h4><div id="ih-playit-body">${skeleton('lines')}</div></div>
    <div class="card mb-16" id="vpn"><h4>Tailscale and ZeroTier</h4><div id="ih-vpn-body">${skeleton('lines')}</div></div>
    <div class="card mb-16" id="wizard"><h4>Connection wizard</h4><div id="ih-wizard-body"></div></div>
    <div class="card mb-16" id="config-sync"><h4>Config sync (git)</h4><div id="ih-sync-body">${skeleton('lines')}</div></div>
    <div class="card mb-16" id="servers-file"><h4>Servers as a file</h4><div id="ih-iac-body"></div></div>

    <div class="card mb-16" id="backup-checks">
      <h4>Backup checks</h4>
      <div class="faint" style="margin-bottom:12px">A backup you have never restored is a guess. A check unpacks it into a scratch folder and makes sure every file came back.</div>
      <div class="checkbox-row"><input type="checkbox" id="s-verify" ${s.verifyBackups ? 'checked' : ''} /><label for="s-verify">Check every backup right after it is made</label></div>
      <div class="hint">Runs in the background, one at a time; needs free disk space about the size of the server. You can also check any backup by hand on a server's Backups tab.</div>
    </div>

    <div class="card mb-16" id="backups">
      <h4>Backup encryption</h4>
      <div class="faint" style="margin-bottom:12px">Servers using incremental backups (their Backups tab → Backup type) can encrypt them with this passphrase. ${
        s.backupPassphraseSet ? '<b>A passphrase is set.</b> Changing it keeps every encrypted backup readable.' : 'No passphrase yet.'
      }</div>
      <div class="input-row">
        <input type="password" id="s-bpass" placeholder="${s.backupPassphraseSet ? 'New passphrase' : 'At least 12 characters'}" autocomplete="new-password" />
        <button class="btn" id="s-bpass-save">${s.backupPassphraseSet ? 'Change' : 'Set'}</button>
      </div>
      <div class="hint">Write it down somewhere safe. Without it, encrypted backups cannot be restored on another machine, or if this panel's data is lost.</div>
    </div>

    <div class="card mb-16" id="events">
      <h4>Scheduled events</h4>
      <div class="faint" style="margin-bottom:12px">Change game settings for a while and put them back automatically, like a double XP weekend. Set them up on a server's Schedules tab.</div>
      <div class="checkbox-row"><input type="checkbox" id="s-events" ${s.scheduledEvents ? 'checked' : ''} /><label for="s-events">Turn on scheduled events</label></div>
      <div class="hint">Turning it off stops new events from starting. Ones already running still end on time and put their settings back.</div>
    </div>

    <div class="card mb-16" id="limits">
      <h4>Limits</h4>
      <div class="faint" style="margin-bottom:12px">Caps for the whole panel. Leave a field at 0 for no limit.</div>
      <div class="form-grid">
        <label><span>Max memory for running servers (GB)</span><input id="l-mem" type="number" min="0" step="0.5" value="${+((limits.memoryMb || 0) / 1024).toFixed(1)}" /></label>
        <label><span>Max CPU cores per server</span><input id="l-cpu" type="number" min="0" step="0.5" value="${limits.cpuCores || 0}" /></label>
        <label><span>Max storage for servers and backups (GB)</span><input id="l-disk" type="number" min="0" step="1" value="${limits.diskGb || 0}" /></label>
      </div>
      <div id="limits-usage" class="hint">Checking usage…</div>
      <div class="hint">Memory is checked when a server starts, storage before installs, updates and backups. The CPU cap applies to container servers without a cap of their own. Game servers run headless and don't use the GPU, so there is nothing to cap there.</div>
      <button class="btn btn-primary mt-16" id="l-save">Save limits</button>
    </div>

    <div class="card mb-16" id="discord-bot">
      <h4>Discord bot</h4>
      <div id="db-body" class="faint">${skeleton('lines')}</div>
    </div>

    <div class="card mb-16" id="integrations">
      <h4>Integrations</h4>
      <p class="faint" style="margin:0 0 14px">Optional keys for the mod browser, the Steam server list check and Cloudflare addresses. Modrinth, Hangar, SpigotMC and uMod work without any key.</p>
      <div class="form-grid">
        <label><span>CurseForge API key</span><input id="i-curseforge" type="password" value="${esc(
          integrations.curseforgeKey || ''
        )}" placeholder="console.curseforge.com" /></label>
        <label><span>Steam Web API key</span><input id="i-steam" type="password" value="${esc(
          integrations.steamApiKey || ''
        )}" placeholder="steamcommunity.com/dev/apikey" /></label>
        <label><span>Factorio username</span><input id="i-factorio-user" value="${esc(
          integrations.factorio?.username || ''
        )}" /></label>
        <label><span>Factorio token</span><input id="i-factorio-token" type="password" value="${esc(
          integrations.factorio?.token || ''
        )}" /></label>
        <label><span>RustMaps API key</span><input id="i-rustmaps" type="password" value="" autocomplete="off" placeholder="${integrations.rustmapsKeySet ? 'Saved. Leave empty to keep it' : 'rustmaps.com/dashboard, API'}" /></label>
        <label><span>Cloudflare API token</span><input id="i-cf-token" type="password" value="" autocomplete="off" placeholder="${integrations.cloudflare?.tokenSet ? 'Saved. Leave empty to keep it' : 'Zone, DNS, Edit'}" /></label>
        <label><span>Cloudflare domain</span><input id="i-cf-domain" value="${esc(integrations.cloudflare?.domain || '')}" placeholder="example.com" /></label>
      </div>
      <div class="hint">With Cloudflare set, each server can get an address like play.example.com (Settings tab of the server).</div>
      <button class="btn mt-16" id="i-save">Save integrations</button>
    </div>

    <div class="card mb-16" id="cloud">
      <h4>Cloud backups</h4>
      <p class="faint" style="margin:0 0 14px;line-height:1.6">
        Optional. Copies every backup (by hand or scheduled) off this machine, so a dead disk does not take your worlds with it.
        Works with S3-compatible buckets (Backblaze B2, Cloudflare R2, Amazon S3, Wasabi, MinIO), Google Drive, Dropbox and SFTP.
      </p>
      <div id="cloud-form" class="faint">${skeleton('lines')}</div>
    </div>

    <div class="card mb-16" id="node-copies">
      <h4>Backup copies on another node</h4>
      <p class="faint" style="margin:0 0 14px;line-height:1.6">
        Optional. Sends every archive backup to one of your nodes (another machine running GamePanel), so losing this machine does not lose the backups. Nothing to sign up for.
      </p>
      <div id="node-copies-form" class="faint">${skeleton('lines')}</div>
    </div>

    <div class="card mb-16" id="oauth">
      <h4>Sign in with Google, Discord or GitHub</h4>
      <p class="faint" style="margin:0 0 14px;line-height:1.6">
        People link one of these on their Account page, then sign in with it instead of their password. No account is ever created this way.
        Register the panel as an app with the service and paste its client ID and secret here.
      </p>
      <div id="oauth-form" class="faint">${skeleton('lines')}</div>
    </div>

    <div class="card mb-16" id="security2"></div>

    <div class="card mb-16" id="status-page">
      <h4>Public server list</h4>
      <p class="faint" style="margin:0 0 14px;line-height:1.6">
        A page anyone with the link can open, no sign-in: which servers are up, who is on, the message of the day and the address to join, with a Join button for games that have one. Good for a Discord channel or a website.
      </p>
      <div id="sp-form" class="faint">${skeleton('lines')}</div>
    </div>

    <div class="card mb-16" id="general">
      <h4>General</h4>
      <div class="form-grid">
        <label><span>Panel name</span><input id="s-name" value="${esc(s.panelName || 'GamePanel')}" /></label>
        <label><span>Port range start</span><input id="s-port-start" type="number" value="${s.portRangeStart}" /></label>
        <label><span>Port range end</span><input id="s-port-end" type="number" value="${s.portRangeEnd}" /></label>
        <label><span>Max crash restarts (per 10 min)</span><input id="s-max-crash" type="number" value="${s.maxCrashRestarts}" /></label>
      </div>
      <div class="checkbox-row"><input type="checkbox" id="s-autorestart" ${s.autoRestart ? 'checked' : ''} /><label for="s-autorestart">Enable crash auto-restart globally</label></div>
      <div class="checkbox-row"><input type="checkbox" id="s-autoupdate" ${s.autoUpdateGames ? 'checked' : ''} /><label for="s-autoupdate">Update Steam games automatically when a new build is out (waits until the server is empty)</label></div>
      <div class="checkbox-row"><input type="checkbox" id="s-geo" ${
        s.geoLookup !== false ? 'checked' : ''
      } /><label for="s-geo">Show sign-in locations in the activity log</label></div>
      <div class="hint">Looks public sign-in IPs up via ipwho.is. Private and LAN addresses are labelled locally and never leave the machine.</div>
      <button class="btn btn-primary mt-16" id="s-save">Save settings</button>
    </div>

    <div class="card mb-16" id="password">
      <h4>Change your password</h4>
      <div class="form-grid">
        <label><span>Current password</span><input id="p-current" type="password" autocomplete="current-password" /></label>
        <label><span>New password</span><input id="p-new" type="password" autocomplete="new-password" /></label>
      </div>
      <button class="btn mt-16" id="p-save">Update password</button>
    </div>
    </div>

    <!-- Stays at the bottom of every tab. -->
    <div class="card settings-system" id="system">
      <h4>System</h4>
      <div class="table-wrap"><table>
        <tr><th>Panel version</th><td>v${esc(state.version || '')}</td></tr>
        <tr><th>Host</th><td>${esc(state.host?.hostname || '')} · ${esc(state.host?.platform || '')}</td></tr>
        <tr><th>CPU</th><td>${esc(state.host?.cpu.model || '')} (${state.host?.cpu.cores} cores)</td></tr>
        <tr><th>Memory</th><td>${fmtBytes(state.host?.memory.total)}</td></tr>
        <tr><th>Uptime</th><td>${fmtDuration((state.host?.uptime || 0) * 1000)}</td></tr>
        <tr><th>Templates loaded</th><td>${state.templates.length}</td></tr>
      </table></div>
      <div class="row mt-16" style="gap:8px">
        <button class="btn" id="s-reload-templates">Reload templates</button>
        <button class="btn" id="s-panel-backup" title="Accounts, settings, keys and player history. Not server files.">Back up panel settings</button>
      </div>
    </div>`;

  $('#s-panel-backup').addEventListener('click', async () => {
    const { promptModal } = await import('../ui/modal.js');
    const password = await promptModal('Back up panel settings', 'Your password', '', { type: 'password', hint: 'The file holds every account, setting and key, so keep it somewhere safe. To restore, stop the panel and unpack it into the data folder.' });
    if (!password) return;
    try {
      const res = await fetch('/api/system/panel-backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement('a'), { href: url, download: /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'gamepanel-settings.tar.gz' });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#n-test').addEventListener('click', async () => {
    try {
      await api('/api/settings/notifications/test', { method: 'POST', body: { discordWebhook: $('#n-webhook').value.trim() } });
      toast('Test message sent. Check the channel.');
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  $('#n-save').addEventListener('click', async () => {
    try {
      await api('/api/settings', {
        method: 'PATCH',
        body: {
          notifications: {
            discordWebhook: $('#n-webhook').value.trim(),
            events: [...document.querySelectorAll('[data-event]')].filter((el) => el.checked).map((el) => el.dataset.event),
          },
        },
      });
      toast('Alerts saved');
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  mountSettingsTabs($('#settings-tabs'), $('#settings-body'), state.route.params.section);

  // Runtime status
  api('/api/system/runtime')
    .then((data) => {
      const el = $('#runtime-info');
      if (!el) return;
      el.innerHTML = data.docker.available
        ? `Docker ${esc(data.docker.info?.version || '')} detected — servers run isolated in containers.`
        : `Docker not found at <span class="mono">${esc(
            data.docker.socket
          )}</span>. Servers run as plain processes and share the host. Install Docker and restart the panel for isolation.`;
    })
    .catch(() => {});

  $('#s-verify').addEventListener('change', async (event) => {
    try {
      await api('/api/settings', { method: 'PATCH', body: { verifyBackups: event.target.checked } });
      toast(event.target.checked ? 'New backups are checked after they are made' : 'Automatic backup checks off');
    } catch (err) {
      toast(err.message, 'error');
      event.target.checked = !event.target.checked;
    }
  });

  renderHttps();
  renderSftp();
  renderExtSettings($('#ext-cards'));
  mountInfraCards();

  $('#s-bpass-save').addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    const value = $('#s-bpass').value;
    if (s.backupPassphraseSet && !(await confirmModal('Change the backup passphrase', 'Encrypted backups will open with the new passphrase only. Make sure you have written it down.', 'Change'))) return;
    btn.disabled = true;
    try {
      await api('/api/settings/backup-passphrase', { method: 'PUT', body: { passphrase: value } });
      s.backupPassphraseSet = true;
      $('#s-bpass').value = '';
      btn.textContent = 'Change';
      toast('Backup passphrase saved');
    } catch (err) {
      toast(err.message, 'error');
    }
    btn.disabled = false;
  });

  $('#s-events').addEventListener('change', async (event) => {
    try {
      await api('/api/settings', { method: 'PATCH', body: { scheduledEvents: event.target.checked } });
      toast(event.target.checked ? 'Scheduled events on' : 'Scheduled events off');
    } catch (err) {
      toast(err.message, 'error');
      event.target.checked = !event.target.checked;
    }
  });

  $('#s-containerize').addEventListener('change', async (event) => {
    try {
      await api('/api/settings', { method: 'PATCH', body: { containerize: event.target.checked } });
      toast(event.target.checked ? 'Containers enabled for new starts' : 'Containers disabled');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  const showUsage = () =>
    api('/api/system')
      .then((sys) => {
        const el = $('#limits-usage');
        if (!el) return;
        const u = sys.overview?.usage || {};
        el.textContent = `In use now: ${+((u.memoryMb || 0) / 1024).toFixed(1)} GB memory by running servers (host has ${fmtBytes(
          sys.host?.memory?.total
        )}), ${fmtBytes(u.diskBytes || 0)} of storage. The host has ${sys.host?.cpu?.cores ?? '?'} CPU cores.`;
      })
      .catch(() => {});
  showUsage();

  $('#l-save').addEventListener('click', async () => {
    try {
      await api('/api/settings', {
        method: 'PATCH',
        body: {
          limits: {
            memoryMb: Math.round(Number($('#l-mem').value) * 1024),
            cpuCores: Number($('#l-cpu').value),
            diskGb: Number($('#l-disk').value),
          },
        },
      });
      toast('Limits saved');
      showUsage();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  renderDiscordBot();

  $('#i-save').addEventListener('click', async () => {
    try {
      await api('/api/settings', {
        method: 'PATCH',
        body: {
          integrations: {
            curseforgeKey: $('#i-curseforge').value,
            steamApiKey: $('#i-steam').value,
            factorio: { username: $('#i-factorio-user').value, token: $('#i-factorio-token').value },
            rustmapsKey: $('#i-rustmaps').value,
            cloudflare: { token: $('#i-cf-token').value, domain: $('#i-cf-domain').value },
          },
        },
      });
      toast('Integrations saved');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#b-enabled').addEventListener('change', async (event) => {
    const enabled = event.target.checked;
    try {
      const body = { enabled };
      // A sensible first guess at the address clients use: the one in the browser now.
      if (enabled && !s.bridge?.publicUrl) body.publicUrl = location.origin;
      const result = await api('/api/bridge/settings', { method: 'PATCH', body });
      s.bridge = { enabled: result.enabled, publicUrl: result.publicUrl };
      state.bridgeEnabled = result.enabled;
      setBridgeNav(result.enabled);
      toast(enabled ? 'Bridge is on. Add people on the Connections page.' : 'Bridge is off');
      if (enabled) location.hash = '#/connections';
    } catch (err) {
      event.target.checked = !enabled;
      toast(err.message, 'error');
    }
  });

  renderSettingsInfra2($('#updates'));
  $('#update-check').addEventListener('click', () => checkForUpdates(true));
  $('#update-channel').addEventListener('change', async (event) => {
    try {
      await api('/api/settings', { method: 'PATCH', body: { updateChannel: event.target.value } });
      toast(event.target.value === 'beta' ? 'Beta channel: you get new features first, and the odd rough edge' : 'Stable channel: tagged releases only');
      checkForUpdates(true);
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  checkForUpdates(false);

  $('#s-save').addEventListener('click', async () => {
    try {
      await api('/api/settings', {
        method: 'PATCH',
        body: {
          panelName: $('#s-name').value,
          portRangeStart: Number($('#s-port-start').value),
          portRangeEnd: Number($('#s-port-end').value),
          maxCrashRestarts: Number($('#s-max-crash').value),
          autoRestart: $('#s-autorestart').checked,
          autoUpdateGames: $('#s-autoupdate').checked,
          geoLookup: $('#s-geo').checked,
        },
      });
      $('#brand-name').textContent = $('#s-name').value;
      toast('Settings saved');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#p-save').addEventListener('click', async () => {
    try {
      await api('/api/auth/password', {
        method: 'POST',
        body: { currentPassword: $('#p-current').value, newPassword: $('#p-new').value },
      });
      toast('Password updated');
      $('#p-current').value = '';
      $('#p-new').value = '';
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#s-reload-templates').addEventListener('click', async () => {
    const data = await api('/api/templates/reload', { method: 'POST', body: {} });
    await loadTemplates();
    toast(`${data.count} templates loaded`);
  });

  renderCloudForm();
  renderNodeCopiesForm();
  renderStatusPageForm();
  renderOauthForm();
  renderSecuritySettings($('#security2'));
}

/* ---------------------------------------------------- public status page */

async function renderOauthForm() {
  const host = $('#oauth-form');
  if (!host) return;
  const data = await api('/api/settings/oauth').catch((err) => ({ error: err.message }));
  if (!host.isConnected) return;
  if (data.error) {
    host.textContent = data.error;
    return;
  }
  host.classList.remove('faint');
  host.innerHTML = `
    <label class="field"><span>Panel address people use</span><input id="oa-url" value="${esc(data.publicUrl)}" placeholder="${esc(location.origin)}" /><div class="hint">Leave empty to use the address this page is open on. Google only accepts https:// addresses (or localhost).</div></label>
    ${data.providers
      .map(
        (p) => `<div class="oauth-provider">
          <div class="row" style="gap:8px;align-items:center;margin-bottom:8px">
            <b style="flex:1">${esc(p.label)} ${p.clientId && p.hasSecret ? '<span class="badge accent">On</span>' : ''}</b>
            <a class="btn btn-sm btn-ghost" href="${esc(p.console)}" target="_blank" rel="noopener">${icon('external', 12)} Developer console</a>
          </div>
          <div class="form-grid">
            <label><span>Client ID</span><input data-oa-id="${esc(p.id)}" value="${esc(p.clientId)}" autocomplete="off" /></label>
            <label><span>Client secret</span><input data-oa-secret="${esc(p.id)}" type="password" placeholder="${p.hasSecret ? 'Saved (leave empty to keep)' : ''}" autocomplete="off" /></label>
          </div>
          <div class="hint" style="margin-top:-6px">Redirect URL to register: <span class="mono" style="overflow-wrap:anywhere">${esc(p.redirectUri)}</span></div>
        </div>`
      )
      .join('')}
    <div class="oauth-provider">
      <div class="checkbox-row"><input type="checkbox" id="oa-steam" ${data.steam?.enabled ? 'checked' : ''} /><label for="oa-steam"><b>Steam</b> (no keys needed, but the panel address above must be filled in)</label></div>
    </div>
    <button class="btn btn-primary mt-16" id="oa-save">Save sign-in providers</button>`;
  $('#oa-save').addEventListener('click', async () => {
    const body = { publicUrl: $('#oa-url').value, steam: { enabled: $('#oa-steam').checked } };
    for (const p of data.providers) {
      const clientId = $(`[data-oa-id="${p.id}"]`).value.trim();
      const clientSecret = $(`[data-oa-secret="${p.id}"]`).value.trim();
      body[p.id] = clientId ? { clientId, ...(clientSecret ? { clientSecret } : {}) } : { clear: true };
    }
    try {
      await api('/api/settings/oauth', { method: 'PUT', body });
      toast('Sign-in providers saved');
      renderOauthForm();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

async function renderStatusPageForm() {
  const host = $('#sp-form');
  if (!host) return;
  let sp;
  try {
    sp = (await api('/api/status-page')).settings;
  } catch (err) {
    host.textContent = err.message;
    return;
  }
  if (!host.isConnected) return;
  const link = sp.slug ? `${location.origin}/status/${sp.slug}` : '';
  const picked = new Set(sp.servers);
  host.classList.remove('faint');
  host.innerHTML = `
    <div class="checkbox-row"><input type="checkbox" id="sp-enabled" ${sp.enabled ? 'checked' : ''} /><label for="sp-enabled">Turn on the server list</label></div>
    ${
      link
        ? `<div class="row mt-16"><span class="mono" style="overflow-wrap:anywhere">${esc(link)}</span>
             <button class="btn btn-sm" id="sp-copy">Copy link</button>
             <a class="btn btn-sm" href="${esc(link)}" target="_blank" rel="noopener">Open</a>
             <button class="btn btn-sm btn-ghost" id="sp-new" title="The old link stops working">New link</button></div>`
        : ''
    }
    <div class="form-grid mt-16">
      <label><span>Title</span><input id="sp-title" value="${esc(sp.title)}" placeholder="${esc(document.title)}" /></label>
      <label><span>Address players use</span><input id="sp-host" value="${esc(sp.host)}" placeholder="play.example.com or your public IP" /><div class="hint">Shown with each server's port. Empty uses the address the page was opened on.</div></label>
    </div>
    <label class="field"><span>Description</span><input id="sp-desc" value="${esc(sp.description)}" placeholder="Optional, e.g. rules" /></label>
    <div class="form-grid">
      <label><span>Discord invite</span><input id="sp-discord" value="${esc(sp.links?.discord || '')}" placeholder="https://discord.gg/…" /></label>
      <label><span>Vote link</span><input id="sp-vote" value="${esc(sp.links?.vote || '')}" placeholder="https://… (a server list site)" /></label>
      <label><span>Website</span><input id="sp-website" value="${esc(sp.links?.website || '')}" placeholder="https://…" /></label>
    </div>
    <div class="field-label">Servers on the page</div>
    <div class="sp-servers">${
      state.servers.filter((x) => !x.node).length
        ? state.servers
            .filter((x) => !x.node)
            .map(
              (x) => `<div class="sp-server">
                <label class="perm-row"><input type="checkbox" data-sp-server="${esc(x.id)}" ${picked.has(x.id) ? 'checked' : ''} /><span>${esc(x.name)}</span></label>
                <input data-sp-blurb="${esc(x.id)}" value="${esc(sp.blurbs?.[x.id] || '')}" placeholder="A line about it (optional), e.g. Semi-vanilla, no resets" maxlength="200" />
              </div>`
            )
            .join('')
        : '<span class="faint">No servers yet</span>'
    }</div>
    <div class="checkbox-row mt-16"><input type="checkbox" id="sp-players" ${sp.showPlayers ? 'checked' : ''} /><label for="sp-players">Show the names of players who are on</label></div>
    <div class="checkbox-row"><input type="checkbox" id="sp-address" ${sp.showAddress ? 'checked' : ''} /><label for="sp-address">Show the address to join</label></div>
    <div class="checkbox-row"><input type="checkbox" id="sp-motd" ${sp.showMotd !== false ? 'checked' : ''} /><label for="sp-motd">Show Minecraft's message of the day</label></div>
    <div class="field-label mt-16">Your look</div>
    <div class="sp-brand">
      <div class="sp-logo">${sp.logo ? `<img src="/api/public/status/${esc(sp.slug)}/logo?v=${sp.logo.v}" alt="Logo" />` : '<span class="faint">No logo</span>'}</div>
      <div class="row" style="gap:8px">
        <label class="btn btn-sm" style="margin:0">Upload logo<input type="file" id="sp-logo-file" accept="image/png,image/jpeg,image/webp" class="hidden" /></label>
        ${sp.logo ? '<button class="btn btn-sm btn-ghost" id="sp-logo-remove">Remove</button>' : ''}
        <label style="margin:0;display:flex;align-items:center;gap:8px"><span style="margin:0">Accent</span><input type="color" id="sp-accent" value="${esc(sp.accent || '#c6f432')}" style="width:44px;height:32px;padding:2px" /></label>
        <button class="btn btn-sm btn-ghost" id="sp-accent-reset" title="Back to GamePanel's lime">Default colour</button>
      </div>
    </div>
    <div class="hint">PNG, JPEG or WebP up to 512 KB. It replaces the GamePanel badge and the tab icon.</div>
    <div class="checkbox-row"><input type="checkbox" id="sp-badge" ${sp.hideBadge ? 'checked' : ''} /><label for="sp-badge">Hide the GamePanel badge when there is no logo</label></div>
    <button class="btn btn-primary mt-16" id="sp-save">Save server list</button>`;

  const save = async (extra = {}) => {
    try {
      await api('/api/status-page', {
        method: 'PATCH',
        body: {
          enabled: $('#sp-enabled').checked,
          title: $('#sp-title').value,
          description: $('#sp-desc').value,
          host: $('#sp-host').value,
          servers: [...document.querySelectorAll('[data-sp-server]')].filter((el) => el.checked).map((el) => el.dataset.spServer),
          showPlayers: $('#sp-players').checked,
          showAddress: $('#sp-address').checked,
          showMotd: $('#sp-motd').checked,
          accent: accentTouched ? $('#sp-accent').value : sp.accent || '',
          hideBadge: $('#sp-badge').checked,
          links: { discord: $('#sp-discord').value, vote: $('#sp-vote').value, website: $('#sp-website').value },
          blurbs: Object.fromEntries([...document.querySelectorAll('[data-sp-blurb]')].map((el) => [el.dataset.spBlurb, el.value])),
          ...extra,
        },
      });
      toast(extra.newLink ? 'New link made. The old one no longer works.' : 'Server list saved');
      renderStatusPageForm();
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  let accentTouched = false;
  $('#sp-accent').addEventListener('input', () => (accentTouched = true));
  $('#sp-accent-reset').addEventListener('click', () => {
    accentTouched = false;
    sp.accent = '';
    $('#sp-accent').value = '#c6f432';
    save();
  });
  $('#sp-logo-file').addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 512 * 1024) return toast('The logo must be at most 512 KB', 'error');
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api('/api/status-page/logo', { method: 'PUT', body: { image: reader.result } });
        toast('Logo uploaded');
        renderStatusPageForm();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    reader.readAsDataURL(file);
  });
  $('#sp-logo-remove')?.addEventListener('click', async () => {
    await api('/api/status-page/logo', { method: 'DELETE' }).catch((err) => toast(err.message, 'error'));
    renderStatusPageForm();
  });
  $('#sp-save').addEventListener('click', () => save());
  $('#sp-copy')?.addEventListener('click', (e) => copyToClipboard(link, e.currentTarget));
  $('#sp-new')?.addEventListener('click', async () => {
    if (await confirmModal('New status page link', 'Anyone using the old link will get "not found". Continue?', 'New link')) save({ newLink: true });
  });
}

/* --------------------------------------------------------- cloud backups */

const CLOUD_PRESETS = {
  b2: { label: 'Backblaze B2', endpoint: 'https://s3.us-west-004.backblazeb2.com', hint: 'B2: Buckets, then the bucket\'s Endpoint. Keys under Application Keys.' },
  r2: { label: 'Cloudflare R2', endpoint: 'https://<account id>.r2.cloudflarestorage.com', hint: 'R2: Manage R2 API Tokens gives the endpoint and both keys.' },
  s3: { label: 'Amazon S3', endpoint: 'https://s3.us-east-1.amazonaws.com', hint: 'Use the region your bucket is in.' },
  wasabi: { label: 'Wasabi', endpoint: 'https://s3.eu-central-1.wasabisys.com', hint: 'Use the service URL for your bucket\'s region.' },
  other: { label: 'MinIO or other', endpoint: 'https://minio.example.com', hint: 'Any S3-compatible server.' },
};

async function renderNodeCopiesForm() {
  const host = $('#node-copies-form');
  if (!host) return;
  let data;
  try {
    data = await api('/api/node-backups');
  } catch (err) {
    host.textContent = err.message;
    return;
  }
  if (!host.isConnected) return;
  const c = data.settings;
  const stored = data.stored || [];
  host.classList.remove('faint');
  host.innerHTML = c.nodes.length
    ? `
    <div class="form-grid">
      <label><span>Keep the copies on</span><select id="nb-node">${c.nodes.map((n) => `<option value="${esc(n.id)}" ${n.id === c.nodeId ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}</select></label>
      <label><span>Copies to keep per server</span><input id="nb-keep" type="number" min="0" value="${Number(c.keep) || 0}" /><div class="hint">0 keeps every copy.</div></label>
    </div>
    <div class="checkbox-row"><input type="checkbox" id="nb-on" ${c.enabled ? 'checked' : ''} /><label for="nb-on">Copy every new archive backup there</label></div>
    <div class="hint">Incremental backups are not copied. Copies already there can be brought back from each server's Backups tab.</div>
    <button class="btn mt-16" id="nb-save">Save</button>
    ${stored.length ? `<div class="hint mt-16">This machine keeps ${stored.reduce((n, x) => n + x.count, 0)} backup copies (${fmtBytes(stored.reduce((n, x) => n + x.bytes, 0))}) for other panels.</div>` : ''}`
    : `<div class="faint">Add a node on the <a href="#/nodes">Nodes</a> page first.</div>${stored.length ? `<div class="hint mt-8">This machine keeps ${stored.reduce((n, x) => n + x.count, 0)} backup copies (${fmtBytes(stored.reduce((n, x) => n + x.bytes, 0))}) for other panels.</div>` : ''}`;
  host.querySelector('#nb-save')?.addEventListener('click', async () => {
    try {
      await api('/api/node-backups', { method: 'PATCH', body: { nodeId: $('#nb-node').value, keep: Number($('#nb-keep').value) || 0, enabled: $('#nb-on').checked } });
      toast('Saved');
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

const CLOUD_TARGETS = { s3: 'S3 bucket', gdrive: 'Google Drive', dropbox: 'Dropbox', sftp: 'SFTP server' };

async function renderCloudForm() {
  const host = $('#cloud-form');
  if (!host) return;
  let c;
  let oauth = {};
  try {
    c = (await api('/api/cloud-backups')).settings;
    oauth = await api('/api/cloud-backups/oauth/redirect-uri');
  } catch (err) {
    host.textContent = err.message;
    return;
  }
  if (!host.isConnected) return;
  const preset = Object.entries(CLOUD_PRESETS).find(([, p]) => c.endpoint && c.endpoint.includes(p.endpoint.split('.').slice(-2).join('.')))?.[0] || (c.endpoint ? 'other' : 'b2');
  host.classList.remove('faint');
  const oauthBox = (id, label, steps) => `
    <div class="target-box" data-target="${id}">
      <div class="hint" style="line-height:1.6">${steps}</div>
      <div class="form-grid mt-8">
        <label><span>${label} client ID</span><input id="${id}-client" value="${esc(c[id].clientId)}" autocomplete="off" /></label>
        <label><span>${label} client secret</span><input id="${id}-secret" type="password" autocomplete="new-password" placeholder="${c[id].clientSecretSet ? 'Saved. Type to replace' : ''}" /></label>
      </div>
      <div class="row mt-8">
        <button class="btn" id="${id}-connect">${c[id].connected ? 'Reconnect' : 'Connect'} ${label}</button>
        ${c[id].connected ? `<button class="btn btn-ghost" id="${id}-disconnect">Disconnect</button><span class="faint">Connected</span>` : '<span class="faint">Not connected yet. Save, then connect.</span>'}
      </div>
    </div>`;
  host.innerHTML = `
    <div class="form-grid">
      <label><span>Copy backups to</span><select id="c-provider">${Object.entries(CLOUD_TARGETS)
        .map(([k, label]) => `<option value="${k}" ${k === c.provider ? 'selected' : ''}>${label}</option>`)
        .join('')}</select></label>
      <label><span>Folder to keep them in</span><input id="c-prefix" value="${esc(c.prefix)}" placeholder="gamepanel/" /></label>
      <label><span>Copies to keep per server</span><input id="c-keep" type="number" min="0" value="${Number(c.keep) || 0}" /><div class="hint">0 keeps every copy.</div></label>
    </div>

    <div data-for="s3">
      <div class="form-grid mt-16">
        <label><span>Provider</span><select id="c-preset">${Object.entries(CLOUD_PRESETS)
          .map(([k, p]) => `<option value="${k}" ${k === preset ? 'selected' : ''}>${esc(p.label)}</option>`)
          .join('')}</select></label>
        <label><span>Endpoint</span><input id="c-endpoint" value="${esc(c.endpoint)}" placeholder="${esc(CLOUD_PRESETS[preset].endpoint)}" /></label>
        <label><span>Bucket</span><input id="c-bucket" value="${esc(c.bucket)}" /></label>
        <label><span>Region</span><input id="c-region" value="${esc(c.region)}" placeholder="${esc(c.regionGuess || 'from the endpoint')}" /></label>
        <label><span>Access key ID</span><input id="c-key" value="${esc(c.accessKeyId)}" autocomplete="off" /></label>
        <label><span>Secret access key</span><input id="c-secret" type="password" autocomplete="new-password" placeholder="${c.hasSecret ? 'Saved. Type to replace' : ''}" /></label>
      </div>
      <div class="hint" id="c-hint">${esc(CLOUD_PRESETS[preset].hint)} Use a key that can only reach this one bucket.</div>
      <div class="checkbox-row mt-16"><input type="checkbox" id="c-path" ${c.pathStyle ? 'checked' : ''} /><label for="c-path">Path-style addresses (leave on unless your provider says otherwise)</label></div>
    </div>

    <div data-for="gdrive" class="mt-16">
      ${oauthBox(
        'gdrive',
        'Google Drive',
        `Uses your own Google app, so nothing is shared with anyone else. In the <a href="${esc(oauth.consoles?.gdrive)}" target="_blank" rel="noopener">Google Cloud console</a>: enable the Drive API,
         create an OAuth client of type <b>Web application</b>, and add <code>${esc(oauth.redirectUri)}</code> as an authorised redirect URI. Paste its client ID and secret here.
         The panel can only see the files and folders it makes itself.`
      )}
    </div>

    <div data-for="dropbox" class="mt-16">
      ${oauthBox(
        'dropbox',
        'Dropbox',
        `Uses your own Dropbox app. In the <a href="${esc(oauth.consoles?.dropbox)}" target="_blank" rel="noopener">Dropbox app console</a>: create an app with <b>Scoped access</b> and <b>App folder</b>,
         turn on <code>files.content.write</code> and <code>files.content.read</code> under Permissions, and add <code>${esc(oauth.redirectUri)}</code> as a redirect URI. Paste the app key and secret here.
         Backups land in Apps/&lt;your app&gt;/.`
      )}
    </div>

    <div data-for="sftp" class="mt-16">
      <div class="form-grid">
        <label><span>Host</span><input id="f-host" value="${esc(c.sftp.host)}" placeholder="backup.example.com" /></label>
        <label><span>Port</span><input id="f-port" type="number" min="1" max="65535" value="${Number(c.sftp.port) || 22}" /></label>
        <label><span>User name</span><input id="f-user" value="${esc(c.sftp.username)}" autocomplete="off" /></label>
        <label><span>Password</span><input id="f-pass" type="password" autocomplete="new-password" placeholder="${c.sftp.passwordSet ? 'Saved. Type to replace' : 'Or use a key below'}" /></label>
        <label><span>Private key (optional)</span><textarea id="f-key" rows="4" autocomplete="off" spellcheck="false" placeholder="${c.sftp.privateKeySet ? 'Saved. Paste to replace' : '-----BEGIN OPENSSH PRIVATE KEY-----'}"></textarea></label>
        <label><span>Key passphrase</span><input id="f-phrase" type="password" autocomplete="new-password" placeholder="${c.sftp.passphraseSet ? 'Saved. Type to replace' : 'Only if the key has one'}" /></label>
      </div>
      <div class="hint">Needs the OpenSSH client (<code>sftp</code>) on this machine. The server's key is remembered the first time and a changed key is refused. The folder above is relative to the login's home folder.</div>
      ${c.sftp.privateKeySet ? '<button class="btn btn-ghost mt-8" id="f-clearkey">Forget the saved key</button>' : ''}
    </div>

    <div class="checkbox-row mt-16"><input type="checkbox" id="c-enabled" ${c.enabled ? 'checked' : ''} /><label for="c-enabled">Copy new backups there</label></div>
    <div class="row mt-16">
      <button class="btn" id="c-test">Test connection</button>
      <button class="btn btn-primary" id="c-save">Save cloud backups</button>
      <span class="faint" id="c-status"></span>
    </div>`;

  const val = (id) => $(id).value.trim();
  const values = () => ({
    provider: $('#c-provider').value,
    prefix: val('#c-prefix'),
    keep: Number($('#c-keep').value) || 0,
    endpoint: val('#c-endpoint'),
    bucket: val('#c-bucket'),
    region: val('#c-region'),
    accessKeyId: val('#c-key'),
    secretAccessKey: val('#c-secret'),
    pathStyle: $('#c-path').checked,
    gdrive: { clientId: val('#gdrive-client'), clientSecret: val('#gdrive-secret') },
    dropbox: { clientId: val('#dropbox-client'), clientSecret: val('#dropbox-secret') },
    sftp: { host: val('#f-host'), port: Number($('#f-port').value) || 22, username: val('#f-user'), password: $('#f-pass').value, privateKey: $('#f-key').value.trim(), passphrase: $('#f-phrase').value },
  });
  const showTarget = () => {
    const now = $('#c-provider').value;
    host.querySelectorAll('[data-for]').forEach((el) => el.classList.toggle('hidden', el.dataset.for !== now));
  };
  showTarget();
  $('#c-provider').addEventListener('change', showTarget);

  $('#c-preset').addEventListener('change', (event) => {
    const p = CLOUD_PRESETS[event.target.value];
    $('#c-endpoint').placeholder = p.endpoint;
    $('#c-hint').textContent = p.hint;
    $('#c-path').checked = event.target.value !== 's3';
  });
  const save = async (extra = {}) => {
    const { settings } = await api('/api/cloud-backups', { method: 'PATCH', body: { ...values(), enabled: $('#c-enabled').checked, ...extra } });
    return settings;
  };
  for (const id of ['gdrive', 'dropbox']) {
    $(`#${id}-connect`).addEventListener('click', async () => {
      try {
        await save({ enabled: false });
        location.href = `/api/cloud-backups/oauth/${id}/start`;
      } catch (err) {
        toast(err.message, 'error');
      }
    });
    $(`#${id}-disconnect`)?.addEventListener('click', async () => {
      try {
        await save({ enabled: false, [id]: { disconnect: true } });
        toast('Disconnected');
        renderCloudForm();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }
  $('#f-clearkey')?.addEventListener('click', async () => {
    try {
      await save({ sftp: { clearKey: true } });
      toast('Key removed');
      renderCloudForm();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  $('#c-test').addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    btn.disabled = true;
    $('#c-status').innerHTML = '<span class="spinner"></span> Writing a test file…';
    try {
      const result = await api('/api/cloud-backups/test', { method: 'POST', body: values() });
      $('#c-status').textContent = `Works (${result.detail}).`;
    } catch (err) {
      $('#c-status').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
  $('#c-save').addEventListener('click', async () => {
    try {
      const settings = await save();
      toast(settings.enabled ? 'Cloud backups on. New backups are copied there.' : 'Cloud backup settings saved');
      renderCloudForm();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

/* --------------------------------------------------------------- updates */

async function checkForUpdates(interactive) {
  const status = $('#update-status');
  const detail = $('#update-detail');
  if (!status) return;
  status.innerHTML = '<span class="spinner"></span> Checking…';
  detail.innerHTML = '';

  let data;
  try {
    data = await api('/api/system/update');
  } catch (err) {
    status.textContent = err.message;
    return;
  }
  if (!status.isConnected) return; // the user left Settings while it was checking
  if (data.channel && $('#update-channel')) {
    $('#update-channel').value = data.channel;
    $('#update-channel-hint').textContent =
      data.mode === 'git' ? (data.channel === 'beta' ? 'Follows every change on main.' : 'Follows the newest release tag.') : data.channel === 'beta' ? 'Includes pre-releases.' : '';
  }

  if (!data.supported) {
    status.textContent = data.reason;
    return;
  }
  if (data.error) {
    status.textContent = data.error;
    return;
  }

  const release = data.mode === 'release';
  const current = release
    ? `v${data.version}`
    : data.current
      ? `${data.current.commit} · ${fmtTime(Date.parse(data.current.date))}`
      : `v${data.version}`;
  if (!data.updateAvailable) {
    status.innerHTML = release ? `Up to date — ${esc(current)}` : `Up to date — v${esc(data.version)} (${esc(current)})`;
    if (data.note) status.innerHTML += ` <span class="faint">${esc(data.note)}</span>`;
    return;
  }

  if (release) {
    status.innerHTML = `<b>Version ${esc(data.latest)} is available</b> — you are on ${esc(current)}`;
    detail.innerHTML = `
      <div class="card" style="background:rgba(74,222,128,.06)">
        ${data.notes ? `<pre class="update-notes">${esc(data.notes)}</pre>` : ''}
        ${data.url ? `<a href="${esc(data.url)}" target="_blank" rel="noopener">Release notes on GitHub</a>` : ''}
        <div><button class="btn btn-primary mt-16" id="update-apply">Update and restart</button></div>
      </div>`;
  } else {
    status.innerHTML = `<b>${data.behind} update${data.behind === 1 ? '' : 's'} available</b> — you are on ${esc(current)}`;
    detail.innerHTML = `
    <div class="card" style="background:rgba(74,222,128,.06)">
      <div class="table-wrap"><table>
        ${(data.commits || [])
          .map(
            (c) => `<tr><td class="mono faint nowrap" style="width:80px">${esc(c.commit)}</td>
                      <td>${esc(c.subject)}</td>
                      <td class="faint nowrap">${fmtTime(Date.parse(c.date))}</td></tr>`
          )
          .join('')}
      </table></div>
      <button class="btn btn-primary mt-16" id="update-apply">Update and restart</button>
    </div>`;
  }

  $('#update-apply').addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    if (!(await confirmModal('Update the panel', 'The panel will restart. Containerised game servers keep running; plain processes are stopped and restarted.', 'Update'))) return;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Updating…';
    try {
      const result = await api('/api/system/update', { method: 'POST', body: {} });
      detail.innerHTML = `<div class="card">Updated ${result.from ? `${esc(result.from)} → ` : ''}${esc(result.to)}. Waiting for the panel to come back…</div>`;
      waitForPanel();
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Update and restart';
    }
  });
}

/** Poll /api/status after an update until the new panel answers, then reload. */
function waitForPanel(attempt = 0) {
  setTimeout(async () => {
    try {
      await api('/api/status');
      toast('Panel updated — reloading');
      setTimeout(() => location.reload(), 800);
    } catch {
      if (attempt < 40) waitForPanel(attempt + 1);
      else toast('The panel did not come back. Check its log in the data folder (logs/), or journalctl -u gamepanel on Linux.', 'error', 15000);
    }
  }, 2000);
}

/** Slash commands in Discord: /status, /players, /whois, /start, /stop, /restart. */
async function renderDiscordBot() {
  const host = $('#db-body');
  if (!host) return;
  const st = await api('/api/settings/discord-bot').catch(() => null);
  if (!st || !host.isConnected) return;
  const pill = { online: `<span class="badge accent">Online as ${esc(st.user || 'bot')}</span>`, connecting: '<span class="badge warn">Connecting…</span>', error: '<span class="badge bad">Not connected</span>', off: '<span class="badge">Off</span>' }[st.status] || '';
  host.classList.remove('faint');
  host.innerHTML = `
    <p class="faint" style="margin:0 0 12px">Lets your Discord use <span class="mono">/status</span>, <span class="mono">/players</span>, <span class="mono">/whois</span>, <span class="mono">/start</span>, <span class="mono">/stop</span> and <span class="mono">/restart</span>. It connects out to Discord, so no port needs opening.</p>
    <div style="margin-bottom:12px">${pill}${st.error ? ` <span class="faint">${esc(st.error)}</span>` : ''}${st.notice ? ` <span class="faint">${esc(st.notice)}</span>` : ''}${st.invite ? ` <a href="${esc(st.invite)}" target="_blank" rel="noopener">Add the bot to your Discord</a>` : ''}</div>
    <div class="form-grid">
      <label><span>Bot token</span><input id="db-token" type="password" placeholder="${st.configured ? 'Saved (leave empty to keep)' : 'From discord.com/developers'}" autocomplete="off" /></label>
      <label><span>Who can start/stop (Discord user IDs)</span><input id="db-controllers" value="${esc(st.controllers)}" placeholder="123456789012345678, …" /></label>
    </div>
    <div class="hint">Create an application at discord.com/developers, add a Bot, copy its token here. Everyone in your Discord can use /status, /players and /whois. Only the user IDs listed can start, stop or restart (right-click a user with Developer Mode on, then Copy User ID).</div>
    <div class="row mt-16" style="gap:8px">
      <button class="btn" id="db-save">Save</button>
      ${st.configured ? '<button class="btn btn-ghost" id="db-off">Turn off</button>' : ''}
    </div>
    <div id="sb-body" class="mt-16"></div>`;
  renderStatusBots();
  const save = async (body) => {
    try {
      await api('/api/settings/discord-bot', { method: 'PUT', body });
      toast(body.token === '' ? 'Discord bot turned off' : 'Saved. Connecting to Discord…');
      setTimeout(renderDiscordBot, 2500);
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  $('#db-save').addEventListener('click', () => {
    const token = $('#db-token').value.trim();
    save({ controllers: $('#db-controllers').value, ...(token ? { token } : {}) });
  });
  $('#db-off')?.addEventListener('click', () => save({ token: '', controllers: $('#db-controllers').value }));
}

/* ----------------------------------------------------------------- HTTPS */

async function renderHttps() {
  const body = $('#tls-body');
  if (!body) return;
  let st;
  try {
    st = await api('/api/settings/https');
  } catch (err) {
    body.innerHTML = `<span class="faint">${esc(err.message)}</span>`;
    return;
  }
  if (!body.isConnected) return;
  const s = st.settings;
  const cert = st.certificate;
  const days = cert ? Math.round((cert.notAfter - Date.now()) / 86_400_000) : null;
  $('#tls-on').checked = s.enabled;
  const url = s.domain ? `https://${s.domain}${s.port === 443 ? '' : `:${s.port}`}` : '';
  body.innerHTML = `
    <div class="faint" style="margin-bottom:12px">A free certificate from Let's Encrypt, renewed by itself, so the panel opens at <span class="mono">https://your.domain</span>: needed for passkeys and the phone app away from home. Point the domain at this machine first.</div>
    ${
      cert
        ? `<div class="filter-note mb-16">${st.listening ? `${icon('check', 12)} Serving <a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>` : 'Certificate ready, HTTPS off'} · ${esc(cert.issuer)} · ${days} days left, renews ${esc(fmtTime(cert.renewAt))}</div>`
        : ''
    }
    <div class="form-grid">
      <label><span>Domain</span><input id="tls-domain" value="${esc(s.domain)}" placeholder="panel.example.com" spellcheck="false" /></label>
      <label><span>Email for expiry notices</span><input id="tls-email" value="${esc(s.email)}" placeholder="you@example.com" /></label>
      <label><span>Prove the domain with</span><select id="tls-method">
        <option value="http" ${s.method !== 'cloudflare' ? 'selected' : ''}>Port 80 (this machine answers)</option>
        <option value="cloudflare" ${s.method === 'cloudflare' ? 'selected' : ''}>Cloudflare DNS (no port 80 needed)</option>
      </select></label>
      <label><span>HTTPS port</span><input id="tls-port" type="number" min="1" max="65535" value="${s.port}" /></label>
    </div>
    <div class="checkbox-row mt-16"><input type="checkbox" id="tls-redirect" ${s.redirect ? 'checked' : ''} /><label for="tls-redirect">Send plain-HTTP visits to this domain to HTTPS (the IP address and port ${st.httpPort} keep working)</label></div>
    <div class="checkbox-row"><input type="checkbox" id="tls-staging" ${s.staging ? 'checked' : ''} /><label for="tls-staging">Use Let's Encrypt's test service (for trying it out; browsers will not trust it)</label></div>
    <div class="hint">Port 80 has to reach this machine for Let's Encrypt to check it (forward it on your router; the panel only listens there while it gets a certificate). Ports below 1024 may need extra rights for the panel's service. The Cloudflare method uses the token under Integrations.</div>
    <div class="row mt-16" style="gap:8px">
      <button class="btn" id="tls-save">Save</button>
      <button class="btn btn-primary" id="tls-issue" ${st.issuing ? 'disabled' : ''}>${st.issuing ? '<span class="spinner"></span> Getting a certificate…' : cert ? 'Renew now' : 'Get a certificate'}</button>
    </div>
    ${st.lastError ? `<div class="hint" style="color:var(--danger)">${esc(st.lastError)}</div>` : ''}
    ${st.log?.length ? `<pre class="tls-log">${esc(st.log.map((l) => l.line).join('\n'))}</pre>` : ''}`;

  const values = () => ({
    enabled: $('#tls-on').checked,
    domain: $('#tls-domain').value,
    email: $('#tls-email').value,
    method: $('#tls-method').value,
    port: Number($('#tls-port').value),
    redirect: $('#tls-redirect').checked,
    staging: $('#tls-staging').checked,
  });
  const save = async (quiet) => {
    try {
      await api('/api/settings/https', { method: 'PUT', body: values() });
      if (!quiet) toast('HTTPS settings saved');
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  };
  $('#tls-save').onclick = async () => {
    if (await save()) renderHttps();
  };
  $('#tls-on').onchange = async () => {
    if (await save(true)) {
      toast($('#tls-on').checked ? (cert ? 'HTTPS is on' : 'HTTPS is on: get a certificate to start it') : 'HTTPS is off');
      renderHttps();
    } else $('#tls-on').checked = !$('#tls-on').checked;
  };
  $('#tls-issue').onclick = async () => {
    if (!(await save(true))) return;
    await api('/api/settings/https/issue', { method: 'POST', body: {} }).catch((err) => toast(err.message, 'error'));
    // Watch it: an order takes from a few seconds to a minute.
    const poll = async () => {
      const next = await api('/api/settings/https').catch(() => null);
      if (!$('#tls-body')) return;
      if (next?.issuing) setTimeout(poll, 2000);
      else {
        if (next?.lastError) toast(next.lastError, 'error', 9000);
        else if (next?.certificate) toast('Certificate ready');
        renderHttps();
      }
    };
    renderHttps();
    setTimeout(poll, 1500);
  };
}

/* ------------------------------------------------------------------ SFTP */

async function renderSftp() {
  const body = $('#sftp-body');
  if (!body) return;
  const st = await api('/api/settings/sftp').catch((err) => ({ error: err.message }));
  if (!body.isConnected) return;
  if (st.error) {
    body.innerHTML = `<span class="faint">${esc(st.error)}</span>`;
    return;
  }
  $('#sftp-on').checked = st.settings.enabled;
  body.innerHTML = `
    <div class="faint" style="margin-bottom:12px">FileZilla, WinSCP and other SFTP apps sign in with panel accounts (and the authenticator code, for accounts that have one) and see the server folders each account may browse. Changing files needs "Upload, edit and delete files". There is no shell: SFTP only.</div>
    ${st.listening ? `<div class="filter-note mb-16">${icon('check', 12)} Listening on port ${st.listening}. Host key <span class="mono">${esc(st.fingerprint || '')}</span></div>` : ''}
    <div class="row" style="gap:8px;align-items:flex-end">
      <label class="field" style="margin:0;width:140px"><span>Port</span><input type="number" id="sftp-port" min="1" max="65535" value="${st.settings.port}" /></label>
      <button class="btn" id="sftp-save">Save</button>
    </div>
    <div class="hint">Open this port on the firewall (or router) to use it from elsewhere. Usernames: <span class="mono">alice</span> for every server, or <span class="mono">alice.&lt;server id&gt;</span> for one.</div>`;
  const save = async () => {
    try {
      await api('/api/settings/sftp', { method: 'PUT', body: { enabled: $('#sftp-on').checked, port: Number($('#sftp-port').value) } });
      toast($('#sftp-on').checked ? 'SFTP is on' : 'SFTP is off');
    } catch (err) {
      toast(err.message, 'error');
    }
    renderSftp();
  };
  $('#sftp-on').onchange = save;
  $('#sftp-save').onclick = save;
}

/* ------------------------------------------------- players in Discord status */

async function renderStatusBots() {
  const box = $('#sb-body');
  if (!box) return;
  const data = await api('/api/settings/status-bots').catch(() => null);
  if (!data || !box.isConnected) return;
  const servers = state.servers.filter((x) => !x.node);
  const serverOptions = (selected) => servers.map((x) => `<option value="${esc(x.id)}" ${x.id === selected ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  const styleOptions = (selected) =>
    [
      ['custom', 'Just the text'],
      ['playing', 'Playing …'],
      ['watching', 'Watching …'],
    ]
      .map(([v, l]) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${l}</option>`)
      .join('');
  const pill = (b) => ({ online: `<span class="badge accent">Online${b.user ? ` as ${esc(b.user)}` : ''}</span>`, connecting: '<span class="badge warn">Connecting…</span>', error: `<span class="badge bad">${esc(b.error || 'Not connected')}</span>` })[b.status] || '<span class="badge">Off</span>';
  const m = data.main;
  box.innerHTML = `
    <h4 style="margin:0 0 6px">Players in the bot's status</h4>
    <p class="faint" style="margin:0 0 10px">Shows something like <b>25/200 players</b> under the bot's name in your Discord's member list, updated every 20 seconds.</p>
    <div class="form-grid">
      <label><span>Show</span><select id="sb-mode">
        <option value="off" ${m.mode === 'off' ? 'selected' : ''}>Nothing</option>
        <option value="all" ${m.mode === 'all' ? 'selected' : ''}>All servers together</option>
        <option value="server" ${m.mode === 'server' ? 'selected' : ''}>One server</option>
      </select></label>
      <label id="sb-server-wrap"><span>Server</span><select id="sb-server">${serverOptions(m.serverId)}</select></label>
      <label><span>Text</span><input id="sb-format" value="${esc(m.format)}" placeholder="{online}/{max} players" /></label>
      <label><span>Style</span><select id="sb-style">${styleOptions(m.style)}</select></label>
    </div>
    <div class="hint"><span class="mono">{online}</span>, <span class="mono">{max}</span>, <span class="mono">{server}</span> and <span class="mono">{servers}</span> are filled in.${data.preview && m.mode !== 'off' ? ` Right now: <b>${esc(data.preview)}</b>` : ''}</div>

    <h4 style="margin:18px 0 6px">Status bots</h4>
    <p class="faint" style="margin:0 0 10px">One extra bot per server, so each server shows its own count in the member list. Make a bot at discord.com/developers for each (no permissions needed), invite it, and paste its token here.</p>
    <div class="list" id="sb-list">${
      data.bots.length
        ? data.bots
            .map(
              (b) => `<div class="list-row sb-row" data-id="${esc(b.id)}">
          <select data-k="serverId" style="width:auto">${serverOptions(b.serverId)}</select>
          <input data-k="format" value="${esc(b.format)}" style="flex:1;min-width:120px" />
          <select data-k="style" style="width:auto">${styleOptions(b.style)}</select>
          ${pill(b)}
          <button class="btn btn-sm btn-ghost btn-danger" data-sb-remove title="Remove">${icon('trash', 12)}</button>
        </div>`
            )
            .join('')
        : '<p class="faint" style="margin:0">None yet.</p>'
    }</div>
    <div class="row mt-16" style="gap:8px;flex-wrap:wrap">
      <input id="sb-token" type="password" placeholder="Token of a new status bot" autocomplete="off" style="flex:1;min-width:200px" />
      <select id="sb-new-server" style="width:auto">${serverOptions(servers[0]?.id)}</select>
      <button class="btn" id="sb-add">Add</button>
    </div>
    <div class="row mt-16"><button class="btn" id="sb-save">Save status settings</button></div>`;

  const syncMode = () => $('#sb-server-wrap').classList.toggle('hidden', $('#sb-mode').value !== 'server');
  $('#sb-mode').addEventListener('change', syncMode);
  syncMode();
  const collect = () => [...box.querySelectorAll('.sb-row')].map((row) => ({ id: row.dataset.id, serverId: row.querySelector('[data-k=serverId]').value, format: row.querySelector('[data-k=format]').value, style: row.querySelector('[data-k=style]').value }));
  const save = async (bots, message) => {
    try {
      await api('/api/settings/status-bots', {
        method: 'PUT',
        body: { main: { mode: $('#sb-mode').value, serverId: $('#sb-server').value, format: $('#sb-format').value, style: $('#sb-style').value }, bots },
      });
      toast(message);
      setTimeout(renderStatusBots, 2500);
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  $('#sb-save').addEventListener('click', () => save(collect(), 'Status settings saved'));
  $('#sb-add').addEventListener('click', () => {
    const token = $('#sb-token').value.trim();
    if (!token) return toast('Paste the bot token first', 'error');
    save([...collect(), { token, serverId: $('#sb-new-server').value, format: '{online}/{max} players', style: 'custom' }], 'Status bot added. Connecting…');
  });
  box.querySelectorAll('[data-sb-remove]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = btn.closest('.sb-row').dataset.id;
      save(collect().filter((b) => b.id !== id), 'Status bot removed');
    })
  );
}
