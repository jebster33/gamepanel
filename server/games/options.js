'use strict';

/**
 * Live option lists for template dropdowns.
 *
 * Templates declare `"source": "<id>"` on a variable and the deploy form turns
 * it into a select populated from here, with the newest usable choice marked
 * as recommended. Everything is cached briefly and fails soft — the form falls
 * back to a plain text field if a provider is unreachable.
 */

const { logger } = require('../core/util');

const UA = 'GamePanel/1.0 (+https://github.com/jebster33/gamepanel)';
const TTL_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 8000;

const cache = new Map();
// Every distinct search text is a key, and anyone signed in can make up search texts.
const MAX_CACHED = 200;
const MAX_QUERY = 100;

/** Keep a result, dropping expired entries and then the oldest once the cache is full. */
function remember(key, value) {
  const now = Date.now();
  if (cache.size >= MAX_CACHED) for (const [k, v] of cache) if (now - v.at >= TTL_MS) cache.delete(k);
  while (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
  cache.delete(key);
  cache.set(key, { at: now, value });
}

async function getJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname} responded ${res.status}`);
  return res.json();
}

/** Sort Minecraft-style versions newest first ("1.21.11" > "1.21.9"). */
function compareVersions(a, b) {
  const pa = String(a).split(/[.\-+]/);
  const pb = String(b).split(/[.\-+]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = Number(pa[i]);
    const nb = Number(pb[i]);
    if (Number.isFinite(na) && Number.isFinite(nb)) {
      if (na !== nb) return nb - na;
    } else {
      const sa = pa[i] ?? '';
      const sb = pb[i] ?? '';
      if (sa !== sb) return sa < sb ? 1 : -1;
    }
  }
  return 0;
}

const isPrerelease = (version) => /-(rc|pre|snapshot|exp)/i.test(String(version));

/** Terraria dedicated-server builds from 1.4.4.9 on, as listed on terraria.wiki.gg/wiki/Dedicated_Server. */
const TERRARIA_PAST_BUILDS = ['1449', '1450', '1451', '1452', '1453', '1454', '1455', '1456', '1457', '1458', '146', '1461'];

const PROVIDERS = {
  /** Mojang's own release list, newest first. */
  'minecraft-release': async () => {
    const data = await getJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
    const latest = data.latest?.release;
    const options = data.versions
      .filter((v) => v.type === 'release')
      .slice(0, 60)
      .map((v) => ({ value: v.id, label: v.id, recommended: v.id === latest }));
    return { options, recommended: latest };
  },

  /** PaperMC builds (v3 "fill" API — v2 was sunset). */
  'paper-version': async () => {
    const data = await getJson('https://fill.papermc.io/v3/projects/paper');
    const all = Object.values(data.versions || {}).flat();
    const stable = all.filter((v) => !isPrerelease(v)).sort(compareVersions);
    const newest = stable[0];
    return {
      options: stable.slice(0, 60).map((v) => ({ value: v, label: v, recommended: v === newest })),
      recommended: newest,
    };
  },

  /** Velocity proxy releases. */
  'velocity-version': async () => {
    const data = await getJson('https://fill.papermc.io/v3/projects/velocity');
    const stable = Object.values(data.versions || {})
      .flat()
      .filter((v) => !isPrerelease(v))
      .sort(compareVersions);
    return { options: stable.slice(0, 30).map((v) => ({ value: v, label: v, recommended: v === stable[0] })), recommended: stable[0] };
  },

  /** Fabric's stable game versions. */
  'fabric-game-version': async () => {
    const data = await getJson('https://meta.fabricmc.net/v2/versions/game');
    const stable = data.filter((v) => v.stable).map((v) => v.version);
    const newest = stable[0];
    return {
      options: stable.slice(0, 60).map((v) => ({ value: v, label: v, recommended: v === newest })),
      recommended: newest,
    };
  },

  /** Fabric loader builds; the API flags the current stable one. */
  'fabric-loader': async () => {
    const data = await getJson('https://meta.fabricmc.net/v2/versions/loader');
    const stable = data.find((v) => v.stable)?.version || data[0]?.version;
    return {
      options: data.slice(0, 40).map((v) => ({
        value: v.version,
        label: v.version,
        recommended: v.version === stable,
        note: v.version === stable ? 'Current stable loader' : undefined,
      })),
      recommended: stable,
    };
  },

  'purpur-version': async () => {
    const data = await getJson('https://api.purpurmc.org/v2/purpur');
    const stable = (data.versions || []).filter((v) => !isPrerelease(v)).sort(compareVersions);
    // Purpur names its current release; anything newer is a bleeding-edge build.
    const current = stable.includes(data.metadata?.current) ? data.metadata.current : stable[0];
    return {
      options: stable.slice(0, 60).map((v) => ({ value: v, label: v, recommended: v === current, note: compareVersions(v, current) < 0 ? 'Bleeding-edge builds' : undefined })),
      recommended: current,
    };
  },

  /** Minecraft versions Forge has a promoted build for. */
  'forge-game-version': async () => {
    const promos = (await getJson('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json')).promos || {};
    const games = [...new Set(Object.keys(promos).map((k) => k.replace(/-(latest|recommended)$/, '')))].sort(compareVersions);
    return {
      options: games.slice(0, 60).map((v, i) => ({ value: v, label: v, recommended: i === 0, note: promos[`${v}-recommended`] ? undefined : 'No recommended build yet' })),
      recommended: games[0],
    };
  },

  /** Minecraft versions NeoForge supports, read from its version numbers. */
  'neoforge-game-version': async () => {
    const data = await getJson('https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge');
    const { neoforgeGameVersion } = require('./resolvers');
    const versions = (data.versions || []).filter((v) => /^\d+\.\d+\./.test(v));
    const games = [...new Set(versions.map(neoforgeGameVersion))].sort(compareVersions);
    // Recommend the newest game that has a stable build, not one that only has betas.
    const stableGames = new Set(versions.filter((v) => !/beta|alpha/i.test(v)).map(neoforgeGameVersion));
    const recommended = games.find((g) => stableGames.has(g)) || games[0];
    return {
      options: games.slice(0, 40).map((v) => ({ value: v, label: v, recommended: v === recommended, note: stableGames.has(v) ? undefined : 'Beta builds only' })),
      recommended,
    };
  },

  'quilt-game-version': async () => {
    const data = await getJson('https://meta.quiltmc.org/v3/versions/game');
    const stable = data.filter((v) => v.stable).map((v) => v.version);
    return { options: stable.slice(0, 60).map((v, i) => ({ value: v, label: v, recommended: i === 0 })), recommended: stable[0] };
  },

  /**
   * Bedrock dedicated server builds. Mojang publishes no index, so this uses
   * the community-maintained Bedrock-OSS list, which tracks the same CDN the
   * installer downloads from.
   */
  'bedrock-version': async () => {
    const data = await getJson('https://raw.githubusercontent.com/Bedrock-OSS/BDS-Versions/main/versions.json');
    const linux = data.linux || {};
    const releases = [...(linux.versions || [])].reverse().slice(0, 40);
    const stable = linux.stable;
    const options = releases.map((v) => ({
      value: v,
      label: v,
      recommended: v === stable,
      note: v === stable ? 'Current stable release' : undefined,
    }));
    if (linux.preview) {
      options.unshift({ value: linux.preview, label: `${linux.preview} (preview)`, note: 'Preview build — expect bugs' });
    }
    return { options, recommended: stable || releases[0] };
  },

  /**
   * terraria.org only lists the current dedicated-server zip, so the builds
   * since 1.4.4.9 are added from a fixed list (old zips stay up) so that a
   * server can stay on the build its players or TShock are on.
   */
  'terraria-build': async () => {
    const { terrariaBuildsFromNames, terrariaVersion } = require('./resolvers');
    const names = await getJson('https://terraria.org/api/get/dedicated-servers-names');
    const newest = terrariaBuildsFromNames(names)[0];
    if (!newest) throw new Error('no builds listed');
    const builds = terrariaBuildsFromNames([newest, ...TERRARIA_PAST_BUILDS].map((b) => `terraria-server-${b}.zip`));
    const options = builds.map((b) => ({
      value: b,
      label: `${terrariaVersion(b)} (build ${b})`,
      recommended: b === newest,
      note: b === newest ? 'Current release' : undefined,
    }));
    return { options, recommended: newest };
  },

  /** Cfx.re artifact channels, with the build number each currently points at. */
  'fivem-build': async () => {
    const data = await getJson('https://changelogs-live.fivem.net/api/changelog/versions/linux/server');
    return {
      options: [
        {
          value: 'recommended',
          label: `Recommended — build ${data.recommended}`,
          note: 'The build Cfx.re advises for production servers',
          recommended: true,
        },
        { value: 'latest', label: `Latest — build ${data.latest}`, note: 'Newest artifacts, may be untested' },
      ],
      recommended: 'recommended',
    };
  },

  /** Popular Modrinth modpacks, newest-and-biggest first. */
  'modrinth-modpack': async (query) => {
    const params = new URLSearchParams({
      query: query || '',
      limit: '60',
      index: query ? 'relevance' : 'downloads',
      facets: JSON.stringify([['project_type:modpack']]),
    });
    const data = await getJson(`https://api.modrinth.com/v2/search?${params}`);
    const options = data.hits.map((hit) => ({
      value: hit.slug,
      label: `${hit.title} — ${Number(hit.downloads).toLocaleString()} downloads`,
      note: hit.description,
    }));
    if (options.length) options[0].recommended = true;
    return { options, recommended: options[0]?.value, searchable: true };
  },

  /** Versions of one modpack; driven by whichever pack is selected. */
  'modrinth-modpack-version': async (query) => {
    if (!query) return { options: [], error: 'Pick a modpack first' };
    const versions = await getJson(`https://api.modrinth.com/v2/project/${encodeURIComponent(query)}/version`);
    const usable = versions.filter((v) => v.files?.some((f) => f.filename.endsWith('.mrpack')));
    const newest = usable[0];
    return {
      options: usable.slice(0, 40).map((v) => ({
        value: v.id,
        label: `${v.version_number} — MC ${(v.game_versions || []).join(', ')}${
          v.version_type !== 'release' ? ` (${v.version_type})` : ''
        }`,
        note: (v.loaders || []).join(', '),
        recommended: v.id === newest?.id,
      })),
      recommended: newest?.id,
    };
  },

  /** Factorio release channels. */
  'factorio-channel': async () => ({
    options: [
      { value: 'stable', label: 'Stable', recommended: true },
      { value: 'latest', label: 'Experimental' },
    ],
    recommended: 'stable',
  }),
};

/**
 * @param {string} source provider id
 * @param {string} [query] refines the list — a search term, or the value of a
 *   field this one depends on (a modpack's versions need the modpack)
 */
async function getOptions(source, query = '') {
  const provider = PROVIDERS[source];
  if (!provider) return { options: [], error: `Unknown option source: ${source}` };
  query = String(query || '').slice(0, MAX_QUERY);

  const key = query ? `${source}:${query}` : source;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;

  try {
    const value = await provider(query);
    remember(key, value);
    return value;
  } catch (err) {
    logger.warn(`Option source "${key}" failed: ${err.message}`);
    // Serve a stale list rather than nothing if we ever had one.
    if (cached) return { ...cached.value, stale: true };
    return { options: [], error: `Could not load choices: ${err.message}` };
  }
}

module.exports = { getOptions, remember, cacheSize: () => cache.size, MAX_CACHED, SOURCES: Object.keys(PROVIDERS) };
