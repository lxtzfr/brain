import { spawn } from 'node:child_process'
import { mkdirSync, openSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BrainError } from './errors.mjs'
import { cacheDir, machineConfig } from './home.mjs'
import { pkg } from './package.mjs'
import { createScheduler } from './scheduler.mjs'
import { startServer } from './server.mjs'

// One daemon per machine, for the machine's brain. Its port: $BRAIN_PORT, else `port` in ~/.config/brain/config.json.
export const DEFAULT_PORT = 3201
export const daemonPort = () => Number(process.env.BRAIN_PORT || machineConfig().port || DEFAULT_PORT)
export const daemonUrl = () => `http://127.0.0.1:${daemonPort()}`
export const daemonLog = () => join(cacheDir(), 'daemon.log')
const CLI = fileURLToPath(new URL('../bin/brain.mjs', import.meta.url))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function call(path, body) {
  const init = body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  const res = await fetch(`${daemonUrl()}${path}`, { ...init, signal: AbortSignal.timeout(3000) })
  const data = await res.json()
  if (!res.ok) throw new BrainError(data.error ?? `HTTP ${res.status}`)
  return data
}

/** { version, home, pid } of the daemon running on this machine, or null. */
export async function daemonHealth() {
  try {
    return await call('/api/health')
  } catch {
    return null
  }
}

export const daemonJobs = () => call('/api/jobs')

/** Starts the daemon for `home`, detached (it outlives the shell), unless one runs. Returns its health and `started`. */
export async function startDaemon(home) {
  const running = await daemonHealth()
  if (running) return { ...running, started: false }
  mkdirSync(cacheDir(), { recursive: true })
  const out = openSync(daemonLog(), 'a')
  spawn(process.execPath, [CLI, 'daemon', 'run'], { cwd: home, detached: true, stdio: ['ignore', out, out], windowsHide: true }).unref()
  for (let i = 0; i < 50; i++) {
    await sleep(100)
    const health = await daemonHealth()
    if (health) return { ...health, started: true }
  }
  throw new BrainError(`the daemon did not start: see ${daemonLog()}`)
}

/** Stops the running daemon and waits until it is gone; returns its PID, or null when none ran. */
export async function stopDaemon() {
  const running = await daemonHealth()
  if (!running) return null
  await call('/api/shutdown', {}).catch(() => {})
  for (let i = 0; i < 50; i++) {
    await sleep(100)
    if (!(await daemonHealth())) return running.pid
  }
  throw new BrainError(`the daemon (PID ${running.pid}) did not stop: see ${daemonLog()}`)
}

/**
 * Restarts a running daemon that serves another brain or runs another version of the CLI (after `brain update`):
 * otherwise the old code keeps serving. Returns a line saying what it did, or null.
 */
export async function restartIfStale(home) {
  const running = await daemonHealth()
  if (!running || (running.version === pkg.version && running.home === home)) return null
  await stopDaemon()
  const started = await startDaemon(home)
  return `daemon restarted (${running.version} -> ${started.version}, PID ${started.pid})`
}

/** The daemon itself (`brain daemon run`): the viewer and API, the scheduled jobs; logs on stdout. */
export function runDaemon(home) {
  const log = (message) => console.log(`${new Date().toISOString()} [brain daemon] ${message}`)
  let handle = null
  const shutdown = () => {
    log('stopping')
    scheduler.stop()
    handle?.close()
    process.exit(0)
  }
  const scheduler = createScheduler(home, { log, onChange: (jobs) => handle?.app.broadcast('jobs', jobs) })
  const port = daemonPort()
  handle = startServer(home, { port, scheduler, onShutdown: shutdown, log })
  handle.server.on('listening', () => log(`${pkg.version} serving ${home} on http://127.0.0.1:${port} (PID ${process.pid})`))
  handle.server.on('error', (error) => {
    log(error.code === 'EADDRINUSE' ? `port ${port} is taken (another daemon? \`brain daemon status\`)` : `server error: ${error.message}`)
    process.exit(1)
  })
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  process.on('uncaughtException', (error) => log(`uncaught: ${error.stack ?? error.message}`))
  process.on('unhandledRejection', (error) => log(`unhandled rejection: ${error?.stack ?? error}`))
}
