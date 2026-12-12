'use strict';

/**
 * How much memory a server's container may use.
 *
 * A server's memory setting is what the game is given. For Java games the
 * panel passes it straight to the JVM as -Xms/-Xmx, so it is the heap size.
 * The JVM needs memory beyond the heap (metaspace, the JIT's code cache,
 * thread stacks, GC bookkeeping, Netty's direct buffers), and the kernel
 * kills a container that goes over its limit (exit 137) no matter how full
 * the heap is. So Java containers get headroom on top of the heap: a quarter
 * of it, and never less than 512 MB, because part of the JVM's own memory is
 * a fixed cost that does not shrink with a small heap.
 *
 * Why a quarter: itzg's docker-minecraft-server calls an extra 25% over the
 * heap "a general best practice", Microsoft's Java-on-containers guide puts
 * the heap at 75% of the container, and Red Hat's OpenJDK images default to
 * a heap of 80% of it. PaperMC asks for 1000-1500 MB below the machine's
 * memory, but that covers the operating system too, which a container does
 * not hold.
 *
 * Every other game uses its setting as the container limit, as before.
 */

const JAVA_HEADROOM = 0.25;
const JAVA_HEADROOM_MIN_MB = 512;

// "-Xmx{{MEMORY}}M", "-Xmx{{MEMORY_MB}}M" or "-Xmx${MEMORY}M" in a start command.
const HEAP_FROM_SETTING = /-Xmx\s*(?:\{\{\s*MEMORY(?:_MB)?\s*\}\}|\$\{?MEMORY(?:_MB)?\b)/;

/**
 * Whether the server's memory setting becomes the JVM heap. True for templates
 * that install Java (every one of them passes the setting to -Xmx, directly or
 * through the start script the installer writes) and for any start command,
 * the server's own included, that puts the setting in -Xmx.
 */
function heapFromSetting(template, server = {}) {
  if ((template?.install || []).some((step) => step?.type === 'java')) return true;
  return [server.startCommand, template?.startCommand].some((cmd) => typeof cmd === 'string' && HEAP_FROM_SETTING.test(cmd));
}

/** Memory on top of the heap for a Java server with this setting, in MB. */
function javaHeadroomMb(heapMb) {
  return Math.max(JAVA_HEADROOM_MIN_MB, Math.ceil(Number(heapMb) * JAVA_HEADROOM));
}

/** The container memory limit for this server, in MB. */
function containerMemoryMb(template, server = {}) {
  const setting = Math.max(64, Number(server.memory) || 1024);
  return heapFromSetting(template, server) ? setting + javaHeadroomMb(setting) : setting;
}

module.exports = { heapFromSetting, javaHeadroomMb, containerMemoryMb, JAVA_HEADROOM, JAVA_HEADROOM_MIN_MB };
