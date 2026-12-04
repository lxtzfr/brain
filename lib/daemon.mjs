import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineDaemon } from '../src/my-stack/daemon/daemon.mjs'
import { openUrl } from '../src/my-stack/daemon/proc.mjs'
import { BrainError } from './errors.mjs'
import { cacheDir, findHome, machineConfig } from './home.mjs'
import { PKG_ROOT, pkg } from './package.mjs'
import { createRemoteControl } from './remote.mjs'
import { createScheduler } from './scheduler.mjs'
import { startServer } from './server.mjs'
import { startTray } from './tray.mjs'

// One daemon per machine, for the machine's brain. Its port: $BRAIN_PORT, else `port` in ~/.config/brain/config.json.
// Health, shutdown, detached start, restart when stale and the login item come from the shared daemon module
// (src/my-stack/daemon/, never edited here); what it serves (API, viewer, jobs, Remote Control, tray) is the brain's.
export const DEFAULT_PORT = 3201
export const daemonPort = () => Number(process.env.BRAIN_PORT || machineConfig().port || DEFAULT_PORT)
export const daemonUrl = () => `http://127.0.0.1:${daemonPort()}`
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
    version: pkg.version,
    port: daemonPort,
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

/** The machine's daemon, seen from `home`: the CLI side (health, start, stop...) and the daemon side. */
export const brainDaemon = (home) => defineDaemon(daemonConfig(home))

// The module's errors (a start that failed, the port taken by another daemon) are the user's to act on: one line.
export const asBrainError = (error) => {
  throw error instanceof BrainError ? error : new BrainError(error.message)
}

async function call(path, body) {
  const init = body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  const res = await fetch(`${daemonUrl()}${path}`, { ...init, signal: AbortSignal.timeout(3000) })
  const data = await res.json()
  if (!res.ok) throw new BrainError(data.error ?? `HTTP ${res.status}`)
  return data
}

/** The `/api/health` of the daemon running on this machine (`version`, `home`, `pid`...), or null. */
export const daemonHealth = () => brainDaemon(null).health()
export const daemonJobs = () => call('/api/jobs')
export const daemonRemote = () => call('/api/remote')
/** Makes the running daemon's Remote Control follow the machine config again: its new state. */
export const applyRemote = () => call('/api/remote', {})

/** Starts the daemon for `home`, detached (it outlives the shell), unless one runs. Returns its health and `started`. */
export const startDaemon = (home) => brainDaemon(home).start().catch(asBrainError)

/**
 * Restarts a running daemon that serves another brain, or runs another version or build of the CLI (after `brain
 * update`, an edit in a dev clone): otherwise the old code keeps serving. Returns a line saying what it did, or null.
 */
export const restartIfStale = (home) => brainDaemon(home).restartIfStale().catch(asBrainError)

/**
 * The daemon itself (`brain daemon run`): the viewer and API, the scheduled jobs, Remote Control when it is on, the tray
 * icon; logs on stdout.
 */
export function runDaemon(home) {
  const daemon = brainDaemon(home)
  const { log } = daemon
  let handle = null
  let tray = null
  const scheduler = createScheduler(home, {
    log,
    onChange: (jobs) => {
      handle?.app.broadcast('jobs', jobs)
      tray?.update(jobs)
    },
  })
  const remote = createRemoteControl(home, {
    log,
    onChange: (state) => {
      handle?.app.broadcast('remote', state)
      tray?.remote(state)
    },
  })
  const port = daemonPort()
  handle = startServer(home, { port, scheduler, remote, daemon, log })
  handle.server.on('listening', () => {
    daemon.ready({
      onStop: () => {
        tray?.stop()
        remote.stop()
        scheduler.stop()
        handle.close()
      },
    })
    tray = startTray({
      log,
      onClick: (id) => {
        if (id === 'open') return openUrl(daemon.url())
        if (id === 'stop') return daemon.shutdown()
        const job = id.startsWith('job:') ? id.slice(4) : null
        if (job === null) return log(`tray: unknown item ${id}`)
        if (!scheduler.run(job)) tray?.notify({ title: 'brain', text: `job ${job} is unknown or already running`, level: 'error' })
      },
    })
    tray?.update(scheduler.list())
    remote.apply()
  })
  handle.server.on('error', (error) => {
    log(error.code === 'EADDRINUSE' ? `port ${port} is taken (another daemon? \`brain daemon status\`)` : `server error: ${error.message}`)
    process.exit(1)
  })
}
