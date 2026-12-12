'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.GP_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-terraria-data-'));
const { RESOLVERS, terrariaBuild, terrariaVersion, terrariaBuildsFromNames } = require('../../server/games/resolvers');
const { getOptions } = require('../../server/games/options');

/** Answers terraria.org's zip list with `names` and counts the calls. */
function stubFetch(names) {
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url) => {
    const href = String(url);
    calls.push(href);
    if (href === 'https://terraria.org/api/get/dedicated-servers-names') {
      return { ok: true, status: 200, json: async () => names };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return {
    calls,
    restore: () => {
      global.fetch = original;
    },
  };
}

test('Terraria versions and builds convert both ways', () => {
  assert.strictEqual(terrariaBuild('1462'), '1462');
  assert.strictEqual(terrariaBuild('1.4.6.2'), '1462');
  assert.strictEqual(terrariaBuild(' 1.4.6 '), '146');
  assert.strictEqual(terrariaBuild('1.4.4.8.1'), '14481');
  assert.strictEqual(terrariaBuild('../1462'), '');
  assert.strictEqual(terrariaBuild('latest'), '');
  assert.strictEqual(terrariaVersion('1462'), '1.4.6.2');
  assert.strictEqual(terrariaVersion('146'), '1.4.6');
  assert.strictEqual(terrariaVersion('14481'), '1.4.4.8.1');
});

test('builds from the zip list come out newest first, once each', () => {
  const names = ['terraria-server-1458.zip', 'terraria-server-1462.zip', 'terraria-server-146.zip', 'terraria-server-1462.zip', 'junk'];
  assert.deepStrictEqual(terrariaBuildsFromNames(names), ['1462', '146', '1458']);
  assert.deepStrictEqual(terrariaBuildsFromNames('not a list'), []);
});

test('latest resolves to the build terraria.org lists', async () => {
  // terraria.org currently answers with the same name twice.
  const stub = stubFetch(['terraria-server-1462.zip', 'terraria-server-1462.zip']);
  try {
    const vars = await RESOLVERS.terraria({ TERRARIA_BUILD: 'latest' });
    assert.strictEqual(vars.DOWNLOAD_URL, 'https://terraria.org/api/download/pc-dedicated-server/terraria-server-1462.zip');
    assert.strictEqual(vars.RESOLVED_BUILD, '1462');
    assert.strictEqual(vars.RESOLVED_VERSION, '1462');
  } finally {
    stub.restore();
  }
});

test('a pinned build, dotted or not, needs no lookup', async () => {
  const stub = stubFetch([]);
  try {
    const dotted = await RESOLVERS.terraria({ TERRARIA_BUILD: '1.4.5.8' });
    assert.strictEqual(dotted.DOWNLOAD_URL, 'https://terraria.org/api/download/pc-dedicated-server/terraria-server-1458.zip');
    assert.strictEqual(dotted.RESOLVED_BUILD, '1458');
    const plain = await RESOLVERS.terraria({ TERRARIA_BUILD: '1449' });
    assert.strictEqual(plain.RESOLVED_BUILD, '1449');
    assert.strictEqual(stub.calls.length, 0);
    await assert.rejects(RESOLVERS.terraria({ TERRARIA_BUILD: '1.4.6/../x' }), /not a Terraria build/);
  } finally {
    stub.restore();
  }
});

test('latest fails clearly when terraria.org lists nothing', async () => {
  const stub = stubFetch([]);
  try {
    await assert.rejects(RESOLVERS.terraria({ TERRARIA_BUILD: 'latest' }), /current Terraria build/);
  } finally {
    stub.restore();
  }
});

test('the build list offers the current build first and older ones to pin', async () => {
  const stub = stubFetch(['terraria-server-1462.zip', 'terraria-server-1462.zip']);
  try {
    const { options, recommended, error } = await getOptions('terraria-build');
    assert.strictEqual(error, undefined);
    assert.strictEqual(recommended, '1462');
    assert.deepStrictEqual(options[0], { value: '1462', label: '1.4.6.2 (build 1462)', recommended: true, note: 'Current release' });
    const values = options.map((o) => o.value);
    assert.strictEqual(new Set(values).size, values.length);
    assert.deepStrictEqual(values.slice(0, 4), ['1462', '1461', '146', '1458']);
    assert.ok(values.includes('1449'));
    assert.strictEqual(options.find((o) => o.value === '146').label, '1.4.6 (build 146)');
    assert.strictEqual(options.filter((o) => o.recommended).length, 1);
  } finally {
    stub.restore();
  }
});
