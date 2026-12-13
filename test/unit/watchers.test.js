'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const dgram = require('dgram');
const watchers = require('../../server/servers/watchers');

const { newestMatch, portBound } = watchers._internal;

test('newest log file wins', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-tail-'));
  fs.mkdirSync(path.join(dir, 'Logs'));
  fs.writeFileSync(path.join(dir, 'Logs', 'old.log'), 'a');
  fs.utimesSync(path.join(dir, 'Logs', 'old.log'), new Date(1000), new Date(1000));
  fs.writeFileSync(path.join(dir, 'Logs', 'new.log'), 'b');
  fs.writeFileSync(path.join(dir, 'Logs', 'other.txt'), 'c');
  assert.strictEqual(path.basename(newestMatch(dir, 'Logs/*.log')), 'new.log');
  assert.strictEqual(newestMatch(dir, 'Logs/missing.log'), null);
  assert.throws(() => newestMatch(dir, '../outside/*.log'));
});

test('tailing follows new lines only', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-tail-'));
  const file = path.join(dir, 'console.log');
  fs.writeFileSync(file, 'from last boot\n');
  fs.utimesSync(file, new Date(1000), new Date(1000));
  const out = [];
  const fake = { vars: () => ({}) };
  const stop = watchers.tailLogs.call(fake, { dir }, { tailFiles: ['console.log'] }, (buf) => out.push(buf.toString()));
  await new Promise((r) => setTimeout(r, 1200));
  fs.appendFileSync(file, 'Server ready\n');
  stop();
  assert.deepStrictEqual(out, ['Server ready\n']);
});

test('port probe sees bound tcp and udp ports', async () => {
  const srv = net.createServer().listen(0);
  await new Promise((r) => srv.once('listening', r));
  assert.strictEqual(await portBound(srv.address().port, 'tcp'), true);
  const port = srv.address().port;
  srv.close();
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(await portBound(port, 'tcp'), false);

  const sock = dgram.createSocket('udp4');
  await new Promise((r) => sock.bind(0, r));
  assert.strictEqual(await portBound(sock.address().port, 'udp'), true);
  sock.close();
});

test('query target follows the template and the per-server protocol', () => {
  const { queryTarget } = watchers._internal;
  const server = { ports: { game: 7777, query: 27015 }, vars: {} };
  assert.deepStrictEqual(queryTarget(server, { query: { type: 'a2s', port: 'query' } }), { type: 'a2s', host: '127.0.0.1', port: 27015 });
  assert.deepStrictEqual(queryTarget({ ...server, ip: '10.0.0.5' }, { query: { type: 'a2s', portOffset: 1 } }), { type: 'a2s', host: '10.0.0.5', port: 7778 });
  assert.strictEqual(queryTarget(server, { query: { type: 'none' } }), null);
  assert.strictEqual(queryTarget(server, {}), null);
  assert.strictEqual(queryTarget({ ...server, vars: { QUERY_TYPE: 'minecraft' } }, {}).type, 'minecraft');
});

test('readyOnQuery marks the server running once the query answers', async () => {
  const rt = { status: 'starting' };
  const events = [];
  const fake = {
    rt: () => rt,
    setStatus: (_s, status) => (rt.status = status),
    pushConsole: () => {},
    store: { addEvent: (type) => events.push(type) },
  };
  const server = { id: 'a', name: 'ark', ports: { game: 7777, query: 27015 } };
  let calls = 0;
  const ask = async (target) => {
    assert.deepStrictEqual(target, { type: 'a2s', host: '127.0.0.1', port: 27015 });
    calls++;
    return { online: calls >= 2 };
  };
  const stop = watchers.watchQuery.call(fake, server, { readyOnQuery: true, query: { type: 'a2s', port: 'query' } }, ask);
  await new Promise((r) => setTimeout(r, 11_000));
  stop();
  assert.strictEqual(rt.status, 'running');
  assert.deepStrictEqual(events, ['server.ready']);
  assert.strictEqual(calls, 2);
});

test('readyOnQuery does nothing without a query', () => {
  const stop = watchers.watchQuery.call({ rt: () => ({ status: 'starting' }) }, { id: 'a', ports: {} }, { readyOnQuery: true });
  assert.strictEqual(typeof stop, 'function');
  stop();
});
