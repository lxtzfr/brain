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
