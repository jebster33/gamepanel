'use strict';

/**
 * Real-world game check: boot a throwaway panel, deploy one template with its
 * defaults, wait for the install, start it, wait until the game says it is
 * ready, then stop it again.
 *
 *   node test/smoke.js --template=minecraft-paper
 *   node test/smoke.js --template=valheim --keep      leave the data dir behind
 *
 * This is what CI runs for every game on Linux and Windows. It downloads the
 * real game, so it needs a network connection and, for the big Steam titles,
 * tens of gigabytes of disk.
 *
 * Templates can tune it with a "ci" block:
 *   { "ci": { "skip": "why", "installOnly": true, "vars": {}, "bootTimeout": 900,
 *             "mods": [{ "provider": "modrinth", "projectId": "ledger", "expectAtLeast": 3 }] } }
 *
 * "mods" are installed through the one-click installer before the first
 * boot, so a passing run proves they resolved, downloaded and loaded.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);

const TEMPLATE = arg('template');
const KEEP = flag('keep');
const OUT_DIR = arg('out', path.join(ROOT, 'smoke-output'));
const PLATFORM = process.platform === 'win32' ? 'windows' : 'linux';

if (!TEMPLATE) {
  console.error('usage: node test/smoke.js --template=<id>');
  process.exit(2);
}

const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', `${TEMPLATE}.json`), 'utf8'));
const ci = { ...(tpl.ci || {}), ...(tpl.ci?.[PLATFORM] || {}) };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(11, 19);
const log = (...a) => console.log(`[${stamp()}]`, ...a);

function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function main() {
  if (ci.skip) {
    log(`SKIP ${TEMPLATE}: ${ci.skip}`);
    return 0;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(process.env.GP_SMOKE_ROOT || os.tmpdir(), `gp-smoke-${TEMPLATE}-`));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  log(`Panel data in ${dataDir}, listening on ${base}`);

  const panelLog = fs.createWriteStream(path.join(OUT_DIR, `${TEMPLATE}-panel.log`));
  const panel = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    env: { ...process.env, GP_DATA_DIR: dataDir, GP_PORT: String(port), GP_HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  panel.stdout.pipe(panelLog);
  panel.stderr.pipe(panelLog);

  let cookie = '';
  const api = async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: base, Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${data?.error || text}`);
    return data;
  };

  let serverId = null;
  const dumpConsole = async () => {
    if (!serverId) return;
    try {
      const { lines } = await api('GET', `/api/servers/${serverId}/console`);
      const text = lines.map((l) => `[${l.stream}] ${l.line}`).join('\n');
      fs.writeFileSync(path.join(OUT_DIR, `${TEMPLATE}-console.log`), text);
      console.log('──── console (last 60 lines) ────');
      console.log(lines.slice(-60).map((l) => `  ${l.line}`).join('\n'));
      console.log('─────────────────────────────────');
      // The reason a game quit is often far above its shutdown report: show
      // the error-looking lines from the rest of the console too.
      const notable = lines
        .slice(0, -60)
        .filter((l) => /error|exception|fatal|fail|could not|cannot|unable|exiting|missing|not found|disk write|no subscription/i.test(l.line) && !/Update state/.test(l.line))
        .slice(-40);
      if (notable.length) {
        console.log('──── earlier error-looking lines ────');
        console.log(notable.map((l) => `  ${l.line}`).join('\n'));
        console.log('─────────────────────────────────');
      }
    } catch (err) {
      log(`could not read the console: ${err.message}`);
    }
  };

  // Files the game wrote since it was started, newest first: shows where its
  // logs really went when the ones the template follows stay empty.
  const dumpRecentFiles = (sinceMs) => {
    if (!serverId) return;
    const root = path.join(dataDir, 'servers', serverId);
    const found = [];
    const walk = (dir, depth) => {
      if (depth > 10 || found.length > 5000) return;
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (['steamapps', '.steamcmd', '.wine'].includes(e.name)) continue; // huge, and not where game logs go
          walk(full, depth + 1);
        } else if (e.isFile()) {
          try {
            const st = fs.statSync(full);
            if (st.mtimeMs >= sinceMs - 2000) found.push({ file: path.relative(root, full), size: st.size, mtimeMs: st.mtimeMs });
          } catch {
            /* gone already */
          }
        }
      }
    };
    walk(root, 0);
    found.sort((a, b) => b.mtimeMs - a.mtimeMs);
    console.log(`──── files written since the start (${found.length}, newest 20) ────`);
    console.log(found.slice(0, 20).map((f) => `  ${String(f.size).padStart(10)}  ${f.file}`).join('\n') || '  (none)');
    for (const f of found.filter((x) => /\.(log|txt)$/i.test(x.file) && x.size > 0).slice(0, 3)) {
      try {
        const tail = fs.readFileSync(path.join(root, f.file), 'utf8').trim().split(/\r?\n/).slice(-15);
        console.log(`──── ${f.file} (last 15 lines) ────`);
        console.log(tail.map((l) => `  ${l}`).join('\n'));
      } catch {
        /* unreadable */
      }
    }
    console.log('─────────────────────────────────');
  };
  const dumpPanelLog = () => {
    try {
      const text = fs.readFileSync(path.join(OUT_DIR, `${TEMPLATE}-panel.log`), 'utf8').trim().split('\n').slice(-25);
      console.log('──── panel log (last 25 lines) ────');
      console.log(text.map((l) => `  ${l}`).join('\n'));
    } catch {
      /* nothing logged */
    }
  };

  const status = async () => (await api('GET', `/api/servers/${serverId}`)).server;

  // Ask the running game what state it is in, without trusting its log: over
  // RCON when the template has it, and on Windows also read the game's own
  // console window and any dialog it opened (a hidden server can sit on an
  // error box and print nothing).
  const probe = async (why) => {
    if (!serverId) return;
    console.log(`──── probe: ${why} ────`);
    if (tpl.rcon) {
      try {
        const res = await api('POST', `/api/servers/${serverId}/command`, { command: 'status' });
        const lines = String(res.response || '(empty reply)').trim().split(/\r?\n/).slice(0, 30);
        console.log(`  rcon status (via ${res.via}):`);
        console.log(lines.map((l) => `    ${l}`).join('\n'));
      } catch (err) {
        console.log(`  rcon status failed: ${err.message}`);
      }
    }
    if (process.platform === 'win32') {
      const dir = path.join(dataDir, 'servers', serverId);
      const out = await new Promise((resolve) => {
        let text = '';
        const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'win-diag.ps1'), '-Dir', dir], {
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
        const timer = setTimeout(() => ps.kill(), 60_000);
        ps.stdout.on('data', (d) => (text += d));
        ps.stderr.on('data', (d) => (text += d));
        ps.on('error', (err) => {
          clearTimeout(timer);
          resolve(`could not run the Windows diagnostics: ${err.message}`);
        });
        ps.on('close', () => {
          clearTimeout(timer);
          resolve(text);
        });
      });
      console.log(out.trimEnd().split(/\r?\n/).map((l) => `  ${l}`).join('\n'));
    }
    console.log('─────────────────────────────────');
  };

  const waitFor = async (label, done, timeoutSec, tick) => {
    const until = Date.now() + timeoutSec * 1000;
    let last = '';
    while (Date.now() < until) {
      const server = await status();
      if (server.status !== last) {
        log(`${label}: ${server.status}`);
        last = server.status;
      }
      const verdict = done(server);
      if (verdict) return { server, verdict };
      if (tick) await tick(server);
      await sleep(3000);
    }
    return { server: await status(), verdict: 'timeout' };
  };

  let code = 1;
  try {
    for (let i = 0; i < 60; i++) {
      try {
        await api('GET', '/api/status');
        break;
      } catch {
        await sleep(500);
      }
    }
    // The panel refuses a password that contains the username, so keep the two unrelated.
    const account = { username: 'smoke', password: 'Ci-Boot-Check-7341' };
    await api('POST', '/api/setup', account);
    await api('POST', '/api/auth/login', account);

    const created = await api('POST', '/api/servers', {
      templateId: TEMPLATE,
      name: `CI ${tpl.name}`.slice(0, 60),
      vars: ci.vars || {},
      autoStart: false,
      autoRestart: false,
    });
    serverId = created.server.id;
    log(`Created ${serverId} (runtime ${created.server.runtime})`);

    // 1. install
    const install = await waitFor(
      'install',
      (s) => (s.installedAt && s.status === 'offline' ? 'ok' : s.status === 'install_failed' ? 'failed' : null),
      Number(ci.installTimeout || 5400)
    );
    if (install.verdict !== 'ok') {
      log(`FAIL install ${install.verdict}`);
      await dumpConsole();
      return 1;
    }
    log('Install finished');
    // 1b. one-click mods, dependencies included
    for (const mod of ci.mods || []) {
      const label = `${mod.provider}:${mod.projectId || mod.input}`;
      if (mod.provider === 'workshop') {
        const res = await api('POST', `/api/servers/${serverId}/mods/install`, { provider: 'workshop', input: mod.input || mod.projectId });
        log(`mods: ${label} → ${res.message}`);
        if (res.queued) {
          const until = Date.now() + 30 * 60_000;
          let found = false;
          let failed = false;
          while (!found && !failed && Date.now() < until) {
            await sleep(5000);
            const { installed } = await api('GET', `/api/servers/${serverId}/mods`);
            found = installed.items.some((i) => i.provider === 'workshop');
            const { lines } = await api('GET', `/api/servers/${serverId}/console`);
            failed = lines.some((l) => /Workshop install failed/.test(l.line));
          }
          if (!found) throw new Error(`Workshop item ${label} did not install`);
        }
        continue;
      }
      const plan = await api('POST', `/api/servers/${serverId}/mods/plan`, { provider: mod.provider, projectId: mod.projectId });
      log(`mods: ${label} plan → ${plan.steps.map((st) => `${st.name} ${st.version}${st.dependency ? ' (dep)' : ''}`).join(', ')}`);
      const res = await api('POST', `/api/servers/${serverId}/mods/install`, { provider: mod.provider, projectId: mod.projectId });
      if (res.installed.length < Number(mod.expectAtLeast || 1)) {
        throw new Error(`${label} installed ${res.installed.length} file(s), expected at least ${mod.expectAtLeast}`);
      }
      log(`mods: installed ${res.installed.map((i) => i.file).join(', ')}`);
    }
    if ((ci.mods || []).length) {
      const { installed } = await api('GET', `/api/servers/${serverId}/mods`);
      log(`mods: ${installed.items.length} item(s) in ${installed.dir} (${installed.filter})`);
      const { updates } = await api('GET', `/api/servers/${serverId}/mods/updates`);
      if (updates.length) log(`mods: note: update check reports ${updates.length} newer release(s) right after install: ${updates.map((u) => u.name).join(', ')}`);
    }

    if (ci.installOnly) {
      log(`PASS ${TEMPLATE} (install only: ${ci.installOnly === true ? 'needs credentials to boot' : ci.installOnly})`);
      await dumpConsole();
      return 0;
    }

    // 2. boot until the template's ready marker
    await api('POST', `/api/servers/${serverId}/power`, { action: 'start' });
    const started = Date.now();
    let probedSlowBoot = false;
    const boot = await waitFor(
      'boot',
      (s) => (s.status === 'running' ? 'ok' : ['crashed', 'offline'].includes(s.status) && Date.now() - started > 4000 ? s.status : null),
      Number(ci.bootTimeout || 900),
      async (s) => {
        if (probedSlowBoot || s.status !== 'starting' || Date.now() - started < 120_000) return;
        probedSlowBoot = true;
        await probe('still not ready after 2 minutes');
      }
    );
    if (boot.verdict !== 'ok') {
      log(`FAIL boot ${boot.verdict}`);
      if (boot.verdict === 'timeout') await probe('boot timed out');
      await dumpConsole();
      dumpRecentFiles(started);
      return 1;
    }
    log(`Ready after ${Math.round((Date.now() - started) / 1000)}s`);
    if (tpl.rcon || process.platform === 'win32') await probe('ready');

    // 3. stays up
    await sleep(Number(ci.settle || 20) * 1000);
    const settled = await status();
    if (settled.status !== 'running') {
      log(`FAIL did not stay up (${settled.status})`);
      await dumpConsole();
      return 1;
    }
    if (settled.ping != null) log(`Query answered in ${settled.ping} ms (${settled.players ?? 0}/${settled.maxPlayers ?? '?'} players)`);
    else if (tpl.query && tpl.query.type !== 'none') log(`note: query did not answer (${settled.queryError || 'no reply yet'})`);

    // 4. clean stop
    await api('POST', `/api/servers/${serverId}/power`, { action: 'stop' });
    const stop = await waitFor('stop', (s) => (s.status === 'offline' ? 'ok' : null), Number(tpl.stopTimeout || 45) + 60);
    if (stop.verdict !== 'ok') {
      log(`FAIL stop ${stop.verdict}`);
      await dumpConsole();
      return 1;
    }

    await dumpConsole();
    log(`PASS ${TEMPLATE}`);
    code = 0;
  } catch (err) {
    log(`ERROR ${err.message}`);
    await dumpConsole();
    code = 1;
  } finally {
    if (code !== 0) dumpPanelLog();
    if (serverId) await api('POST', `/api/servers/${serverId}/power`, { action: 'kill' }).catch(() => {});
    await sleep(1500);
    panel.kill();
    if (!KEEP) {
      // Game installs are huge; free the disk for the next job step.
      try {
        fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
      } catch {
        /* runner is thrown away anyway */
      }
    }
  }
  return code;
}

main().then((code) => process.exit(code));
