'use strict';

/**
 * Records what a fresh panel answers, so the demo's made-up data has the same
 * shape as the real thing.
 *
 *   node demo/capture.js
 *
 * Boots a throwaway panel in a temp folder, creates an admin, brings in a few
 * servers from empty folders (nothing is downloaded or started), then asks
 * every GET the dashboard uses and writes the answers to demo/fixtures.json.
 * Anything that names this machine (folders, host name, addresses) is replaced
 * before it is written. demo/mock.js then dresses the result up: servers
 * running, live stats, players online.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'fixtures.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The demo's servers: template, name, and a few files so the file browser has something in it. */
const SERVERS = [
  { templateId: 'minecraft-paper', name: 'Survival SMP', files: { 'server.properties': 'motd=Survival SMP\nmax-players=40\ndifficulty=hard\n', 'eula.txt': 'eula=true\n', 'world/level.dat': '', 'plugins/.keep': '' } },
  { templateId: 'valheim', name: 'Valheim: Ashlands', files: { 'start_server.sh': '#!/bin/sh\n', 'BepInEx/config/.keep': '' } },
  { templateId: 'rust', name: 'Rust Monthly', files: { 'server/rust/cfg/server.cfg': 'server.hostname "Rust Monthly"\n', 'oxide/plugins/.keep': '' } },
  { templateId: 'cs2', name: 'CS2 Retakes', files: { 'game/csgo/cfg/server.cfg': 'hostname "CS2 Retakes"\n' } },
  { templateId: 'factorio', name: 'Factorio Megabase', files: { 'saves/megabase.zip': '' } },
];

function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Every api('...') path the dashboard calls, with ${...} parts as :x. */
function frontendPaths() {
  const found = new Set();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith('.js')) {
        const src = fs.readFileSync(file, 'utf8');
        for (const m of src.matchAll(/\bapi\(\s*[`']([^`']+)[`']/g)) found.add(m[1].replace(/\$\{[^}]*\}/g, ':x').replace(/\?.*$/, ''));
      }
    }
  };
  walk(path.join(ROOT, 'public', 'js'));
  return [...found].filter((p) => p.startsWith('/api/')).sort();
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-demo-'));
  const homes = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-demo-src-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const panel = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    env: { ...process.env, GP_DATA_DIR: dataDir, GP_PORT: String(port), GP_HOST: '127.0.0.1' },
    stdio: 'ignore',
  });

  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: base, Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { status: res.status, data };
  };

  try {
    for (let i = 0; i < 60; i++) {
      try {
        await call('GET', '/api/status');
        break;
      } catch {
        await sleep(500);
      }
    }
    const account = { username: 'demo', password: 'Rack-Room-Tour-4821' };
    const setup = await call('POST', '/api/setup', account);
    const login = await call('POST', '/api/auth/login', account);
    if (login.status !== 200) throw new Error(`sign in: ${setup.status} ${setup.data?.error || ''} / ${login.status} ${login.data?.error || ''}`);

    const ids = [];
    for (const s of SERVERS) {
      const dir = path.join(homes, s.templateId);
      for (const [rel, text] of Object.entries(s.files)) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
      }
      const res = await call('POST', '/api/servers/import', { path: dir, templateId: s.templateId, name: s.name, mode: 'in-place' });
      if (res.status !== 200) throw new Error(`import ${s.templateId}: ${res.status} ${res.data?.error}`);
      ids.push(res.data.server.id);
    }

    const fixtures = {};
    for (const p of frontendPaths()) {
      // Ask for the path as written, and with :x as each server, so per-server pages are recorded for all of them.
      const variants = p.includes(':x') ? ids.map((id) => p.replace(/:x/g, id)) : [p];
      for (const url of variants) {
        try {
          const res = await call('GET', url);
          if (res.status === 200 && res.data !== null) fixtures[url] = res.data;
        } catch {
          /* slow or offline lookups (version lists, mod search) are left to the mock's fallback */
        }
      }
    }

    // Each installed theme as the panel hands it over when picked (with its CSS), so the theme picker works.
    const themes = {};
    for (const t of fixtures['/api/extensions/active']?.themes || []) {
      const res = await call('PUT', '/api/account/theme', { theme: t.id });
      if (res.status === 200 && res.data?.current) themes[t.id] = res.data.current;
    }
    await call('PUT', '/api/account/theme', { theme: '' });

    // Throwaway passwords and keys the temp panel made up still read as secrets, so blank them.
    const scrub = (value, key = '') => {
      if (Array.isArray(value)) return value.map((v) => scrub(v));
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub(v, k)]));
      if (typeof value === 'string' && value && /password|secret|token|publickey|apikey/i.test(key)) return 'demo';
      return value;
    };
    for (const url of Object.keys(fixtures)) fixtures[url] = scrub(fixtures[url]);

    // Nothing that names the machine this ran on goes into the repo.
    let json = JSON.stringify({ capturedWith: require('../package.json').version, capturedAt: Date.now(), serverIds: ids, themes, responses: fixtures });
    // Folders are swapped wherever they appear; short names (a host called "vm") only as whole values.
    const paths = [
      [homes, '/srv/games'],
      [dataDir, '/var/lib/gamepanel'],
      [os.homedir(), '/home/gamepanel'],
      [os.tmpdir(), '/tmp'],
    ];
    for (const [from, to] of paths) if (from && from.length > 4) json = json.split(from).join(to).split(JSON.stringify(from).slice(1, -1)).join(to);
    for (const [from, to] of [
      [os.hostname(), 'rack-01'],
      [os.userInfo().username, 'gamepanel'],
    ])
      if (from) json = json.split(JSON.stringify(from)).join(JSON.stringify(to));
    json = json.split(`127.0.0.1:${port}`).join('127.0.0.1:8080');
    json = json.replace(/\b(?:10|172|192)\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, '192.168.1.20');
    fs.writeFileSync(OUT, JSON.stringify(JSON.parse(json), null, 1) + '\n');
    console.log(`Wrote ${Object.keys(fixtures).length} answers to ${path.relative(ROOT, OUT)}`);
  } finally {
    panel.kill();
    await sleep(500);
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(homes, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
