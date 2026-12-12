'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.GP_DATA_DIR = path.join(os.tmpdir(), `gp-container-memory-${process.pid}`);
const { heapFromSetting, javaHeadroomMb, containerMemoryMb } = require('../../server/servers/memory');
const alerts = require('../../server/servers/alerts');

const tpl = (id) => JSON.parse(fs.readFileSync(path.join(__dirname, '../../templates', `${id}.json`), 'utf8'));

test('Java headroom is a quarter of the heap, never under 512 MB', () => {
  assert.strictEqual(javaHeadroomMb(1024), 512);
  assert.strictEqual(javaHeadroomMb(2048), 512);
  assert.strictEqual(javaHeadroomMb(4096), 1024);
  assert.strictEqual(javaHeadroomMb(10000), 2500);
  assert.strictEqual(javaHeadroomMb(1001), 512);
});

test('Java templates get headroom over the heap; others keep the setting', () => {
  for (const id of ['minecraft-vanilla', 'minecraft-paper', 'minecraft-purpur', 'minecraft-fabric', 'minecraft-quilt', 'minecraft-forge', 'minecraft-neoforge', 'minecraft-modpack', 'minecraft-velocity']) {
    assert.ok(heapFromSetting(tpl(id)), id);
    assert.strictEqual(containerMemoryMb(tpl(id), { memory: 4096 }), 5120, id);
    assert.strictEqual(containerMemoryMb(tpl(id), { memory: 1024 }), 1536, id);
  }
  const bedrock = tpl('minecraft-bedrock');
  assert.strictEqual(heapFromSetting(bedrock), false);
  assert.strictEqual(containerMemoryMb(bedrock, { memory: 4096 }), 4096);
});

test('a start command that puts the setting in -Xmx counts as Java', () => {
  const t = { install: [], startCommand: './run' };
  assert.strictEqual(containerMemoryMb(t, { memory: 2048 }), 2048);
  assert.strictEqual(containerMemoryMb(t, { memory: 2048, startCommand: 'java -Xmx{{MEMORY}}M -jar x.jar' }), 2560);
  assert.strictEqual(containerMemoryMb({ startCommand: 'java -Xmx${MEMORY_MB}M -jar x.jar' }, { memory: 8192 }), 10240);
  assert.strictEqual(containerMemoryMb({ startCommand: 'java -Xmx4G -jar x.jar' }, { memory: 8192 }), 8192);
});

test('missing template or setting falls back safely', () => {
  assert.strictEqual(containerMemoryMb(null, {}), 1024);
  assert.strictEqual(containerMemoryMb(null, { memory: 10 }), 64);
  assert.strictEqual(containerMemoryMb({ install: [{ type: 'java' }] }, {}), 1536);
});

test('memory alerts measure against the container cap, not the heap', () => {
  const events = [];
  const rt = { status: 'running', cpu: 0, memory: 1000 * 1024 * 1024, diskBytes: 0 };
  const server = { id: 's1', name: 'SMP', memory: 1024, alerts: alerts.cleanAlerts({ memory: 90 }) };
  const m = Object.assign({ servers: [server], rt: () => rt, memoryCapMb: () => 1536, store: { addEvent: (type, msg) => events.push(msg) } }, alerts);
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    m.checkAlerts();
    now += 121_000;
    m.checkAlerts();
    assert.strictEqual(events.length, 0); // 1000 MB of a 1536 MB cap is 65%
    rt.memory = 1500 * 1024 * 1024;
    m.checkAlerts();
    now += 121_000;
    m.checkAlerts();
    assert.strictEqual(events.length, 1);
    assert.match(events[0], /98% of its 1536 MB limit/);
  } finally {
    Date.now = realNow;
  }
});
