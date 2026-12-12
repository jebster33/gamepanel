'use strict';

// The click-around demo (demo/): the build wires the pretend server in front of
// the dashboard, leaves no root paths that break under GitHub Pages' /<repo>/,
// and the pretend server answers like the real one for the main screens.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');

function build() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-demo-test-'));
  execFileSync(process.execPath, [path.join(ROOT, 'demo', 'build.js'), `--out=${out}`], { stdio: 'pipe' });
  return out;
}

function walk(dir, list = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file, list);
    else list.push(file);
  }
  return list;
}

/** Runs data.js and mock.js in a bare window, served from /gamepanel/ like GitHub Pages. */
function pretendPanel(out) {
  const win = {
    location: { href: 'https://example.github.io/gamepanel/#/', origin: 'https://example.github.io' },
    document: { baseURI: 'https://example.github.io/gamepanel/', readyState: 'complete', getElementById: () => null },
    navigator: {},
    fetch: () => Promise.reject(new Error('the demo reached for the network')),
    WebSocket: function () {
      throw new Error('the demo opened a real socket');
    },
    URL,
    Response,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(out, 'demo', 'data.js'), 'utf8'), win);
  vm.runInContext(fs.readFileSync(path.join(out, 'demo', 'mock.js'), 'utf8'), win);
  const call = async (url, init) => {
    const res = await win.fetch(url, init);
    return { status: res.status, data: await res.json() };
  };
  return { win, call };
}

test('demo: the build loads the pretend server before the dashboard', () => {
  const out = build();
  try {
    const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    const data = html.indexOf('src="demo/data.js"');
    const mock = html.indexOf('src="demo/mock.js"');
    const main = html.indexOf('src="js/main.js');
    assert.ok(data > 0 && mock > data && main > mock, 'data.js, then mock.js, then main.js');
    assert.match(html, /class="demo-note"/);
    assert.ok(fs.existsSync(path.join(out, '.nojekyll')));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('demo: no path starts at the site root, so it works under /<repo>/', () => {
  const out = build();
  try {
    const bad = [];
    for (const file of walk(out)) {
      if (!/\.(js|html|css)$/.test(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      const hit = text.match(/["'`(]\/(img|css|js|fonts)\//);
      if (hit) bad.push(`${path.relative(out, file)}: ${hit[0]}`);
    }
    assert.deepStrictEqual(bad, []);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('demo: the pretend server answers the main screens', async () => {
  const out = build();
  try {
    const { call } = pretendPanel(out);
    const status = await call('/api/status');
    assert.strictEqual(status.data.setupRequired, false);
    // It opens on the sign-in page, and any name and password get in.
    assert.strictEqual((await call('/api/auth/me')).status, 401);
    const login = await call('/api/auth/login', { method: 'POST', body: '{"username":"x","password":"y"}' });
    assert.strictEqual(login.data.user.role, 'admin');
    const me = await call('/api/auth/me');
    assert.strictEqual(me.data.user.role, 'admin');

    const { data } = await call('/gamepanel/api/servers');
    assert.ok(data.servers.length >= 4);
    assert.ok(data.servers.filter((s) => s.status === 'running').length >= 3, 'most servers are running');
    for (const s of data.servers) {
      assert.ok(s.name && s.templateId && s.memoryMb > 0, s.id);
      if (s.status === 'running') assert.ok(s.players > 0 && s.memory > 0, `${s.id} has players and memory in use`);
    }

    const system = await call('/api/system');
    assert.ok(system.data.host.cpu.cores > 0 && system.data.host.memory.total > 0);
    assert.strictEqual(system.data.overview.total, data.servers.length);

    const id = data.servers[0].id;
    assert.ok((await call(`/api/servers/${id}/console`)).data.lines.length > 10);
    assert.ok((await call(`/api/servers/${id}/history?range=1h`)).data.history.length >= 60);
    assert.strictEqual((await call(`/api/servers/${id}`)).data.server.id, id);
    assert.strictEqual((await call(`/api/servers/${id}/command`, { method: 'POST', body: '{"command":"list"}' })).status, 200);

    const write = await call('/api/users', { method: 'POST', body: '{}' });
    assert.strictEqual(write.status, 400);
    assert.match(write.data.error, /demo/);
    assert.strictEqual((await call('/api/not-a-thing')).status, 404);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('demo: Start brings an offline server up, with its console', async () => {
  const out = build();
  try {
    const { win, call } = pretendPanel(out);
    const off = (await call('/api/servers')).data.servers.find((s) => s.status === 'offline');
    assert.ok(off, 'one server starts offline so Start has something to do');
    const seen = [];
    const ws = new win.WebSocket('wss://example.github.io/ws');
    ws.onmessage = (e) => seen.push(JSON.parse(e.data));
    await new Promise((r) => setTimeout(r, 200));
    ws.send(JSON.stringify({ type: 'subscribe', topics: [`console:${off.id}`] }));
    const res = await call(`/api/servers/${off.id}/power`, { method: 'POST', body: '{"action":"start"}' });
    assert.strictEqual(res.data.server.status, 'starting');
    const until = Date.now() + 5000;
    while (Date.now() < until && !seen.some((m) => m.topic === 'server:status' && m.status === 'running')) await new Promise((r) => setTimeout(r, 100));
    assert.ok(seen.some((m) => m.topic === 'server:status' && m.status === 'running'), 'it reports running');
    assert.ok(seen.some((m) => m.topic === `console:${off.id}` && m.lines.length), 'its console shows the boot');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('demo: the getting started checklist and the theme picker answer like the panel', async () => {
  const out = build();
  try {
    const { call } = pretendPanel(out);
    const before = (await call('/api/onboarding')).data;
    const item = before.items.find((i) => !i.auto && !i.done);
    assert.ok(item, 'something is left to mark done');
    const after = (await call('/api/onboarding', { method: 'PUT', body: JSON.stringify({ id: item.id, done: true }) })).data;
    assert.ok(Array.isArray(after.items), 'Mark done gets the checklist back, as the dialog redraws from it');
    assert.strictEqual(after.items.find((i) => i.id === item.id).done, true);
    assert.strictEqual((await call('/api/onboarding')).data.items.find((i) => i.id === item.id).done, true);
    const reset = (await call('/api/onboarding/reset', { method: 'POST', body: '{}' })).data;
    assert.strictEqual(reset.items.find((i) => i.id === item.id).done, false);

    const { themes } = (await call('/api/extensions/active')).data;
    assert.ok(themes.length > 0);
    const picked = (await call('/api/account/theme', { method: 'PUT', body: JSON.stringify({ theme: themes[0].id }) })).data;
    assert.strictEqual(picked.theme, themes[0].id);
    assert.ok(picked.current && picked.current.css, 'the picked theme comes with its CSS');
    assert.strictEqual((await call('/api/extensions/active')).data.selected, themes[0].id);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
