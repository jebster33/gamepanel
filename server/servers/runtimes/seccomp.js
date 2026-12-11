'use strict';

/**
 * Docker Engine 29.4.2 answered CVE-2026-31431 ("Copy Fail") by denying the
 * socketcall(2) system call in its default seccomp profile. 32-bit programs
 * open their network sockets through socketcall, so inside any container on
 * that engine they get ENOSYS and cannot connect anywhere. SteamCMD (a 32-bit
 * program) then fails its self-update with "http error 0" and "Steamcmd needs
 * to be online to update", and 32-bit game servers (Source engine) lose their
 * network too. Docker 29.4.3 reverted that deny (moby/moby#52537).
 *
 * On 29.4.2 the panel runs its containers with the profile Docker points to as
 * the workaround for that release: seccomp-socketcall.json is moby/profiles
 * tag seccomp/v0.2.1, seccomp/default.json, unchanged (sha256 536529b6...).
 * It is the default profile with socketcall allowed and AF_ALG and AF_VSOCK
 * still denied on socket(2), which is also what 29.4.3 enforces through
 * seccomp (29.4.3 adds an AppArmor rule against AF_ALG on top).
 */

const fs = require('fs');
const path = require('path');

const { logger } = require('../../core/util');

const PROFILE_FILE = path.join(__dirname, 'seccomp-socketcall.json');

/** True for an engine whose default profile denies socketcall. */
function blocksSocketcall(version) {
  return /^29\.4\.2(?![0-9])/.test(String(version || ''));
}

let cached;
function profile() {
  if (cached === undefined) {
    try {
      // Parse to check it, then send it compact: Docker takes the JSON inline.
      cached = JSON.stringify(JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8')));
    } catch (err) {
      logger.warn(`Could not load ${path.basename(PROFILE_FILE)}: ${err.message}`);
      cached = null;
    }
  }
  return cached;
}

/** Extra HostConfig.SecurityOpt entries for a container on this engine. */
function securityOpts(version) {
  if (!blocksSocketcall(version)) return [];
  const json = profile();
  return json ? [`seccomp=${json}`] : [];
}

const WARNING =
  'Docker 29.4.2 blocks the socketcall system call, so 32-bit programs (SteamCMD, Source engine servers) ' +
  'cannot reach the network in containers. GamePanel runs its containers with the seccomp profile Docker ' +
  'published for this release; update Docker to 29.4.3 or later to drop the workaround.';

module.exports = { blocksSocketcall, securityOpts, WARNING, PROFILE_FILE };
