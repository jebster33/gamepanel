'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.GP_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-mc-lookups-'));
const { RESOLVERS } = require('../../server/games/resolvers');
const { getOptions } = require('../../server/games/options');

/** Serve canned JSON by URL; anything not listed answers 404. Records every URL asked for. */
function stubFetch(routes) {
  const original = global.fetch;
  const asked = [];
  global.fetch = async (url) => {
    const href = String(url);
    asked.push(href);
    if (!(href in routes)) return { ok: false, status: 404, json: async () => ({}) };
    const body = routes[href];
    if (body instanceof Error) throw body;
    return { ok: true, status: 200, json: async () => body };
  };
  return { asked, restore: () => (global.fetch = original) };
}

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const mojang = {
  [MANIFEST]: {
    latest: { release: '26.4', snapshot: '26.4.1-rc-1' },
    versions: [
      { id: '26.4', type: 'release', url: 'https://piston-meta.mojang.com/v1/packages/a/26.4.json' },
      { id: '1.21.11', type: 'release', url: 'https://piston-meta.mojang.com/v1/packages/b/1.21.11.json' },
    ],
  },
  'https://piston-meta.mojang.com/v1/packages/a/26.4.json': { javaVersion: { majorVersion: 25 }, downloads: { server: { url: 'https://piston-data.mojang.com/v1/objects/x/server.jar' } } },
  'https://piston-meta.mojang.com/v1/packages/b/1.21.11.json': { downloads: { server: { url: 'https://piston-data.mojang.com/v1/objects/y/server.jar' } } },
};

const fillBuild = (id, channel, name) => ({ id, channel, downloads: { 'server:default': { name, url: `https://fill-data.papermc.io/v1/objects/${id}/${name}` } } });

test('vanilla reads Mojang\'s piston-meta manifest and its Java requirement', async () => {
  const stub = stubFetch(mojang);
  try {
    const latest = await RESOLVERS.vanilla({ MC_VERSION: 'latest' });
    assert.strictEqual(latest.RESOLVED_VERSION, '26.4');
    assert.strictEqual(latest.JAVA_VERSION, '25');
    assert.match(latest.DOWNLOAD_URL, /piston-data\.mojang\.com/);
    // No javaVersion in the metadata: fall back on the release line, not a fixed 21.
    const old = await RESOLVERS.vanilla({ MC_VERSION: '1.21.11' });
    assert.strictEqual(old.JAVA_VERSION, '21');
    assert.ok(stub.asked.every((u) => !u.includes('launchermeta')));
  } finally {
    stub.restore();
  }
});

test('Paper takes the newest version with a stable build from Fill v3', async () => {
  const F = 'https://fill.papermc.io/v3/projects/paper';
  const stub = stubFetch({
    ...mojang,
    [F]: { project: { id: 'paper' }, versions: { '1.21': ['1.21.11', '1.21.10'], '26.4': ['26.4.1-rc-1', '26.4'], '26.3': ['26.3'] } },
    [`${F}/versions/26.4/builds`]: [fillBuild(7, 'BETA', 'paper-26.4-7.jar'), fillBuild(6, 'ALPHA', 'paper-26.4-6.jar')],
    [`${F}/versions/26.3/builds`]: [fillBuild(40, 'BETA', 'paper-26.3-40.jar'), fillBuild(39, 'STABLE', 'paper-26.3-39.jar')],
    [`${F}/versions/1.21.11/builds`]: [fillBuild(99, 'STABLE', 'paper-1.21.11-99.jar')],
  });
  try {
    const latest = await RESOLVERS.paper({ MC_VERSION: 'latest' });
    assert.strictEqual(latest.RESOLVED_VERSION, '26.3'); // 26.4 has no stable build yet; 26.x sorts above 1.21
    assert.strictEqual(latest.RESOLVED_BUILD, '39');
    assert.match(latest.DOWNLOAD_URL, /paper-26\.3-39\.jar$/);
    assert.strictEqual(latest.JAVA_VERSION, '25'); // guessed for 26.x when Mojang's manifest lacks the version
    // A version the user chose is installed even when it only has experimental builds.
    const picked = await RESOLVERS.paper({ MC_VERSION: '26.4' });
    assert.strictEqual(picked.RESOLVED_BUILD, '7');
    await assert.rejects(RESOLVERS.paper({ MC_VERSION: '9.9' }), /404/);
  } finally {
    stub.restore();
  }
});

test('Velocity prefers RECOMMENDED builds and reads its Java from Fill', async () => {
  const F = 'https://fill.papermc.io/v3/projects/velocity';
  const stub = stubFetch({
    [F]: { project: { id: 'velocity' }, versions: { '4.0.0': ['4.3.1', '4.3.0', '4.4.0-SNAPSHOT'], '3.0.0': ['3.4.0'] } },
    [`${F}/versions/4.3.1/builds`]: [fillBuild(46, 'BETA', 'velocity-4.3.1-46.jar'), fillBuild(45, 'RECOMMENDED', 'velocity-4.3.1-45.jar')],
    [`${F}/versions/4.3.1`]: { version: { id: '4.3.1', support: { status: 'SUPPORTED' }, java: { version: { minimum: 26 } } }, builds: [46, 45] },
    [`${F}/versions/3.4.0/builds`]: [fillBuild(500, 'STABLE', 'velocity-3.4.0-500.jar')],
  });
  try {
    const latest = await RESOLVERS.velocity({ VELOCITY_VERSION: 'latest' });
    assert.strictEqual(latest.RESOLVED_VERSION, '4.3.1');
    assert.strictEqual(latest.RESOLVED_BUILD, '45');
    assert.strictEqual(latest.JAVA_VERSION, '26');
    // Fill's version details unreadable: Velocity 3.x falls back to Java 21.
    const old = await RESOLVERS.velocity({ VELOCITY_VERSION: '3.4.0' });
    assert.strictEqual(old.RESOLVED_BUILD, '500');
    assert.strictEqual(old.JAVA_VERSION, '21');
  } finally {
    stub.restore();
  }
});

test('Purpur installs the release Purpur calls current, not a bleeding-edge one', async () => {
  const P = 'https://api.purpurmc.org/v2/purpur';
  const stub = stubFetch({
    ...mojang,
    [P]: { project: 'purpur', metadata: { current: '26.3' }, versions: ['1.21.10', '1.21.11', '26.1.2', '26.2', '26.3', '26.4'] },
    [`${P}/26.3/latest`]: { project: 'purpur', version: '26.3', build: '2662', result: 'SUCCESS' },
  });
  try {
    const out = await RESOLVERS.purpur({ MC_VERSION: 'latest' });
    assert.strictEqual(out.RESOLVED_VERSION, '26.3');
    assert.strictEqual(out.RESOLVED_BUILD, '2662');
    assert.strictEqual(out.DOWNLOAD_URL, `${P}/26.3/latest/download`);
    const options = await getOptions('purpur-version');
    assert.strictEqual(options.recommended, '26.3');
    assert.deepStrictEqual(options.options.slice(0, 3).map((o) => o.value), ['26.4', '26.3', '26.2']);
    assert.strictEqual(options.options[0].note, 'Bleeding-edge builds');
    assert.strictEqual(options.options[1].recommended, true);
  } finally {
    stub.restore();
  }
});

test('Forge sorts year-based Minecraft versions above 1.x', async () => {
  const stub = stubFetch({
    ...mojang,
    'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json': {
      promos: { '1.21.11-latest': '61.2.5', '1.21.11-recommended': '61.2.4', '26.3-recommended': '66.1.11', '26.3-latest': '66.1.11', '26.4-latest': '67.0.4', '26.1.2-latest': '64.1.6' },
    },
  });
  try {
    const out = await RESOLVERS.forge({ MC_VERSION: 'latest', LOADER_VERSION: 'latest' });
    assert.strictEqual(out.GAME_VERSION, '26.4');
    assert.strictEqual(out.LOADER_VERSION_RESOLVED, '67.0.4');
    assert.strictEqual(out.JAVA_VERSION, '25');
    assert.match(out.LOADER_URL, /forge\/26\.4-67\.0\.4\/forge-26\.4-67\.0\.4-installer\.jar$/);
  } finally {
    stub.restore();
  }
});

test('Bedrock latest comes from Mojang\'s download links; previews use the preview folder', async () => {
  const LINKS = 'https://net-secondary.web.minecraft-services.net/api/v1.0/download/links';
  const INDEX = 'https://raw.githubusercontent.com/Bedrock-OSS/BDS-Versions/main/versions.json';
  const index = {
    linux: { stable: '1.26.70.3', preview: '1.27.0.22', versions: ['1.26.66.1', '1.26.70.3'], preview_versions: ['1.27.0.20', '1.27.0.22'] },
    windows: { stable: '1.26.70.3', preview: '1.27.0.22', versions: ['1.26.66.1', '1.26.70.3'], preview_versions: ['1.27.0.20', '1.27.0.22'] },
  };
  const links = {
    result: {
      links: [
        { downloadType: 'serverBedrockWindows', downloadUrl: 'https://www.minecraft.net/bedrockdedicatedserver/bin-win/bedrock-server-1.26.71.1.zip' },
        { downloadType: 'serverBedrockLinux', downloadUrl: 'https://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-1.26.71.1.zip' },
        { downloadType: 'serverBedrockPreviewLinux', downloadUrl: 'https://www.minecraft.net/bedrockdedicatedserver/bin-linux-preview/bedrock-server-1.27.0.22.zip' },
      ],
    },
  };
  let stub = stubFetch({ [LINKS]: links, [INDEX]: index });
  try {
    const linux = await RESOLVERS.bedrock({ BEDROCK_VERSION: 'latest' }, 'linux');
    assert.strictEqual(linux.RESOLVED_VERSION, '1.26.71.1');
    assert.strictEqual(linux.DOWNLOAD_URL, 'https://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-1.26.71.1.zip');
    const win = await RESOLVERS.bedrock({ BEDROCK_VERSION: 'latest' }, 'windows');
    assert.match(win.DOWNLOAD_URL, /\/bin-win\/bedrock-server-1\.26\.71\.1\.zip$/);
    const preview = await RESOLVERS.bedrock({ BEDROCK_VERSION: '1.27.0.22' }, 'linux');
    assert.strictEqual(preview.DOWNLOAD_URL, 'https://www.minecraft.net/bedrockdedicatedserver/bin-linux-preview/bedrock-server-1.27.0.22.zip');
    const previewWin = await RESOLVERS.bedrock({ BEDROCK_VERSION: '1.27.0.20' }, 'windows');
    assert.match(previewWin.DOWNLOAD_URL, /\/bin-win-preview\/bedrock-server-1\.27\.0\.20\.zip$/);
    const pinned = await RESOLVERS.bedrock({ BEDROCK_VERSION: '1.26.66.1' }, 'linux');
    assert.match(pinned.DOWNLOAD_URL, /\/bin-linux\/bedrock-server-1\.26\.66\.1\.zip$/);
  } finally {
    stub.restore();
  }
  // Mojang's links unreachable or odd-looking: the community index's stable build.
  for (const answer of [new Error('offline'), { result: { links: [{ downloadType: 'serverBedrockLinux', downloadUrl: 'https://example.invalid/x.zip' }] } }]) {
    stub = stubFetch({ [LINKS]: answer, [INDEX]: index });
    try {
      const out = await RESOLVERS.bedrock({ BEDROCK_VERSION: 'latest' }, 'linux');
      assert.strictEqual(out.DOWNLOAD_URL, 'https://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-1.26.70.3.zip');
    } finally {
      stub.restore();
    }
  }
  // Index unreachable for a pinned version: assume a release.
  stub = stubFetch({});
  try {
    const out = await RESOLVERS.bedrock({ BEDROCK_VERSION: '1.26.70.3' }, 'linux');
    assert.match(out.DOWNLOAD_URL, /\/bin-linux\/bedrock-server-1\.26\.70\.3\.zip$/);
  } finally {
    stub.restore();
  }
});
