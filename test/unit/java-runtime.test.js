'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { runtimeJava } = require('../../server/servers/constants');
const container = require('../../server/servers/runtimes/container');
const { buildInstallScript } = require('../../server/servers/install/bash');

const javaTemplate = { id: 'minecraft-vanilla', image: 'eclipse-temurin:{{JAVA_VERSION}}-jre', install: [{ type: 'java', version: '{{JAVA_VERSION}}' }] };

test('Java 16 runs on 17: there is no Java 16 JRE to install', () => {
  assert.strictEqual(runtimeJava('16'), '17');
  assert.strictEqual(runtimeJava(16), '17');
  for (const v of ['8', '11', '17', '21', '25']) assert.strictEqual(runtimeJava(v), v);
});

test('the container image for a Minecraft 1.17 server is one that exists', () => {
  assert.strictEqual(container.imageFor(javaTemplate, { vars: { JAVA_VERSION: '16' } }), 'eclipse-temurin:17-jre');
  assert.strictEqual(container.imageFor(javaTemplate, { vars: { JAVA_VERSION: '8' } }), 'eclipse-temurin:8-jre');
  assert.strictEqual(container.imageFor(javaTemplate, { vars: {} }), 'eclipse-temurin:21-jre');
  assert.strictEqual(container.imageFor({ image: 'debian:bookworm-slim' }, { vars: { JAVA_VERSION: '16' } }), 'debian:bookworm-slim');
});

test('the Linux install script asks for Java 17 when the server wants 16', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-java-'));
  const { script } = buildInstallScript(javaTemplate, dir, { JAVA_VERSION: '16' });
  const fn = script.slice(script.indexOf('gp_ensure_java() {'), script.indexOf('\n}\n', script.indexOf('gp_ensure_java() {')));
  const line = fn.split('\n').find((l) => /want=17/.test(l));
  assert.ok(line, 'gp_ensure_java maps 16 to 17');
  // That line from the script, run under the script's own shell options.
  const out = execFileSync('bash', ['-c', `set -uo pipefail; f() { local want="\${1:-21}"; ${line.trim()}; echo "$want"; }; f 16; f 21; f`], { encoding: 'utf8' });
  assert.deepStrictEqual(out.trim().split('\n'), ['17', '21', '21']);
});
