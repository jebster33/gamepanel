'use strict';

/** Lifecycle states a server moves through. */
const STATUS = {
  OFFLINE: 'offline',
  INSTALLING: 'installing',
  INSTALL_FAILED: 'install_failed',
  STARTING: 'starting',
  RUNNING: 'running',
  STOPPING: 'stopping',
  CRASHED: 'crashed',
};

/** Inside a container every server lives here, whatever the host path is. */
const CONTAINER_DIR = '/home/container';

/** How long a server gets to shut down cleanly before it is killed. */
const STOP_GRACE_MS = 45_000;

/** Crashes inside this window count towards the auto-restart limit. */
const CRASH_WINDOW_MS = 10 * 60_000;

/**
 * The Java release to install for a server that asks for `version`. Minecraft
 * 1.17 declares Java 16, but Adoptium never built a Java 16 JRE and there is
 * no eclipse-temurin:16-jre image, so it gets Java 17, which runs anything
 * built for 16.
 */
const JAVA_SUBSTITUTES = { 16: '17' };
function runtimeJava(version) {
  const want = String(version);
  return JAVA_SUBSTITUTES[want] || want;
}

module.exports = { STATUS, CONTAINER_DIR, STOP_GRACE_MS, CRASH_WINDOW_MS, runtimeJava };
