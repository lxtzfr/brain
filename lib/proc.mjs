import * as child from 'node:child_process'

// Every process the CLI starts goes through here. The daemon has no console: on Windows, a console program started
// without windowsHide opens a window of its own, which flashes on screen (git every 15 minutes).
const hidden = (options) => ({ windowsHide: true, ...options })

export const run = (file, args, options = {}) => child.execFileSync(file, args, hidden(options))
export const runShell = (command, options = {}) => child.spawnSync(command, hidden({ shell: true, ...options }))
export const start = (file, args, options = {}) => child.spawn(file, args, hidden(options))
export const shell = (command, options, callback) => child.exec(command, hidden(options), callback)

/** `git <args>` in `cwd`, its trimmed output; throws with `stderr` when git fails. */
export const git = (cwd, args, options = {}) => run('git', args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim()

/**
 * How to start `command` with `args` (with `start`): npm installs CLIs as .cmd on Windows, which only a shell runs:
 * through cmd.exe, each argument quoted. Returns { file, argv, verbatim } (verbatim: `windowsVerbatimArguments`).
 */
export function spawnable(command, args, platform = process.platform) {
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(command)) {
    const line = [command, ...args].map((a) => `"${a}"`).join(' ')
    return { file: process.env.ComSpec ?? 'cmd.exe', argv: ['/d', '/s', '/c', `"${line}"`], verbatim: true }
  }
  return { file: command, argv: args, verbatim: false }
}

/** Stops `child` and what it started: on Windows a kill ends only the process itself, its own children live on. */
export function stopTree(child, platform = process.platform) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return
  if (platform === 'win32') {
    try {
      run('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
      return
    } catch {}
  }
  child.kill('SIGTERM')
}
