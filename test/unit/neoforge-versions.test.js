'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.GP_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-neoforge-data-'));
const { neoforgeGameVersion, RESOLVERS } = require('../../server/games/resolvers');
const { getOptions } = require('../../server/games/options');

// A trimmed copy of what NeoForge's maven lists: old 1.x-era builds, then year-based ones.
const NEOFORGE_VERSIONS = [
  '20.2.86', '20.4.237', '21.0.167', '21.1.80', '21.1.219',
  '26.1.0.5-beta', '26.1.1.30', '26.1.2.71', '26.1.2.110',
  '26.2.0.40-beta', '26.4.0.21-beta',
];

/** Answers NeoForge's version list and Mojang's manifest, refuses anything else. */
function stubFetch() {
  const original = global.fetch;
  global.fetch = async (url) => {
    const href = String(url);
    let body;
    if (href.includes('maven.neoforged.net/api/maven/versions')) body = { versions: NEOFORGE_VERSIONS };
    else if (href.includes('version_manifest_v2.json')) body = { versions: [{ id: '26.1.2', url: 'https://example.invalid/26.1.2.json' }] };
    else if (href.includes('26.1.2.json')) body = { javaVersion: { majorVersion: 25 } };
    else return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  };
  return () => {
    global.fetch = original;
  };
}

test('NeoForge builds map to the Minecraft version they are for', () => {
  assert.strictEqual(neoforgeGameVersion('20.2.86'), '1.20.2');
  assert.strictEqual(neoforgeGameVersion('21.0.167'), '1.21');
  assert.strictEqual(neoforgeGameVersion('21.1.219'), '1.21.1');
  assert.strictEqual(neoforgeGameVersion('26.1.2.71'), '26.1.2');
  assert.strictEqual(neoforgeGameVersion('26.1.0.5-beta'), '26.1');
  assert.strictEqual(neoforgeGameVersion('26.4.0.21-beta'), '26.4');
});

test('latest NeoForge picks the newest stable build and the Java that game needs', async () => {
  const restore = stubFetch();
  try {
    const vars = await RESOLVERS.neoforge({ MC_VERSION: 'latest', LOADER_VERSION: 'latest' });
    assert.strictEqual(vars.GAME_VERSION, '26.1.2');
    assert.strictEqual(vars.LOADER_VERSION_RESOLVED, '26.1.2.110');
    assert.strictEqual(vars.JAVA_VERSION, '25');
  } finally {
    restore();
  }
});

test('an older Minecraft version still finds its own NeoForge build', async () => {
  const restore = stubFetch();
  try {
    const vars = await RESOLVERS.neoforge({ MC_VERSION: '1.21.1', LOADER_VERSION: 'latest' });
    assert.strictEqual(vars.LOADER_VERSION_RESOLVED, '21.1.219');
  } finally {
    restore();
  }
});

test('the NeoForge version picker lists year-based versions and recommends one with a stable build', async () => {
  const restore = stubFetch();
  try {
    const list = await getOptions('neoforge-game-version');
    const values = list.options.map((o) => o.value);
    assert.ok(values.includes('26.1.2'));
    assert.ok(values.includes('26.4'));
    assert.ok(!values.some((v) => v.startsWith('1.26')));
    assert.strictEqual(list.recommended, '26.1.2');
    assert.strictEqual(list.options.find((o) => o.value === '26.4').note, 'Beta builds only');
  } finally {
    restore();
  }
});
