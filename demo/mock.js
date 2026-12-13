/*
 * GamePanel demo: the real dashboard running against a pretend panel.
 *
 * demo/build.js loads this before the dashboard's own scripts. It stands in for
 * the server in two places, fetch() for /api/... and the live WebSocket, and
 * answers from demo/fixtures.json (what a fresh panel really returns, see
 * demo/capture.js) dressed up with running servers, players and live stats.
 *
 * Power buttons and the console work. Anything else that would change
 * something answers with a short note that the demo saves nothing.
 */
(function () {
  'use strict';

  var DATA = window.GP_DEMO_DATA;
  if (!DATA) return;

  var realFetch = window.fetch.bind(window);
  var BASE = new URL('.', document.baseURI).pathname; // "/gamepanel/" on GitHub Pages, "/" locally
  var MB = 1024 * 1024;
  var GB = 1024 * MB;
  var TICK_MS = 2000;
  var SAVE_NOTE = 'This is the demo, so nothing is saved. Install GamePanel to do this for real.';

  /* ------------------------------------------------------------ helpers -- */

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }
  function rand(min, max) {
    return min + Math.random() * (max - min);
  }
  function drift(value, min, max, step) {
    return Math.min(max, Math.max(min, value + rand(-step, step)));
  }
  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }
  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  // The answers were recorded at one moment; move their times so the servers look a few weeks old, not minutes.
  var SHIFT = Date.now() - (DATA.capturedAt || Date.now()) - 38 * 86400e3;
  var LOW = (DATA.capturedAt || Date.now()) - 400 * 86400e3;
  var HIGH = (DATA.capturedAt || Date.now()) + 86400e3;
  function shiftTimes(value, key) {
    if (Array.isArray(value)) return value.map(function (v) { return shiftTimes(v, ''); });
    if (value && typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (k) { out[k] = shiftTimes(value[k], k); });
      return out;
    }
    if (typeof value === 'number' && value > LOW && value < HIGH && /(^at$|At$|^t$|^time$|^ts$)/.test(key)) return value + SHIFT;
    return value;
  }
  var FIX = shiftTimes(DATA.responses, '');

  /* -------------------------------------------------- the pretend world -- */

  var NAMES = ['Kestrel', 'nova_frost', 'Brick_Layer', 'quietfox', 'Mr_Pickles', 'TallTom', 'ash3n', 'Lumen', 'dax_r', 'MossyBoots', 'Pixelwitch', 'oatmilk', 'ferro', 'Jun0', 'byte_bandit', 'sundew', 'gravelgrinder', 'Wren', 'K1ngfisher', 'pebble', 'Orbit', 'mintleaf', 'harbor_rat', 'zed', 'Sapling', 'copperkid', 'Vesper', 'lowtide', 'Tundra', 'Marlo', 'echo_echo', 'rusty_nail', 'Bramble', 'hexagon', 'Cinder', 'pollen', 'arcwright', 'NightOwl', 'Juniper', 'vortex'];

  // How each game looks in the demo. Anything not listed keeps what the recording says.
  var PROFILES = {
    'minecraft-paper': { status: 'running', mem: 6144, used: 0.64, cpu: 38, players: 24, max: 40, tps: 19.9, ping: 34, upHours: 51 },
    valheim: { status: 'running', mem: 4096, used: 0.71, cpu: 21, players: 6, max: 10, ping: 41, upHours: 9 },
    rust: { status: 'running', mem: 12288, used: 0.78, cpu: 67, players: 61, max: 100, ping: 48, upHours: 132 },
    cs2: { status: 'offline', mem: 4096, used: 0, cpu: 0, players: 0, max: 12, ping: 0 },
    factorio: { status: 'running', mem: 2048, used: 0.52, cpu: 11, players: 3, max: 10, ping: 29, upHours: 20 },
  };

  var LOGS = {
    'minecraft-paper': {
      boot: ['Starting minecraft server version 1.21.4', 'Loading properties', 'Default game type: SURVIVAL', 'Preparing level "world"', 'Preparing start region for dimension minecraft:overworld', 'Preparing spawn area: 100%', 'Done (4.812s)! For help, type "help"'],
      chatter: [
        function (p) { return '[Server thread/INFO]: ' + p + ' joined the game'; },
        function (p) { return '[Server thread/INFO]: <' + p + '> anyone got spare iron?'; },
        function (p) { return '[Server thread/INFO]: <' + p + '> the nether hub is done, come look'; },
        function (p) { return '[Server thread/INFO]: ' + p + ' has made the advancement [Diamonds!]'; },
        function (p) { return '[Server thread/INFO]: ' + p + ' left the game'; },
        function () { return '[Server thread/INFO]: Saving the game (this may take a moment!)'; },
        function () { return '[Server thread/INFO]: Saved the game'; },
      ],
    },
    valheim: {
      boot: ['Valheim version: l-0.219.16', 'Load world: Ashlands (seed 9Hq2LxP4)', 'Game server connected', 'DungeonDB Start 1184', 'Zonesystem Start 2048'],
      chatter: [
        function (p) { return 'Got character ZDOID from ' + p + ' : 2133454 : 1'; },
        function () { return 'World saved ( 412.6ms )'; },
        function (p) { return 'Got handshake from client ' + p; },
        function () { return 'Connections 6 ZDOS:212480  sent:0 recv:322'; },
      ],
    },
    rust: {
      boot: ['Loading Prefab Bundle', 'Generating procedural map of size 3500 with seed 1337', 'Spawning 12 monuments', 'Oxide.Rust 2.0.6370 loaded', 'Server startup complete'],
      chatter: [
        function (p) { return p + '[76561198' + Math.floor(rand(1e8, 9e8)) + '] has entered the game'; },
        function (p) { return '[CHAT] ' + p + ' : anyone selling sulfur?'; },
        function () { return 'Saving complete'; },
        function () { return '[event] cargo ship is on its way'; },
        function (p) { return p + ' was killed by a bear'; },
      ],
    },
    cs2: {
      boot: ['Network: IP 0.0.0.0, mode MP, dedicated Yes, ports 27015 SV / 27005 CL', 'Host activate: Changelevel (de_dust2)', 'GC Connection established for server'],
      chatter: [function () { return 'Round_Start'; }, function (p) { return '"' + p + '<3><[U:1:84213]><CT>" killed "bot<5><BOT><TERRORIST>" with "ak47"'; }],
    },
    factorio: {
      boot: ['Factorio 2.0.28 (build 80152, linux64, headless)', 'Loading map /srv/games/factorio/saves/megabase.zip', 'Hosting game at IP ADDR:({0.0.0.0:34197})', 'changing state from(CreatingGame) to(InGame)'],
      chatter: [function (p) { return '[JOIN] ' + p + ' joined the game'; }, function () { return 'Saving to _autosave3 (non-blocking).'; }, function () { return 'Saving finished'; }, function (p) { return '[CHAT] ' + p + ': more copper on the main bus please'; }],
    },
  };

  var listeners = []; // open fake sockets
  var servers = clone(FIX['/api/servers'] ? FIX['/api/servers'].servers : []);
  var rt = {}; // per-server live numbers

  servers.forEach(function (s, i) {
    delete s.imported;
    var p = PROFILES[s.templateId] || { status: 'offline', mem: 2048, used: 0, cpu: 0, players: 0, max: s.maxPlayers || 10, ping: 0 };
    s.maxPlayers = p.max;
    s.memoryMb = p.mem;
    s.memoryLimit = p.mem * MB;
    s.dir = '/srv/games/' + s.id;
    var online = NAMES.slice((i * 7) % NAMES.length).concat(NAMES).slice(0, Math.min(p.players, NAMES.length));
    rt[s.id] = {
      profile: p,
      status: p.status,
      startedAt: p.upHours ? Date.now() - p.upHours * 3600e3 : null,
      cpu: p.cpu,
      memory: p.mem * MB * p.used,
      players: p.status === 'running' ? p.players : 0,
      playerList: p.status === 'running' ? online : [],
      ping: p.ping,
      tps: p.tps || null,
      rx: p.status === 'running' ? rand(40, 400) * 1024 : 0,
      tx: p.status === 'running' ? rand(80, 900) * 1024 : 0,
      history: [],
      console: [],
      seq: 0,
    };
    // Three hours of history so the charts are full on first look.
    for (var k = 180; k > 0; k--) {
      var r = rt[s.id];
      var t = Date.now() - k * 60e3;
      var on = r.status === 'running' && (!r.startedAt || t > r.startedAt);
      var wave = Math.sin((k / 180) * Math.PI * 2 + i);
      r.history.push({
        t: t,
        cpu: on ? round1(Math.max(1, p.cpu + wave * p.cpu * 0.35 + rand(-4, 4))) : 0,
        mem: on ? Math.round(p.mem * MB * (p.used + wave * 0.05)) : 0,
        players: on ? Math.max(0, Math.round(p.players + wave * p.players * 0.4 + rand(-1, 1))) : 0,
        ping: on ? Math.round(p.ping + rand(-6, 6)) : 0,
        conns: on ? p.players : 0,
        rx: on ? Math.round(rand(40, 400) * 1024) : 0,
        tx: on ? Math.round(rand(80, 900) * 1024) : 0,
      });
    }
    var log = LOGS[s.templateId];
    if (log && rt[s.id].status === 'running') {
      log.boot.forEach(function (line) { pushLine(s, line, 'stdout', true); });
      for (var c = 0; c < 18; c++) pushLine(s, pick(log.chatter)(pick(online.length ? online : NAMES)), 'stdout', true);
    } else {
      pushLine(s, 'Server stopped.', 'system', true);
    }
  });

  var host = {
    cpuPct: 28,
    rx: 820 * 1024,
    tx: 2.4 * MB,
    rxTotal: 812 * GB,
    txTotal: 2.9 * 1024 * GB,
    bootAt: Date.now() - 23 * 86400e3,
    panelAt: Date.now() - 6 * 86400e3,
  };

  function find(id) {
    for (var i = 0; i < servers.length; i++) if (servers[i].id === id) return servers[i];
    return null;
  }

  function pushLine(s, line, stream, quiet) {
    var r = rt[s.id];
    // Lines already in the backlog are spread over the last hour.
    var entry = { seq: ++r.seq, at: quiet ? Date.now() - (60 - r.seq) * 55e3 : Date.now(), stream: stream || 'stdout', line: line };
    r.console.push(entry);
    if (r.console.length > 400) r.console.shift();
    if (!quiet) broadcast('console:' + s.id, { type: 'lines', serverId: s.id, lines: [entry] });
    return entry;
  }

  function publicServer(s) {
    var r = rt[s.id];
    var out = clone(s);
    out.status = r.status;
    out.startedAt = r.startedAt;
    out.uptime = r.startedAt && r.status === 'running' ? Date.now() - r.startedAt : 0;
    out.cpu = round1(r.cpu);
    out.memory = Math.round(r.memory);
    out.players = r.status === 'running' ? r.players : null;
    out.playerList = r.playerList.slice();
    out.playerDetails = r.status === 'running' ? details(r) : [];
    out.ping = r.status === 'running' ? Math.round(r.ping) : null;
    out.tps = r.status === 'running' ? r.tps : null;
    out.connections = r.status === 'running' ? r.players : 0;
    out.networkRx = Math.round(r.rx);
    out.networkTx = Math.round(r.tx);
    out.diskBytes = Math.round(r.profile.mem * MB * 3.1);
    out.task = null;
    return out;
  }

  // Who is on and since when, so the Players tab can list names and count up.
  function details(r) {
    r.since = r.since || {};
    return r.playerList.map(function (n, i) {
      if (!r.since[n]) r.since[n] = Date.now() - (12 + ((i * 37) % 170)) * 60e3;
      return { name: n, since: r.since[n] };
    });
  }

  function statsSummary() {
    return servers.map(function (s) {
      var p = publicServer(s);
      return { id: s.id, status: p.status, cpu: p.cpu, memory: p.memory, memoryLimit: p.memoryLimit, players: p.players, maxPlayers: p.maxPlayers, playerList: p.playerList, playerDetails: p.playerDetails, ping: p.ping, tps: p.tps, connections: p.connections, networkRx: p.networkRx, networkTx: p.networkTx, uptime: p.uptime };
    });
  }

  function overview() {
    var running = 0;
    var players = 0;
    var cpu = 0;
    var memory = 0;
    servers.forEach(function (s) {
      var r = rt[s.id];
      if (r.status === 'running') running++;
      players += r.status === 'running' ? r.players : 0;
      cpu += r.cpu;
      memory += r.memory;
    });
    var base = (FIX['/api/system'] && FIX['/api/system'].overview) || {};
    return Object.assign({}, base, {
      total: servers.length,
      running: running,
      players: players,
      cpu: round1(cpu),
      memory: Math.round(memory),
      crashes: 0,
      cores: 16,
      usage: { memoryMb: servers.reduce(function (n, s) { return n + s.memoryMb; }, 0), diskBytes: 214 * GB },
    });
  }

  function hostSample() {
    var used = servers.reduce(function (n, s) { return n + rt[s.id].memory; }, 0) + 5.2 * GB;
    return {
      at: Date.now(),
      cpu: { percent: round1(host.cpuPct), cores: 16, model: 'AMD Ryzen 9 7950X 16-Core Processor' },
      memory: { total: 64 * GB, free: 64 * GB - used, used: Math.round(used), cached: 9.4 * GB, swapTotal: 8 * GB, swapUsed: 0.3 * GB },
      swap: { total: 8 * GB, used: 0.3 * GB },
      disk: { total: 1863 * GB, free: 1131 * GB, used: 732 * GB },
      network: { rxBytesPerSec: Math.round(host.rx), txBytesPerSec: Math.round(host.tx), rxTotal: Math.round(host.rxTotal), txTotal: Math.round(host.txTotal) },
      load: [round1(host.cpuPct / 7), round1(host.cpuPct / 7.5), round1(host.cpuPct / 8)],
      uptime: (Date.now() - host.bootAt) / 1000,
      hostname: 'rack-01',
      platform: 'Ubuntu 24.04 LTS',
      panelUptime: (Date.now() - host.panelAt) / 1000,
      os: 'linux',
    };
  }

  /* ----------------------------------------------------- live updates -- */

  function broadcast(topic, payload) {
    var msg = Object.assign({ topic: topic }, payload);
    listeners.forEach(function (ws) {
      if (ws.readyState !== 1) return;
      if (topic.indexOf('console:') === 0 && !ws._subs[topic]) return;
      ws._emit(msg);
    });
  }

  function tick() {
    servers.forEach(function (s) {
      var r = rt[s.id];
      var p = r.profile;
      if (r.status === 'running') {
        r.cpu = drift(r.cpu, p.cpu * 0.5, Math.min(100 * 4, p.cpu * 1.6), p.cpu * 0.12 + 1);
        r.memory = drift(r.memory, p.mem * MB * (p.used - 0.08), p.mem * MB * Math.min(0.95, p.used + 0.08), p.mem * MB * 0.01);
        r.ping = drift(r.ping, p.ping * 0.7, p.ping * 1.4, 3);
        if (r.tps) r.tps = round1(drift(r.tps, 18.6, 20, 0.3));
        r.rx = drift(r.rx, 30 * 1024, 600 * 1024, 60 * 1024);
        r.tx = drift(r.tx, 60 * 1024, 1.4 * MB, 120 * 1024);
        // Now and then someone joins or leaves.
        if (Math.random() < 0.12) {
          if (Math.random() < 0.5 && r.players < p.max) {
            var name = pick(NAMES.filter(function (n) { return r.playerList.indexOf(n) < 0; }));
            if (name) {
              r.playerList.push(name);
              r.since = r.since || {};
              r.since[name] = Date.now();
              r.players++;
            }
          } else if (r.players > 1) {
            r.playerList.splice(Math.floor(Math.random() * r.playerList.length), 1);
            r.players--;
          }
        }
        if (Math.random() < 0.35 && LOGS[s.templateId]) pushLine(s, pick(LOGS[s.templateId].chatter)(pick(r.playerList.length ? r.playerList : NAMES)));
      }
      r.history.push({ t: Date.now(), cpu: round1(r.cpu), mem: Math.round(r.memory), players: r.status === 'running' ? r.players : 0, ping: Math.round(r.ping), conns: r.players, rx: Math.round(r.rx), tx: Math.round(r.tx) });
      if (r.history.length > 400) r.history.shift();
    });
    host.cpuPct = drift(host.cpuPct, 12, 64, 4);
    host.rx = drift(host.rx, 200 * 1024, 2 * MB, 120 * 1024);
    host.tx = drift(host.tx, 600 * 1024, 5 * MB, 300 * 1024);
    host.rxTotal += host.rx * (TICK_MS / 1000);
    host.txTotal += host.tx * (TICK_MS / 1000);
    broadcast('stats', { servers: statsSummary() });
    broadcast('system', { host: hostSample(), overview: overview() });
  }
  setInterval(tick, TICK_MS);

  function setStatus(s, status) {
    var r = rt[s.id];
    r.status = status;
    broadcast('server:status', { serverId: s.id, status: status, server: publicServer(s) });
  }

  var timers = {};
  function power(s, action) {
    var r = rt[s.id];
    var log = LOGS[s.templateId] || { boot: ['Server started'], chatter: [] };
    clearTimeout(timers[s.id]);
    function start() {
      setStatus(s, 'starting');
      pushLine(s, 'Starting ' + s.name + '…', 'system');
      log.boot.forEach(function (line, i) {
        timers[s.id + i] = setTimeout(function () { pushLine(s, line); }, 300 + i * 320);
      });
      timers[s.id] = setTimeout(function () {
        r.startedAt = Date.now();
        r.cpu = r.profile.cpu || 8;
        r.memory = r.profile.mem * MB * (r.profile.used || 0.4);
        r.ping = r.profile.ping || 35;
        r.tps = r.profile.tps || null;
        setStatus(s, 'running');
      }, 400 + log.boot.length * 320);
    }
    function stop(then) {
      setStatus(s, 'stopping');
      pushLine(s, 'Stopping ' + s.name + '…', 'system');
      timers[s.id] = setTimeout(function () {
        r.players = 0;
        r.playerList = [];
        r.cpu = 0;
        r.memory = 0;
        r.startedAt = null;
        setStatus(s, 'offline');
        pushLine(s, 'Server stopped.', 'system');
        if (then) timers[s.id] = setTimeout(then, 500);
      }, 1400);
    }
    if (action === 'start') {
      if (r.status === 'offline' || r.status === 'crashed') start();
      return { ok: true, server: publicServer(s) };
    }
    if (action === 'stop') {
      if (r.status !== 'offline') stop();
      return { ok: true };
    }
    if (action === 'restart') {
      if (r.status === 'offline') start();
      else stop(start);
      return { ok: true };
    }
    if (action === 'kill') {
      r.players = 0;
      r.playerList = [];
      r.cpu = 0;
      r.memory = 0;
      r.startedAt = null;
      setStatus(s, 'offline');
      pushLine(s, 'Process killed.', 'system');
      return { ok: true };
    }
    return { status: 400, body: { error: 'action must be one of: start, stop, restart, kill' } };
  }

  function command(s, text) {
    var r = rt[s.id];
    pushLine(s, '> ' + text, 'input');
    if (r.status !== 'running') {
      pushLine(s, 'The server is not running.', 'system');
      return;
    }
    var cmd = text.trim().replace(/^\//, '');
    var word = cmd.split(/\s+/)[0].toLowerCase();
    var reply;
    if (word === 'list' || word === 'players' || word === 'status') reply = 'There are ' + r.players + ' of a max of ' + r.profile.max + ' players online: ' + r.playerList.join(', ');
    else if (word === 'say') reply = '[Server] ' + cmd.slice(4);
    else if (word === 'tps') reply = 'TPS from last 1m, 5m, 15m: ' + (r.tps || 20) + ', 19.9, 19.9';
    else if (word === 'help') reply = 'Try list, say <message>, tps, time set day, weather clear, save-all';
    else if (word === 'save-all' || word === 'save') reply = 'Saved the game';
    else if (word === 'time') reply = 'Set the time to 1000';
    else if (word === 'weather') reply = 'Changing to clear weather';
    else if (word === 'kick' || word === 'ban') reply = (cmd.split(/\s+/)[1] || 'Nobody') + ' would be ' + (word === 'kick' ? 'kicked' : 'banned') + ' here (demo).';
    else reply = 'Ran "' + cmd + '" (the demo only pretends).';
    setTimeout(function () { pushLine(s, reply); }, 250);
  }

  /* ---------------------------------------------------------- the API -- */

  function feed() {
    var mc = servers[0] ? servers[0].id : null;
    var rust = (servers.filter(function (s) { return s.templateId === 'rust'; })[0] || {}).id || null;
    var items = [
      { at: Date.now() - 4 * 60e3, who: null, text: 'Kestrel joined Survival SMP', type: 'player.join', serverId: mc },
      { at: Date.now() - 22 * 60e3, who: null, text: 'Nightly backup of Rust Monthly finished (2.4 GB)', type: 'backup.done', serverId: rust },
      { at: Date.now() - 51 * 60e3, who: 'demo', text: 'Restarted Valheim: Ashlands', type: 'audit', serverId: null },
      { at: Date.now() - 2.4 * 3600e3, who: null, text: 'Survival SMP updated to Paper 1.21.4 build 232', type: 'server.updated', serverId: mc },
      { at: Date.now() - 5.1 * 3600e3, who: null, text: '3 plugins on Survival SMP have updates', type: 'mods.updates', serverId: mc },
      { at: Date.now() - 9 * 3600e3, who: 'demo', text: 'Stopped CS2 Retakes', type: 'audit', serverId: null },
      { at: Date.now() - 20 * 3600e3, who: null, text: 'Weekly wipe of Rust Monthly is set for Thursday 19:00', type: 'schedule', serverId: rust },
      { at: Date.now() - 26 * 3600e3, who: null, text: 'Factorio Megabase autosaved and backed up', type: 'backup.done', serverId: null },
    ];
    return items;
  }

  function demoUser() {
    var me = clone(FIX['/api/auth/me']) || { user: { id: 'demo', username: 'demo', role: 'admin', permissions: [] } };
    me.user.username = 'demo';
    me.user.twoFactor = true;
    return me;
  }

  var prefs = clone(FIX['/api/me/prefs']) || { prefs: {} };

  // The getting started checklist, kept for this visit like the panel keeps it per account.
  var onboarding = clone(FIX['/api/onboarding']) || { items: [] };
  function updateOnboarding(body) {
    body = body || {};
    var mark = function (id, done) {
      onboarding.items.forEach(function (item) {
        if (item.id === id && !item.auto) item.done = done;
      });
    };
    if (typeof body.id === 'string') mark(body.id, body.done !== false);
    if (body.hidden !== undefined) onboarding.hidden = Boolean(body.hidden);
    if (body.tourDone !== undefined) {
      onboarding.tourDone = Boolean(body.tourDone);
      mark('tour', onboarding.tourDone);
    }
    if (body.seenNews !== undefined) onboarding.seenNews = body.seenNews;
    return clone(onboarding);
  }

  // Themes: the picker works, for this visit.
  var THEMES = DATA.themes || {};
  var theme = '';

  // The demo opens on the sign-in page. Any name and password let you in, for this tab.
  var SIGNED_IN = 'gp-demo-signed-in';
  function signedIn() {
    try {
      return sessionStorage.getItem(SIGNED_IN) === '1';
    } catch (e) {
      return window.__gpDemoIn === true;
    }
  }
  function setSignedIn(on) {
    window.__gpDemoIn = on;
    try {
      if (on) sessionStorage.setItem(SIGNED_IN, '1');
      else sessionStorage.removeItem(SIGNED_IN);
    } catch (e) {
      /* private mode: the flag above lasts until the tab reloads */
    }
  }

  function handleGet(path, query) {
    var m;
    if (path === '/api/status') return Object.assign({}, FIX['/api/status'], { setupRequired: false, setupCodeRequired: false });
    if (path === '/api/auth/me') return signedIn() ? demoUser() : { status: 401, body: { error: 'Not signed in' } };
    if (path === '/api/onboarding') return clone(onboarding);
    if (path === '/api/extensions/active') return Object.assign({}, FIX[path], { selected: theme, current: theme ? THEMES[theme] || null : null });
    if (path === '/api/me/prefs') return prefs;
    if (path === '/api/servers') return { servers: servers.map(publicServer) };
    if (path === '/api/system') return Object.assign({}, FIX['/api/system'], { host: hostSample(), overview: overview(), nodeName: 'rack-01', os: 'Ubuntu 24.04 LTS', dataDir: '/var/lib/gamepanel' });
    if (path === '/api/activity-feed') return { items: feed().slice(0, Number(query.get('limit')) || 20) };
    if (path === '/api/notifications') return { notifications: feed().slice(0, 6).map(function (f, i) { return { id: 'demo-' + i, type: f.type, title: null, message: f.text, serverId: f.serverId, at: f.at, level: 'info', loud: false }; }) };
    if (path === '/api/system/checklist') return { items: [], dismissed: true };
    if ((m = path.match(/^\/api\/servers\/([^/]+)$/)) && find(m[1])) return { server: publicServer(find(m[1])) };
    if ((m = path.match(/^\/api\/servers\/([^/]+)\/console$/)) && find(m[1])) return { lines: rt[m[1]].console.slice() };
    if ((m = path.match(/^\/api\/servers\/([^/]+)\/history$/)) && find(m[1])) return { history: rt[m[1]].history.slice() };
    if ((m = path.match(/^\/api\/servers\/([^/]+)\/player-history$/)) && find(m[1])) {
      var r = rt[m[1]];
      var samples = r.history.filter(function (_, i) { return i % 5 === 0; }).map(function (h) { return [h.t, h.players]; });
      var peak = Math.max.apply(null, samples.map(function (x) { return x[1] || 0; }).concat([0]));
      return Object.assign({}, FIX[path], {
        players: r.playerList.map(function (n, i) { return { name: n, online: true, first: Date.now() - (i + 2) * 86400e3, last: Date.now(), sessions: 3 + i, seconds: (20 + i * 3) * 3600 }; }),
        samples: samples,
        summary: { unique: r.playerList.length + 37, online: r.players, new24h: 4, active7d: r.playerList.length + 12, peak24h: peak, peak7d: peak + 5, hours: 812 },
      });
    }
    if (Object.prototype.hasOwnProperty.call(FIX, path)) return clone(FIX[path]);
    return { status: 404, body: { error: 'This part is not in the demo. Install GamePanel to try it for real.' } };
  }

  function handleWrite(method, path, body) {
    var m;
    if (path === '/api/auth/login' || path === '/api/auth/login/2fa' || path === '/api/setup') {
      setSignedIn(true);
      return demoUser();
    }
    if (path === '/api/auth/logout') {
      setSignedIn(false);
      return { ok: true };
    }
    if (/^\/api\/auth\/passkey/.test(path)) return { status: 400, body: { error: 'Passkeys are not in the demo. Press Sign in instead.' } };
    if (path === '/api/onboarding') return updateOnboarding(body);
    if (path === '/api/onboarding/reset') {
      onboarding = clone(FIX['/api/onboarding']) || { items: [] };
      return clone(onboarding);
    }
    if (path === '/api/account/theme') {
      var id = String((body && body.theme) || '');
      if (id && !THEMES[id]) return { status: 400, body: { error: 'That theme is not installed or is turned off' } };
      theme = id;
      return { ok: true, theme: id, current: id ? THEMES[id] : null };
    }
    if (/^\/api\/notifications/.test(path)) return { ok: true };
    if (path === '/api/me/prefs') {
      prefs = Object.assign({}, prefs, { prefs: Object.assign({}, prefs.prefs, body || {}) });
      return prefs;
    }
    if ((m = path.match(/^\/api\/servers\/([^/]+)\/power$/)) && find(m[1])) return power(find(m[1]), String((body && body.action) || '').toLowerCase());
    if ((m = path.match(/^\/api\/servers\/([^/]+)\/command$/)) && find(m[1])) {
      if (!body || !String(body.command || '').trim()) return { status: 400, body: { error: 'Type a command first' } };
      command(find(m[1]), String(body.command));
      return { ok: true };
    }
    return { status: 400, body: { error: SAVE_NOTE } };
  }

  function apiPath(input) {
    var raw = typeof input === 'string' ? input : input && input.url;
    if (!raw) return null;
    var url = new URL(raw, location.href);
    if (url.origin !== location.origin) return null;
    var path = url.pathname;
    if (BASE !== '/' && path.indexOf(BASE + 'api/') === 0) path = path.slice(BASE.length - 1);
    if (path.indexOf('/api/') !== 0) return null;
    return { path: path.replace(/\/+$/, ''), query: url.searchParams };
  }

  window.fetch = function (input, init) {
    var target = apiPath(input);
    if (!target) return realFetch(input, init);
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    var body = null;
    try {
      body = init && typeof init.body === 'string' ? JSON.parse(init.body) : null;
    } catch (e) {
      body = null;
    }
    var result;
    try {
      result = method === 'GET' || method === 'HEAD' ? handleGet(target.path, target.query) : handleWrite(method, target.path, body);
    } catch (err) {
      result = { status: 500, body: { error: 'The demo tripped over this one: ' + err.message } };
    }
    var status = result && result.status && result.body ? result.status : 200;
    var payload = result && result.status && result.body ? result.body : result;
    // A short wait, like a real round trip, so loading states and motion show.
    return new Promise(function (resolve) {
      setTimeout(function () {
        resolve(new Response(JSON.stringify(payload), { status: status, headers: { 'Content-Type': 'application/json' } }));
      }, 60 + Math.random() * 120);
    });
  };

  /* ------------------------------------------------- the live socket -- */

  function DemoSocket() {
    var ws = this;
    ws.readyState = 0;
    ws._subs = {};
    ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null;
    listeners.push(ws);
    setTimeout(function () {
      ws.readyState = 1;
      if (ws.onopen) ws.onopen({ type: 'open' });
      ws._emit({ topic: 'hello', version: (FIX['/api/status'] || {}).version, user: demoUser().user });
      ws._emit({ topic: 'servers', servers: servers.map(publicServer) });
    }, 120);
  }
  DemoSocket.CONNECTING = 0;
  DemoSocket.OPEN = 1;
  DemoSocket.CLOSING = 2;
  DemoSocket.CLOSED = 3;
  DemoSocket.prototype._emit = function (msg) {
    if (this.readyState === 1 && this.onmessage) this.onmessage({ data: JSON.stringify(msg) });
  };
  DemoSocket.prototype.addEventListener = function (type, fn) {
    this['on' + type] = fn;
  };
  DemoSocket.prototype.removeEventListener = function () {};
  DemoSocket.prototype.send = function (text) {
    var ws = this;
    var msg;
    try {
      msg = JSON.parse(text);
    } catch (e) {
      return;
    }
    if (msg.type === 'subscribe' && Array.isArray(msg.topics)) {
      msg.topics.forEach(function (topic) {
        if (ws._subs[topic]) return;
        ws._subs[topic] = true;
        var id = topic.indexOf('console:') === 0 ? topic.slice(8) : null;
        if (id && rt[id]) ws._emit({ topic: topic, type: 'lines', serverId: id, lines: rt[id].console.slice() });
      });
    } else if (msg.type === 'unsubscribe' && Array.isArray(msg.topics)) {
      msg.topics.forEach(function (topic) { delete ws._subs[topic]; });
    } else if (msg.type === 'command' && find(msg.serverId)) {
      command(find(msg.serverId), String(msg.command || ''));
    }
  };
  DemoSocket.prototype.close = function () {
    // The dashboard reconnects on close; in the demo the socket simply stays open.
  };

  var RealSocket = window.WebSocket;
  window.WebSocket = function (url, protocols) {
    // Only the panel's own socket is pretend; anything else (none today) still connects.
    if (/\/ws$/.test(String(url))) return new DemoSocket();
    return new RealSocket(url, protocols);
  };
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });

  // The sign-in form comes filled in, so one press of Sign in gets you in.
  function prefill() {
    var user = document.getElementById('auth-username');
    var pass = document.getElementById('auth-password');
    if (user && !user.value) user.value = 'demo';
    if (pass && !pass.value) pass.value = 'anything-works';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', prefill);
  else prefill();

  // Some settings stay locked in the demo: ports, keys, sign-in and anything
  // that would change how the machine is reached. They show what is there but
  // cannot be changed, so the tour gives a feel for the panel, not all of it.
  var LOCKED_CARDS = ['https', 'sftp', 'bridge', 'integrations', 'oauth', 'security2', 'backups', 'cloud', 'node-copies', 'password', 'updates', 'hosting', 'vpn', 'config-sync', 'servers-file', 'discord-bot', 'notifications', 'limits', 'runtime'];
  var LOCKED_HEADINGS = /^(Change your password|API keys|Two-factor sign-in|Passkeys|Ports|Sign in with another account)$/;
  var LOCKED_FIELDS = '#s-port-start, #s-port-end, [data-port], #tls-port, #sftp-port, #f-port, [data-port-row] input, [data-port-row] button, #cm-add-port, #s-panel-backup, #s-reload-templates';
  var LOCK_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  var LOCK_TEXT = 'Locked in the demo. Install GamePanel to change this.';

  function lockControl(el) {
    // A styled dropdown follows its hidden <select>, which is locked instead.
    if (el.matches('.gp-select')) return;
    if (!el.disabled) el.disabled = true;
    if (!el.classList.contains('demo-locked')) {
      el.classList.add('demo-locked');
      el.title = LOCK_TEXT;
    }
  }
  function lockCard(card) {
    if (!card.classList.contains('demo-locked-card')) {
      card.classList.add('demo-locked-card');
      var note = document.createElement('div');
      note.className = 'demo-lock';
      note.innerHTML = LOCK_SVG + '<span>' + LOCK_TEXT + '</span>';
      var head = card.querySelector(':scope > .card-head, :scope > h4');
      if (head) head.after(note);
      else card.prepend(note);
    }
    card.querySelectorAll('input, select, textarea, button').forEach(lockControl);
  }
  var lockQueued = false;
  function applyLocks() {
    lockQueued = false;
    var app = document.getElementById('app');
    if (!app) return;
    LOCKED_CARDS.forEach(function (id) {
      var card = document.getElementById(id);
      if (card && app.contains(card)) lockCard(card);
    });
    app.querySelectorAll('.card h4').forEach(function (h) {
      if (LOCKED_HEADINGS.test(h.textContent.trim())) lockCard(h.closest('.card'));
    });
    app.querySelectorAll(LOCKED_FIELDS).forEach(lockControl);
    document.querySelectorAll('#modal-root ' + LOCKED_FIELDS.split(', ').join(', #modal-root ')).forEach(lockControl);
  }
  function queueLocks() {
    if (lockQueued) return;
    lockQueued = true;
    requestAnimationFrame(applyLocks);
  }
  function watchLocks() {
    if (typeof MutationObserver === 'undefined' || !document.body) return;
    new MutationObserver(queueLocks).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    queueLocks();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchLocks);
  else watchLocks();

  // Passkey autofill would ask the pretend server on page load and show its
  // "not in the demo" note before anyone pressed anything. The button still works.
  if (window.PublicKeyCredential) {
    try {
      window.PublicKeyCredential.isConditionalMediationAvailable = function () {
        return Promise.resolve(false);
      };
    } catch (e) {
      /* read-only in some browsers */
    }
  }

  // No service worker or push in the demo: there is nothing behind it to push from.
  if (navigator.serviceWorker) {
    try {
      navigator.serviceWorker.register = function () {
        return Promise.reject(new Error('Not in the demo'));
      };
    } catch (e) {
      /* read-only in some browsers; the panel only registers on request anyway */
    }
  }
})();
