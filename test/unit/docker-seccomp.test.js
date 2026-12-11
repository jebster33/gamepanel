'use strict';

const test = require('node:test');
const assert = require('node:assert');
const seccomp = require('../../server/servers/runtimes/seccomp');

test('only Docker 29.4.2 gets the socketcall seccomp workaround', () => {
  assert.strictEqual(seccomp.blocksSocketcall('29.4.2'), true);
  for (const v of ['29.4.1', '29.4.3', '29.4.20', '29.5.0', '28.0.4', '', undefined]) {
    assert.strictEqual(seccomp.blocksSocketcall(v), false, String(v));
    assert.deepStrictEqual(seccomp.securityOpts(v), []);
  }
});

test('the workaround profile allows socketcall and still denies AF_ALG sockets', () => {
  const opts = seccomp.securityOpts('29.4.2');
  assert.strictEqual(opts.length, 1);
  assert.match(opts[0], /^seccomp=\{/);
  const profile = JSON.parse(opts[0].slice('seccomp='.length));
  assert.strictEqual(profile.defaultAction, 'SCMP_ACT_ERRNO');
  const rules = profile.syscalls.filter((r) => r.names.includes('socketcall'));
  assert.ok(rules.length, 'socketcall is listed');
  assert.ok(rules.every((r) => r.action === 'SCMP_ACT_ALLOW'), 'socketcall is never denied');
  // socket(2) is allowed for every family except AF_ALG (38) and AF_VSOCK (40).
  const socket = profile.syscalls.filter((r) => r.names.includes('socket'));
  assert.ok(socket.length && socket.every((r) => r.action === 'SCMP_ACT_ALLOW' && r.args?.length));
  const allowed = (family) => socket.some(({ args: [a] }) => (a.op === 'SCMP_CMP_LT' ? family < a.value : a.op === 'SCMP_CMP_GT' ? family > a.value : family === a.value));
  assert.strictEqual(allowed(38), false);
  assert.strictEqual(allowed(40), false);
  assert.strictEqual(allowed(2), true);
  assert.strictEqual(allowed(10), true);
});

test('game containers get a passwd and group entry for the panel uid', async () => {
  const { docker } = require('../../server/servers/runtimes/docker-api');
  const container = require('../../server/servers/runtimes/container');
  const files = {
    '/etc/passwd': 'root:x:0:0:root:/root:/bin/bash\nsteam:x:1000:1000::/home/steam:/bin/bash\n',
    '/etc/group': 'root:x:0:\nsteam:x:1000:\n',
  };
  const written = {};
  const saved = { readFile: docker.readFile, writeFile: docker.writeFile };
  docker.readFile = async (id, file) => files[file] ?? null;
  docker.writeFile = async (id, dir, name, content) => {
    written[`${dir}/${name}`] = content;
  };
  try {
    await container.addUserEntry('c1', 1001, 1001);
    assert.strictEqual(written['/etc/passwd'], `${files['/etc/passwd']}gamepanel:x:1001:1001:GamePanel:/home/container:/bin/sh\n`);
    assert.strictEqual(written['/etc/group'], `${files['/etc/group']}gamepanel:x:1001:\n`);

    // A uid the image already knows (or root) leaves the files alone.
    for (const k of Object.keys(written)) delete written[k];
    await container.addUserEntry('c1', 1000, 1000);
    await container.addUserEntry('c1', 0, 0);
    assert.deepStrictEqual(written, {});
  } finally {
    Object.assign(docker, saved);
  }
});
