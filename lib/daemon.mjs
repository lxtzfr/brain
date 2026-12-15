import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineDaemon } from '../src/my-stack/daemon/daemon.mjs'
import { cacheDir } from './cache.mjs'
import { findHome, machineConfig } from './home.mjs'
import { PKG_ROOT, pkg } from './package.mjs'
import { createRemoteControl } from './remote.mjs'
import { createScheduler } from './scheduler.mjs'
import { startServer } from './server.mjs'
import { brainTray } from './tray.mjs'

// One daemon per machine, for the machine's brain. Its port: $BRAIN_PORT, else `port` in ~/.config/brain/config.json.
// The shared daemon module (src/my-stack/daemon/, never edited here) runs it as every other local daemon: CLI verbs,
// health and shutdown, Host and JSON checks, detached start, restart when stale, log, login item, tray and its base
// menu. What it serves (API, viewer, jobs, Remote Control, its tray state and items) is the brain's.
export const DEFAULT_PORT = 3201
const daemonPort = () => Number(process.env.BRAIN_PORT || machineConfig().port || DEFAULT_PORT)
const CLI = fileURLToPath(new URL('../bin/brain.mjs', import.meta.url))
// The code the daemon runs and serves: a change there (an edit in a dev clone, a rebuilt viewer) makes it stale.
export const BUILD_FILES = ['bin', 'lib', 'src', join('web', 'build')].map((p) => join(PKG_ROOT, p))

/**
 * The daemon's config for `home` (default: the brain found from here; null where there is none, as in CI, where only
 * `restart-if-stale` runs). The daemon runs in `home`: it finds its brain from there and keeps no other folder busy.
 */
export function daemonConfig(home = findHome()) {
  return {
    name: 'brain',
    title: 'Brain',
    version: pkg.version,
    port: daemonPort,
    // The module's own folder for every daemon's log, unless $BRAIN_CACHE_DIR moves brain's caches.
    logDir: cacheDir(),
    run: { args: [CLI, 'daemon', 'run'], cwd: home ?? undefined },
    // What Windows runs at login: returns once the detached daemon answers.
    start: { args: [CLI, 'daemon', 'start'] },
    home: home ?? undefined,
    buildFiles: BUILD_FILES,
    // The macOS LaunchAgent label brain always used: an enabled login item keeps its file.
    autostartLabel: 'com.github.lxtzfr.brain',
  }
}

/** The machine's daemon, seen from `home`: the CLI side (health, start, stop, request...) and the daemon side. */
export const brainDaemon = (home) => defineDaemon(daemonConfig(home))

/**
 * The daemon itself (`brain daemon run`): the viewer and API, the scheduled jobs, Remote Control when it is on, its
 * tray state; logs on stdout.
 */
export function runDaemon(home) {
  const daemon = brainDaemon(home)
  const { log, dev } = daemon
  // A dev instance (another checkout, BRAIN_DEV=1) serves the same brain beside the machine's daemon: its own caches
  // (jobs, logs), and nothing that pushes the brain or runs for it unless asked.
  if (dev) {
    process.env.BRAIN_CACHE_DIR = dev.dir(cacheDir())
    log(`dev: caches in ${cacheDir()}; scheduled jobs and Remote Control off (run a job from the viewer or the tray, \`brain daemon remote on\`)`)
  }
  let handle = null
  const tray = brainTray(daemon, { runJob: (id) => scheduler.run(id) })
  const scheduler = createScheduler(home, {
    log,
    auto: !dev,
    onChange: (jobs) => {
      handle?.app.broadcast('jobs', jobs)
      tray.update(jobs)
    },
  })
  const remote = createRemoteControl(home, {
    log,
    onChange: (state) => {
      handle?.app.broadcast('remote', state)
      tray.remote(state)
    },
  })
  handle = startServer(home, { port: daemon.port(), scheduler, remote, daemon, log })
  daemon.exitOnServerError(handle.server)
  handle.server.on('listening', () => {
    daemon.ready({
      onStop: () => {
        tray.stop()
        remote.stop()
        scheduler.stop()
        handle.close()
      },
      tray: tray.options,
    })
    tray.update(scheduler.list())
    if (!dev) remote.apply()
  })
}
