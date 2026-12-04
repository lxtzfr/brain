import { appendFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { commandPath } from './agents.mjs'
import { cacheDir, machineConfig, setMachineConfig } from './home.mjs'
import { spawnable, start, stopTree } from './proc.mjs'

// Claude Code's Remote Control, kept running by the daemon: the brain is reachable from claude.ai/code and the Claude
// app (the phone) on the owner's subscription, no API key. Per machine, off by default (`remoteControl` in
// ~/.config/brain/config.json): `brain daemon remote on|off`.
export const REMOTE_DEFAULTS = { enabled: false, name: 'brain', spawn: 'worktree' }
export const remoteConfig = (config = machineConfig()) => ({ ...REMOTE_DEFAULTS, ...(config.remoteControl ?? {}) })
/** Turns it on or off in ~/.config/brain/config.json (the CLI, the viewer); returns the file's path. */
export const setRemoteEnabled = (enabled) => setMachineConfig('remoteControl', { ...remoteConfig(), enabled })
export const remoteLog = () => join(cacheDir(), 'logs', 'remote-control.log')
export const remoteArgs = ({ name, spawn }) => ['remote-control', '--name', String(name), '--spawn', String(spawn)]

// After an exit: 5 s, doubling up to 10 min, so a permanent failure does not loop hot; back to 5 s once it stayed up 10 min.
export const BACKOFF = { first: 5_000, max: 10 * 60_000, stable: 10 * 60_000 }
const MAX_LOG = 1_000_000
const MAX_OUTPUT = 20_000

/** The wait before the next start, after a run that lasted `upFor` ms and the previous wait (0: none yet). */
export function nextDelay(previous, upFor) {
  if (!previous || upFor >= BACKOFF.stable) return BACKOFF.first
  return Math.min(previous * 2, BACKOFF.max)
}

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g

/** The claude.ai/code address Remote Control printed last (the environment or session to open), or null. */
export function remoteUrl(output) {
  const found = output.replace(ANSI, '').match(/https:\/\/claude\.ai\/code[^\s"'<>()[\]\x00-\x1f]*/g)
  return found?.at(-1) ?? null
}

/**
 * The key Remote Control looks the folder up with in ~/.claude.json `projects`: forward slashes, and on Windows an
 * upper-case drive letter (VS Code writes `c:/...`, which does not count).
 */
export function trustKey(home, platform = process.platform) {
  if (platform !== 'win32') return home
  return home.replaceAll('\\', '/').replace(/^([a-z]):/, (_, drive) => `${drive.toUpperCase()}:`)
}

/**
 * A failure retrying cannot fix, read from Remote Control's output: { error, fix }, or null. The daemon stops retrying
 * until the owner fixes it and runs `brain daemon remote on` again (or restarts the daemon). It never edits
 * ~/.claude.json itself: trusting a folder is the owner's call.
 */
export function fatalFailure(output, home, platform = process.platform) {
  const text = output.replace(ANSI, '')
  if (/workspace (is )?not trusted/i.test(text)) {
    return {
      error: 'workspace not trusted',
      fix: `run \`claude\` once in ${home} and accept the trust dialog, then \`brain daemon remote on\` (Remote Control reads projects["${trustKey(home, platform)}"].hasTrustDialogAccepted in ~/.claude.json, drive letter case included)`,
    }
  }
  if (/disabled by (your |the )?(organi[sz]ation|admin)|not (enabled|available) for your (organi[sz]ation|account|plan)/i.test(text)) {
    return {
      error: 'Remote Control is disabled for this account',
      fix: 'an admin of your organization can enable it; otherwise `brain daemon remote off`',
    }
  }
  if (/not logged in|please (run )?\/login|run `?claude auth login/i.test(text)) {
    return { error: 'claude is not logged in', fix: 'run `claude` and /login, then `brain daemon remote on`' }
  }
  return null
}

/** `brain daemon status`'s lines for Remote Control's state (null: the daemon is not running), with the log's path. */
export function describeRemote(state, { config = remoteConfig(), now = Date.now() } = {}) {
  if (!state) return [`remote control: ${config.enabled ? 'on, starts with the daemon' : 'off (`brain daemon remote on`)'}`]
  const lines = []
  if (state.status === 'off') lines.push('remote control: off (`brain daemon remote on`)')
  else if (state.status === 'running') lines.push(`remote control: running (PID ${state.pid}, "${config.name}")${state.url ? ` ${state.url}` : ''}`)
  else if (state.status === 'restarting') {
    const wait = Math.max(0, Math.round((state.retryAt - now) / 1000))
    lines.push(`remote control: restarting in ${wait} s (restart ${state.restarts}; last: ${state.lastError})`)
  } else if (state.status === 'failed') lines.push(`remote control: STOPPED: ${state.lastError}`, `  fix: ${state.fix}`)
  if (state.status !== 'off') lines.push(`  log: ${state.log}`)
  return lines
}

const lastLine = (text) =>
  text
    .replace(ANSI, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .at(-1) ?? ''

/**
 * Supervises `claude remote-control` in the brain: started when enabled, restarted with a backoff when it exits,
 * stopped for good on a failure retrying cannot fix. Its output goes to `remoteLog()`. `onChange(state)` after every
 * change. `find`, `launch`, `config`, `now`, `platform` are seams for tests.
 */
export function createRemoteControl(
  home,
  {
    onChange = () => {},
    log = () => {},
    find = commandPath,
    launch = start,
    config = remoteConfig,
    now = Date.now,
    platform = process.platform,
  } = {},
) {
  let child = null
  let timer = null
  let delay = 0
  let startedAt = null
  let output = ''
  let fatal = null
  let current = {
    enabled: false,
    status: 'off',
    pid: null,
    url: null,
    since: null,
    lastError: null,
    fix: null,
    restarts: 0,
    retryAt: null,
    log: remoteLog(),
  }

  const set = (patch) => {
    current = { ...current, ...patch }
    onChange(current)
  }
  const write = (text) => {
    try {
      appendFileSync(remoteLog(), text)
    } catch {}
  }

  function fail(failure) {
    fatal = failure
    log(`remote control stopped: ${failure.error} (fix: ${failure.fix})`)
    set({ status: 'failed', pid: null, lastError: failure.error, fix: failure.fix, retryAt: null })
  }

  function launchNow() {
    timer = null
    const settings = config()
    if (!settings.enabled) return
    const path = find('claude')
    if (!path) return fail({ error: 'claude is not on the PATH', fix: 'install Claude Code, then `brain daemon remote on`' })
    const args = remoteArgs(settings)
    mkdirSync(join(cacheDir(), 'logs'), { recursive: true })
    try {
      if (statSync(remoteLog()).size > MAX_LOG) writeFileSync(remoteLog(), '')
    } catch {}
    write(`\n[brain] ${new Date(now()).toISOString()} claude ${args.join(' ')} (in ${home})\n`)
    const { file, argv, verbatim } = spawnable(path, args, platform)
    // A daemon started from a Claude Code session inherits its marker, and claude refuses to start inside a session.
    const { CLAUDECODE, ...env } = process.env
    output = ''
    startedAt = now()
    const proc = launch(file, argv, { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'], windowsVerbatimArguments: verbatim })
    child = proc
    const take = (chunk) => {
      const text = chunk.toString()
      write(text)
      output = (output + text).slice(-MAX_OUTPUT)
      const url = remoteUrl(output)
      if (url && url !== current.url) set({ url })
      const failure = !fatal && fatalFailure(output, home, platform)
      if (failure) {
        fatal = failure
        stopTree(proc, platform)
      }
    }
    proc.stdout?.on('data', take)
    proc.stderr?.on('data', take)
    proc.on('error', (error) => {
      write(`[brain] ${error.message}\n`)
      output += `\n${error.message}`
      // Not started at all (no 'exit' then): handled as an exit, retried with the backoff.
      if (proc.pid === undefined) exited(proc, -1, null)
    })
    proc.on('exit', (code, signal) => exited(proc, code, signal))
    log(`remote control started (PID ${proc.pid})`)
    set({ enabled: true, status: 'running', pid: proc.pid ?? null, url: null, since: startedAt, retryAt: null })
  }

  function exited(proc, code, signal) {
    if (child !== proc) return
    child = null
    write(`[brain] exited (${signal ?? `code ${code}`})\n`)
    if (fatal) return fail(fatal)
    if (!config().enabled) return set({ status: 'off', pid: null, url: null })
    delay = nextDelay(delay, now() - startedAt)
    const why = `exited with ${signal ?? code}${lastLine(output) ? `: ${lastLine(output)}` : ''}`
    log(`remote control ${why}; restarting in ${Math.round(delay / 1000)} s`)
    set({ status: 'restarting', pid: null, url: null, lastError: why.slice(0, 300), fix: null, restarts: current.restarts + 1, retryAt: now() + delay })
    timer = setTimeout(launchNow, delay)
    timer.unref?.()
  }

  function halt() {
    clearTimeout(timer)
    timer = null
    const proc = child
    child = null
    if (proc) {
      stopTree(proc, platform)
      log('remote control stopped')
    }
  }

  return {
    state: () => current,
    /**
     * Follows the config: starts Remote Control when it is on and not running, stops it when it is off. A failure
     * retrying cannot fix is forgotten: the owner says it is fixed by turning it on again.
     */
    apply() {
      const { enabled } = config()
      if (!enabled) {
        halt()
        fatal = null
        delay = 0
        set({ enabled: false, status: 'off', pid: null, url: null, lastError: null, fix: null, retryAt: null })
      } else if (!child) {
        clearTimeout(timer)
        fatal = null
        delay = 0
        set({ enabled: true, lastError: null, fix: null })
        launchNow()
      }
      return current
    },
    /** Stops it and starts it again at once when it is on (the viewer's Restart): no backoff, a stop for good forgotten. */
    restart() {
      halt()
      fatal = null
      delay = 0
      if (config().enabled) {
        set({ lastError: null, fix: null })
        launchNow()
      } else set({ enabled: false, status: 'off', pid: null, url: null, retryAt: null })
      return current
    },
    /** Stops it for the daemon's shutdown. */
    stop: halt,
  }
}
