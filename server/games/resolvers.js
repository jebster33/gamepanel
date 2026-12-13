'use strict';

/**
 * Download resolution, performed by the panel rather than by the install
 * script.
 *
 * Install scripts run inside the game's own container, which has no Node and
 * no jq — so anything that requires reading JSON has to happen here. Each
 * resolver returns extra template variables (usually DOWNLOAD_URL and
 * RESOLVED_VERSION) that the script can then use with a plain gp_fetch.
 */

const { fail, logger } = require('../core/util');

const UA = 'GamePanel/1.0 (+https://github.com/jebster33/gamepanel)';
const TIMEOUT_MS = 15000;

async function getJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname} responded ${res.status}`);
  return res.json();
}

const isPrerelease = (version) => /-(rc|pre|snapshot|exp)/i.test(String(version));
const wantsLatest = (value) => !value || String(value).toLowerCase() === 'latest';

/** Sort versions newest first ("1.21.11" before "1.21.9"). */
function newestFirst(a, b) {
  const pa = String(a).split(/[.\-+]/);
  const pb = String(b).split(/[.\-+]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = Number(pa[i]);
    const nb = Number(pb[i]);
    if (Number.isFinite(na) && Number.isFinite(nb)) {
      if (na !== nb) return nb - na;
    } else if ((pa[i] ?? '') !== (pb[i] ?? '')) return (pa[i] ?? '') < (pb[i] ?? '') ? 1 : -1;
  }
  return 0;
}

/** Template variables for a loader installed by loaderInstallScript (Forge, NeoForge, Quilt). */
async function loaderVars(loader, game, label) {
  const pieces = await loaderInstallScript(loader, game);
  return {
    RESOLVED_VERSION: label,
    GAME_VERSION: game,
    LOADER: loader.name,
    LOADER_VERSION_RESOLVED: loader.version,
    LOADER_URL: pieces.url,
    LOADER_FILE: pieces.file,
    LOADER_RUN: pieces.run,
    START_SCRIPT: pieces.start,
    START_CMD: pieces.startCmd,
    DOWNLOAD_URL: pieces.url,
    JAVA_VERSION: String((await javaForMinecraft(game)) || guessJava(game)),
  };
}

const javaCache = new Map();

/**
 * Which Java a given Minecraft release needs. Mojang states this in the
 * version metadata (`javaVersion.majorVersion`), and it moves — 1.20 wanted
 * 17, later releases want 21, and current ones want 25. Guessing it wrong
 * produces an UnsupportedClassVersionError at boot, so ask rather than pin.
 */
/**
 * The Java a Minecraft version needs when Mojang cannot be asked: 26.x and
 * newer need 25, 1.20.5+ needs 21, 1.17 to 1.20.4 need 17, older ones 8.
 */
function guessJava(id) {
  const [a, b = 0, c = 0] = String(id || '')
    .split(/[.-]/)
    .map((x) => Number(x) || 0);
  if (a >= 26) return 25;
  if (a !== 1) return 21;
  if (b > 20 || (b === 20 && c >= 5)) return 21;
  if (b >= 17) return 17;
  return 8;
}

async function javaForMinecraft(id) {
  if (!id) return null;
  if (javaCache.has(id)) return javaCache.get(id);
  try {
    const manifest = await getJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
    const entry = manifest.versions.find((v) => v.id === id);
    if (!entry) return null;
    const detail = await getJson(entry.url);
    const major = detail.javaVersion?.majorVersion || null;
    javaCache.set(id, major);
    return major;
  } catch (err) {
    logger.debug(`could not read the Java requirement for ${id}: ${err.message}`);
    return null;
  }
}

/**
 * The Minecraft version a NeoForge build is for. Up to 1.21 NeoForge dropped
 * the leading "1." ("21.1.80" is 1.21.1, "21.0.x" is 1.21). Since Minecraft
 * moved to year-based numbers it keeps the game's own version and adds a
 * build: "26.1.2.71" is 26.1.2, "26.4.0.21-beta" is 26.4.
 */
function neoforgeGameVersion(version) {
  const [major, minor = '0', patch = '0'] = String(version || '').split('-')[0].split('.');
  if (Number(major) >= 26) return patch === '0' ? `${major}.${minor}` : `${major}.${minor}.${patch}`;
  return minor === '0' ? `1.${major}` : `1.${major}.${minor}`;
}

const BEDROCK_LINKS = 'https://net-secondary.web.minecraft-services.net/api/v1.0/download/links';
// Community index of every Bedrock server build (Mojang publishes only the current ones).
const BEDROCK_INDEX = 'https://raw.githubusercontent.com/Bedrock-OSS/BDS-Versions/main/versions.json';

const FILL = 'https://fill.papermc.io/v3/projects';

/**
 * A PaperMC project's build from Fill v3 (https://docs.papermc.io/misc/downloads-service/):
 * the chosen version, or the newest release that has a build on one of the
 * given channels, and that version's newest build, preferring those channels.
 * Builds come newest first.
 */
async function fillBuild(project, picked, channels) {
  const buildsOf = async (version) => {
    const data = await getJson(`${FILL}/${project}/versions/${encodeURIComponent(version)}/builds`);
    const builds = (Array.isArray(data) ? data : data.builds || []).filter((b) => b?.downloads?.['server:default']?.url);
    const preferred = builds.filter((b) => channels.includes(b.channel));
    return { preferred: preferred[0], any: builds[0] };
  };
  if (picked) {
    const { preferred, any } = await buildsOf(picked);
    if (!preferred && !any) throw new Error(`no ${project} build published for ${picked}`);
    return { version: picked, build: preferred || any };
  }
  const info = await getJson(`${FILL}/${project}`);
  const versions = Object.values(info.versions || {})
    .flat()
    .filter((v) => !isPrerelease(v))
    .sort(newestFirst);
  if (!versions.length) throw new Error(`could not work out which ${project} version to install`);
  // A brand-new version can have only experimental builds for a while; PaperMC asks for stable ones.
  let fallback = null;
  for (const version of versions.slice(0, 3)) {
    const { preferred, any } = await buildsOf(version);
    if (preferred) return { version, build: preferred };
    if (any && !fallback) fallback = { version, build: any };
  }
  if (fallback) return fallback;
  throw new Error(`no ${project} build published for ${versions[0]}`);
}

/** The minimum Java Fill states for a PaperMC project's version, or null. */
async function fillJava(project, version) {
  try {
    const data = await getJson(`${FILL}/${project}/versions/${encodeURIComponent(version)}`);
    const min = Number((data.version || data)?.java?.version?.minimum);
    return Number.isInteger(min) && min >= 8 ? min : null;
  } catch (err) {
    logger.debug(`could not read the Java requirement for ${project} ${version}: ${err.message}`);
    return null;
  }
}

/**
 * Terraria names its server zips after the version with the dots taken out:
 * 1.4.6.2 is build 1462, 1.4.6 is build 146 and 1.4.4.8.1 is build 14481.
 * Accept either spelling and hand back the build, or '' if it is neither.
 */
function terrariaBuild(value) {
  const text = String(value ?? '').trim();
  if (/^\d+$/.test(text)) return text;
  if (/^\d+(\.\d+)+$/.test(text)) return text.replace(/\./g, '');
  return '';
}

/** "1462" -> "1.4.6.2". Every part of a Terraria version is a single digit. */
const terrariaVersion = (build) => String(build).split('').join('.');

/** Builds named in terraria.org's zip list, newest first and without repeats. */
function terrariaBuildsFromNames(names) {
  const builds = (Array.isArray(names) ? names : []).map((n) => String(n).match(/(\d+)\.zip$/)?.[1]).filter(Boolean);
  return [...new Set(builds)].sort((a, b) => newestFirst(terrariaVersion(a), terrariaVersion(b)));
}

const RESOLVERS = {
  /** PaperMC: pick a version, then its newest stable build. */
  async paper(vars) {
    const picked = wantsLatest(vars.MC_VERSION) ? null : vars.MC_VERSION;
    const { version, build } = await fillBuild('paper', picked, ['STABLE']);
    return {
      DOWNLOAD_URL: build.downloads['server:default'].url,
      RESOLVED_VERSION: version,
      RESOLVED_BUILD: String(build.id ?? ''),
      GAME_VERSION: version,
      LOADER: 'paper',
      JAVA_VERSION: String((await javaForMinecraft(version)) || guessJava(version)),
    };
  },

  /** Velocity, PaperMC's proxy for Minecraft networks: newest release (or a chosen one) and its newest build. */
  async velocity(vars) {
    const picked = wantsLatest(vars.VELOCITY_VERSION) ? null : vars.VELOCITY_VERSION;
    // Velocity marks its vetted builds RECOMMENDED (v2's "promoted").
    const { version, build } = await fillBuild('velocity', picked, ['RECOMMENDED', 'STABLE']);
    // Fill states each version's minimum Java; if it cannot be read, Velocity 4 is built for Java 25 and 3.x runs on 21.
    const java = await fillJava('velocity', version);
    return {
      DOWNLOAD_URL: build.downloads['server:default'].url,
      RESOLVED_VERSION: version,
      RESOLVED_BUILD: String(build.id ?? ''),
      LOADER: 'velocity',
      JAVA_VERSION: String(java || (Number(String(version).split('.')[0]) >= 4 ? 25 : 21)),
    };
  },

  /** Mojang's own server jar for a release. */
  async vanilla(vars) {
    const manifest = await getJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
    const id = wantsLatest(vars.MC_VERSION) ? manifest.latest.release : vars.MC_VERSION;
    const entry = manifest.versions.find((v) => v.id === id);
    if (!entry) throw new Error(`unknown Minecraft version "${id}"`);
    const detail = await getJson(entry.url);
    const url = detail.downloads?.server?.url;
    if (!url) throw new Error(`Minecraft ${id} has no dedicated server download`);
    return {
      DOWNLOAD_URL: url,
      RESOLVED_VERSION: id,
      GAME_VERSION: id,
      LOADER: 'vanilla',
      JAVA_VERSION: String(detail.javaVersion?.majorVersion || guessJava(id)),
    };
  },

  /** Fabric's prebuilt server launcher for game + loader + installer. */
  async fabric(vars) {
    let game = vars.MC_VERSION;
    if (wantsLatest(game)) {
      const games = await getJson('https://meta.fabricmc.net/v2/versions/game');
      game = games.find((v) => v.stable)?.version;
    }
    let loader = vars.LOADER_VERSION;
    if (wantsLatest(loader)) {
      const loaders = await getJson('https://meta.fabricmc.net/v2/versions/loader');
      loader = (loaders.find((v) => v.stable) || loaders[0])?.version;
    }
    const installers = await getJson('https://meta.fabricmc.net/v2/versions/installer');
    const installer = (installers.find((v) => v.stable) || installers[0])?.version;
    if (!game || !loader || !installer) throw new Error('could not resolve the Fabric version combination');

    return {
      DOWNLOAD_URL: `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(game)}/${encodeURIComponent(
        loader
      )}/${encodeURIComponent(installer)}/server/jar`,
      RESOLVED_VERSION: `${game} (loader ${loader})`,
      GAME_VERSION: game,
      LOADER: 'fabric',
      JAVA_VERSION: String((await javaForMinecraft(game)) || guessJava(game)),
    };
  },

  /** Purpur: a Paper fork with extra gameplay settings; same plugins. */
  async purpur(vars) {
    let version = vars.MC_VERSION;
    if (wantsLatest(version)) {
      const project = await getJson('https://api.purpurmc.org/v2/purpur');
      // Purpur names its current release; newer versions in the list are bleeding-edge builds.
      version = project.metadata?.current || [...(project.versions || [])].filter((v) => !isPrerelease(v)).sort(newestFirst)[0];
    }
    if (!version) throw new Error('could not work out which Minecraft version to install');
    const build = await getJson(`https://api.purpurmc.org/v2/purpur/${encodeURIComponent(version)}/latest`);
    return {
      DOWNLOAD_URL: `https://api.purpurmc.org/v2/purpur/${encodeURIComponent(version)}/latest/download`,
      RESOLVED_VERSION: version,
      RESOLVED_BUILD: String(build.build || ''),
      GAME_VERSION: version,
      LOADER: 'purpur',
      JAVA_VERSION: String((await javaForMinecraft(version)) || guessJava(version)),
    };
  },

  /** Forge: the promoted (recommended, else latest) build for a Minecraft version. */
  async forge(vars) {
    const promos = (await getJson('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json')).promos || {};
    let game = vars.MC_VERSION;
    if (wantsLatest(game)) game = [...new Set(Object.keys(promos).map((k) => k.replace(/-(latest|recommended)$/, '')))].sort(newestFirst)[0];
    let version = vars.LOADER_VERSION;
    if (wantsLatest(version)) version = promos[`${game}-recommended`] || promos[`${game}-latest`];
    if (!game || !version) throw new Error(`Forge has no build for Minecraft ${game}`);
    return loaderVars({ name: 'forge', version }, game, `${game} (Forge ${version})`);
  },

  /** NeoForge: versions are numbered after the game ("21.1.x" is Minecraft 1.21.1, "26.1.2.x" is 26.1.2). */
  async neoforge(vars) {
    const data = await getJson('https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge');
    const all = (data.versions || []).filter((v) => /^\d+\.\d+\.\d+/.test(v));
    const gameOf = neoforgeGameVersion;
    const stable = all.filter((v) => !/beta|alpha/i.test(v));
    let game = vars.MC_VERSION;
    if (wantsLatest(game)) game = gameOf((stable.length ? stable : all).sort(newestFirst)[0] || '');
    let version = vars.LOADER_VERSION;
    if (wantsLatest(version)) {
      const forGame = all.filter((v) => gameOf(v) === game);
      version = (forGame.filter((v) => !/beta|alpha/i.test(v)).sort(newestFirst)[0]) || forGame.sort(newestFirst)[0];
    }
    if (!version) throw new Error(`NeoForge has no build for Minecraft ${game}`);
    return loaderVars({ name: 'neoforge', version }, game, `${game} (NeoForge ${version})`);
  },

  /** Quilt: Fabric-compatible loader, installed with its own installer. */
  async quilt(vars) {
    let game = vars.MC_VERSION;
    if (wantsLatest(game)) game = (await getJson('https://meta.quiltmc.org/v3/versions/game')).find((v) => v.stable)?.version;
    let version = vars.LOADER_VERSION;
    if (wantsLatest(version)) {
      const loaders = await getJson('https://meta.quiltmc.org/v3/versions/loader');
      version = (loaders.find((v) => !/beta|pre/i.test(v.version)) || loaders[0])?.version;
    }
    if (!game || !version) throw new Error('could not resolve the Quilt version combination');
    return loaderVars({ name: 'quilt', version }, game, `${game} (Quilt ${version})`);
  },

  /** Bedrock dedicated server zip from Mojang's CDN. */
  async bedrock(vars, platform) {
    const os = platform === 'windows' ? 'windows' : 'linux';
    const dir = os === 'windows' ? 'win' : 'linux';
    let version = vars.BEDROCK_VERSION;
    if (wantsLatest(version)) {
      // Mojang's own download links, the ones minecraft.net's download page uses.
      try {
        const links = (await getJson(BEDROCK_LINKS)).result?.links || [];
        const url = links.find((l) => l.downloadType === (os === 'windows' ? 'serverBedrockWindows' : 'serverBedrockLinux'))?.downloadUrl;
        const found = String(url || '').match(new RegExp(`^https://www\\.minecraft\\.net/bedrockdedicatedserver/bin-${dir}/bedrock-server-(\\d+(?:\\.\\d+)+)\\.zip$`));
        if (found) return { DOWNLOAD_URL: url, GAME_VERSION: found[1], RESOLVED_VERSION: found[1] };
      } catch (err) {
        logger.debug(`Mojang's Bedrock download links could not be read: ${err.message}`);
      }
      version = (await getJson(BEDROCK_INDEX))[os]?.stable;
    }
    if (!version) throw new Error('could not work out the current Bedrock version');
    // Preview builds live in their own folder on the CDN.
    let preview = false;
    try {
      const list = (await getJson(BEDROCK_INDEX))[os] || {};
      preview = (list.preview_versions || []).includes(version) && !(list.versions || []).includes(version);
    } catch (err) {
      logger.debug(`could not tell whether Bedrock ${version} is a preview: ${err.message}`);
    }
    return {
      DOWNLOAD_URL: `https://www.minecraft.net/bedrockdedicatedserver/bin-${dir}${preview ? '-preview' : ''}/bedrock-server-${version}.zip`,
      GAME_VERSION: version,
      RESOLVED_VERSION: version,
    };
  },

  /** Terraria's dedicated server zip. */
  async terraria(vars) {
    let build;
    if (wantsLatest(vars.TERRARIA_BUILD)) {
      const names = await getJson('https://terraria.org/api/get/dedicated-servers-names');
      build = terrariaBuildsFromNames(names)[0];
      if (!build) throw new Error('could not work out the current Terraria build');
    } else {
      build = terrariaBuild(vars.TERRARIA_BUILD);
      if (!build) throw new Error(`"${vars.TERRARIA_BUILD}" is not a Terraria build (use a version like 1.4.6.2 or a build like 1462)`);
    }
    return {
      DOWNLOAD_URL: `https://terraria.org/api/download/pc-dedicated-server/terraria-server-${build}.zip`,
      RESOLVED_VERSION: build,
      RESOLVED_BUILD: String(build),
    };
  },

  /**
   * A Modrinth modpack (.mrpack).
   *
   * The pack index is JSON inside a zip, which the container cannot read, so
   * the panel unpacks the index here and hands the install script a finished
   * list of downloads, a loader install snippet and a start script.
   */
  async 'modrinth-modpack'(vars, platform, extra = {}) {
    // The same template installs CurseForge packs; the server remembers which store its pack came from.
    if (vars.MODPACK_SOURCE === 'curseforge') {
      return require('./curseforge-pack').resolveCurseforgePack(vars, extra.curseforgeKey, {
        readZipJson: readZipJson,
        loaderInstallScript,
        javaForMinecraft,
        shq,
      });
    }
    const slug = String(vars.MODPACK || '').trim();
    if (!slug) throw new Error('no modpack selected');

    const versions = await getJson(`https://api.modrinth.com/v2/project/${encodeURIComponent(slug)}/version`);
    const usable = versions.filter((v) => v.files?.some((f) => f.filename.endsWith('.mrpack')));
    if (!usable.length) throw new Error(`"${slug}" has no server-installable versions`);
    const version = (vars.MODPACK_VERSION && usable.find((v) => v.id === vars.MODPACK_VERSION)) || usable[0];
    const file = version.files.find((f) => f.primary && f.filename.endsWith('.mrpack')) ||
      version.files.find((f) => f.filename.endsWith('.mrpack'));

    // Read the pack index straight out of the zip.
    const index = await readMrpackIndex(file.url);
    const game = index.dependencies?.minecraft;
    const loader = detectLoader(index.dependencies);

    // Whether players have to install the pack locally, and where they get it.
    const project = await getJson(`https://api.modrinth.com/v2/project/${encodeURIComponent(slug)}`).catch(() => ({}));
    if (!game) throw new Error('the pack does not say which Minecraft version it needs');
    if (!loader) throw new Error('the pack uses a mod loader GamePanel cannot install yet');

    // Client-only mods crash a dedicated server (Forge and NeoForge abort the
    // whole load). `env` is optional in the mrpack spec, so anything the pack
    // did not label gets looked up on Modrinth by file hash before we decide.
    const wanted = await filterServerFiles(index.files || []);
    const skipped = (index.files || []).length - wanted.length;

    const files = wanted
      .map((entry) => {
        const target = String(entry.path).replace(/^[/\\]+/, '');
        const url = entry.downloads?.find((u) => /^https:\/\//.test(u));
        if (!url || target.split(/[\\/]/).includes('..')) return null;
        return { url, path: target };
      })
      .filter(Boolean);
    const downloads = files.map((f) => `gp_fetch ${shq(f.url)} ${shq(f.path)}`);

    const loaderInstall = await loaderInstallScript(loader, game);

    return {
      DOWNLOAD_URL: file.url,
      MRPACK_FILE: file.filename,
      RESOLVED_VERSION: `${index.name || slug} ${index.versionId || version.version_number}`,
      PACK_NAME: index.name || project.title || slug,
      PACK_SLUG: project.slug || slug,
      PACK_VERSION_NUMBER: version.version_number,
      PACK_VERSION_ID: version.id,
      PACK_URL: `https://modrinth.com/modpack/${project.slug || slug}`,
      PACK_VERSION_URL: `https://modrinth.com/modpack/${project.slug || slug}/version/${encodeURIComponent(
        version.version_number
      )}`,
      PACK_CLIENT_REQUIRED: String(project.client_side !== 'unsupported'),
      PACK_ICON: project.icon_url || '',
      PACK_MC_VERSION: game,
      PACK_LOADER: `${loader.name} ${loader.version}`,
      PACK_FILE_COUNT: String(downloads.length),
      PACK_SKIPPED: String(skipped),
      PACK_DOWNLOADS:
        (downloads.join('\n') || 'gp_log "This pack ships no separate downloads"') +
        (skipped ? `\ngp_log "Skipped ${skipped} client-only mod(s) — they would crash a dedicated server"` : ''),
      PACK_FILES: JSON.stringify(files),
      LOADER_INSTALL: loaderInstall.install,
      LOADER_URL: loaderInstall.url,
      LOADER_FILE: loaderInstall.file,
      LOADER_RUN: loaderInstall.run,
      START_SCRIPT: loaderInstall.start,
      START_CMD: loaderInstall.startCmd,
      GAME_VERSION: game,
      LOADER: loader.name,
      JAVA_VERSION: String((await javaForMinecraft(game)) || guessJava(game)),
    };
  },

  /** Cfx.re server artifacts for the chosen channel. */
  async fivem(vars, platform) {
    const data = await getJson(`https://changelogs-live.fivem.net/api/changelog/versions/${platform === 'windows' ? 'win32' : 'linux'}/server`);
    const latest = String(vars.FIVEM_BUILD || 'recommended').toLowerCase() === 'latest';
    const url = latest ? data.latest_download : data.recommended_download;
    if (!url) throw new Error('Cfx.re did not return an artifact download');
    return { DOWNLOAD_URL: url, RESOLVED_VERSION: latest ? data.latest : data.recommended };
  },
};

/**
 * @param {string} name  resolver id from the template's `resolve` field
 * @param {object} vars  the server's resolved template variables
 * @returns {Promise<Record<string,string>>} extra variables for the install script
 */
async function resolveDownload(name, vars, { platform = 'linux', curseforgeKey } = {}) {
  const resolver = RESOLVERS[name];
  if (!resolver) fail(400, `Template refers to an unknown resolver: ${name}`);
  try {
    const extra = await resolver(vars, platform, { curseforgeKey });
    logger.info(`Resolved ${name} download: ${extra.RESOLVED_VERSION || ''} ${extra.DOWNLOAD_URL}`);
    return extra;
  } catch (err) {
    // Surfaced in the install console, so the message has to make sense there.
    throw new Error(`Could not work out what to download: ${err.message}`);
  }
}

/* ------------------------------------------------------------- modpacks -- */

const shq = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;

/**
 * Pull modrinth.index.json out of a .mrpack without a zip library: read the
 * end-of-central-directory, find the entry, then inflate it.
 */
const readMrpackIndex = (url) => readZipJson(url, 'modrinth.index.json');

async function readZipJson(url, entryName) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`could not download the modpack (${res.status})`);
  const zip = Buffer.from(await res.arrayBuffer());

  // End of central directory: signature 0x06054b50, scanned from the tail.
  let eocd = -1;
  for (let i = zip.length - 22; i >= 0 && i > zip.length - 66000; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('the modpack file is not a valid zip');

  const entries = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);

  for (let i = 0; i < entries; i++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) break;
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);

    if (name === entryName) {
      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const localExtraLength = zip.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const raw = zip.subarray(start, start + compressedSize);
      const zlib = require('zlib');
      const json = method === 0 ? raw : zlib.inflateRawSync(raw, { maxOutputLength: 32 * 1024 * 1024 });
      return JSON.parse(json.toString('utf8'));
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`the modpack has no ${entryName}`);
}

/**
 * Decide which of a pack's files belong on a dedicated server.
 *
 * The pack's own `env` block wins when present. For the rest, Modrinth is
 * asked in bulk — hashes to versions, versions to projects — and any project
 * marked `server_side: unsupported` is dropped. Getting this wrong is not
 * cosmetic: a single client mod aborts a Forge/NeoForge server at boot.
 */
async function filterServerFiles(files) {
  const explicit = [];
  const unknown = [];
  for (const file of files) {
    const env = file.env?.server;
    if (env === 'unsupported') continue;
    if (env) explicit.push(file);
    else unknown.push(file);
  }
  if (!unknown.length) return explicit;

  const sides = new Map();
  try {
    const hashes = unknown.map((f) => f.hashes?.sha512).filter(Boolean);
    const hashToProject = new Map();

    for (const batch of chunk(hashes, 100)) {
      const res = await fetch('https://api.modrinth.com/v2/version_files', {
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/json' },
        body: JSON.stringify({ hashes: batch, algorithm: 'sha512' }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`version lookup failed (${res.status})`);
      const found = await res.json();
      for (const [hash, version] of Object.entries(found)) hashToProject.set(hash, version.project_id);
    }

    const ids = [...new Set([...hashToProject.values()])];
    for (const batch of chunk(ids, 100)) {
      const projects = await getJson(
        `https://api.modrinth.com/v2/projects?ids=${encodeURIComponent(JSON.stringify(batch))}`
      );
      for (const project of projects) sides.set(project.id, project.server_side);
    }

    for (const file of unknown) {
      const projectId = hashToProject.get(file.hashes?.sha512);
      const side = projectId ? sides.get(projectId) : null;
      if (side !== 'unsupported') explicit.push(file);
    }
    return explicit;
  } catch (err) {
    // If the lookup fails, keep everything rather than silently gutting a pack.
    logger.warn(`Could not check which pack files are server-safe: ${err.message}`);
    return [...explicit, ...unknown];
  }
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Which loader a pack wants, from its dependency map. */
function detectLoader(dependencies = {}) {
  const map = [
    ['fabric-loader', 'fabric'],
    ['quilt-loader', 'quilt'],
    ['neoforge', 'neoforge'],
    ['forge', 'forge'],
  ];
  for (const [key, name] of map) {
    if (dependencies[key]) return { name, version: dependencies[key] };
  }
  return null;
}

/**
 * How to install a loader's server, as pieces both installers understand:
 * a file to download, an optional command to run, and start scripts for
 * Linux (start.sh) and Windows (start.cmd). Fabric and Quilt publish a
 * ready-made launcher jar; Forge and NeoForge ship an installer.
 *
 * The Windows script calls java directly instead of Forge's run.bat, which
 * ends in "pause" and would keep a stopped server hanging.
 */
async function loaderInstallScript(loader, game) {
  // Both come from inside a modpack someone else made, and land in an install script and file paths:
  // only version-looking text is accepted.
  const VERSION = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,60}$/;
  if (!VERSION.test(String(game || '')) || !VERSION.test(String(loader?.version || ''))) {
    throw new Error('the pack names a Minecraft or loader version with characters GamePanel does not accept');
  }
  const memory = '${MEMORY:-2048}';
  const jvmArgsSh = `printf -- '-Xms%sM\\n-Xmx%sM\\n' "${memory}" "${memory}" > user_jvm_args.txt`;
  const jvmArgsCmd = '(echo -Xms%MEMORY%M& echo -Xmx%MEMORY%M)> user_jvm_args.txt';
  const cmd = (...lines) => ['@echo off', 'if "%MEMORY%"=="" set MEMORY=2048', ...lines].join('\r\n') + '\r\n';
  const sh = (...lines) => ['#!/usr/bin/env bash', ...lines].join('\n') + '\n';
  const piece = ({ url, file, run = '', start, startCmd }) => ({
    url,
    file,
    run,
    start,
    startCmd,
    // The old all-in-one bash snippet, kept for templates written against it.
    install: [`gp_fetch ${shq(url)} ${shq(file)}`, run ? `${run} || gp_die "The loader installer failed"` : '', run ? `rm -f ${shq(file)}` : '']
      .filter(Boolean)
      .join('\n'),
  });

  if (loader.name === 'fabric' || loader.name === 'quilt') {
    const base = loader.name === 'fabric' ? 'https://meta.fabricmc.net/v2' : 'https://meta.quiltmc.org/v3';
    const installers = await getJson(`${base}/versions/installer`);
    const installer = (installers.find((v) => v.stable) || installers[0])?.version;
    if (loader.name === 'quilt') {
      // Quilt has no prebuilt server jar endpoint; its installer writes one.
      const url = `https://maven.quiltmc.org/repository/release/org/quiltmc/quilt-installer/${installer}/quilt-installer-${installer}.jar`;
      return piece({
        url,
        file: 'loader-installer.jar',
        run: `java -jar loader-installer.jar install server ${game} ${loader.version} --install-dir=. --download-server`,
        start: sh(`exec java -Xms${memory}M -Xmx${memory}M \${JAVA_ARGS:-} -jar quilt-server-launch.jar nogui`),
        startCmd: cmd('java -Xms%MEMORY%M -Xmx%MEMORY%M %JAVA_ARGS% -jar quilt-server-launch.jar nogui'),
      });
    }
    return piece({
      url: `${base}/versions/loader/${encodeURIComponent(game)}/${encodeURIComponent(loader.version)}/${encodeURIComponent(installer)}/server/jar`,
      file: 'server.jar',
      start: sh(`exec java -Xms${memory}M -Xmx${memory}M \${JAVA_ARGS:-} -jar server.jar nogui`),
      startCmd: cmd('java -Xms%MEMORY%M -Xmx%MEMORY%M %JAVA_ARGS% -jar server.jar nogui'),
    });
  }

  if (loader.name === 'neoforge') {
    const v = loader.version;
    return piece({
      url: `https://maven.neoforged.net/releases/net/neoforged/neoforge/${v}/neoforge-${v}-installer.jar`,
      file: 'loader-installer.jar',
      run: 'java -jar loader-installer.jar --installServer',
      start: sh(jvmArgsSh, 'exec ./run.sh nogui'),
      startCmd: cmd(jvmArgsCmd, `java @user_jvm_args.txt @libraries/net/neoforged/neoforge/${v}/win_args.txt nogui`),
    });
  }

  // Forge. 1.17+ installs a run script and an args file; older ones a jar.
  const full = `${game}-${loader.version}`;
  return piece({
    url: `https://maven.minecraftforge.net/net/minecraftforge/forge/${full}/forge-${full}-installer.jar`,
    file: 'loader-installer.jar',
    run: 'java -jar loader-installer.jar --installServer',
    start: sh(jvmArgsSh, 'if [ -f run.sh ]; then exec ./run.sh nogui; fi', `exec java -Xms${memory}M -Xmx${memory}M -jar "$(ls forge-*.jar | grep -v installer | head -1)" nogui`),
    startCmd: cmd(
      jvmArgsCmd,
      `if exist "libraries\\net\\minecraftforge\\forge\\${full}\\win_args.txt" (`,
      `  java @user_jvm_args.txt @libraries/net/minecraftforge/forge/${full}/win_args.txt nogui`,
      '  exit /b %errorlevel%',
      ')',
      'for %%f in (forge-*.jar) do (',
      '  echo %%f | find /i "installer" >nul || (java -Xms%MEMORY%M -Xmx%MEMORY%M -jar "%%f" nogui & exit /b)',
      ')'
    ),
  });
}

module.exports = {
  resolveDownload,
  RESOLVERS,
  readMrpackIndex,
  readZipJson,
  detectLoader,
  loaderInstallScript,
  neoforgeGameVersion,
  terrariaBuild,
  terrariaVersion,
  terrariaBuildsFromNames,
};
