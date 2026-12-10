import * as child from 'node:child_process'

// Every process the CLI starts goes through here. The daemon has no console: on Windows, a console program started
// without windowsHide opens a window of its own, which flashes on screen (git every 15 minutes).
const hidden = (options) => ({ windowsHide: true, ...options })

export const run = (file, args, options = {}) => child.execFileSync(file, args, hidden(options))
export const runShell = (command, options = {}) => child.spawnSync(command, hidden({ shell: true, ...options }))
export const start = (file, args, options = {}) => child.spawn(file, args, hidden(options))
export const shell = (command, options, callback) => child.exec(command, hidden(options), callback)

// What `git rev-parse --local-env-vars` lists: a git hook runs with them set (GIT_DIR, GIT_INDEX_FILE), and they would
// point every git call at the repository that ran the hook instead of `cwd` (a sync committing into a clone's branch).
const REPO_ENV = ['GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT', 'GIT_OBJECT_DIRECTORY',
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_IMPLICIT_WORK_TREE', 'GIT_GRAFT_FILE', 'GIT_INDEX_FILE', 'GIT_NO_REPLACE_OBJECTS',
  'GIT_REPLACE_REF_BASE', 'GIT_PREFIX', 'GIT_SHALLOW_FILE', 'GIT_COMMON_DIR']

/** `env` without the variables that tie git to another repository than the one in its working directory. */
export function gitEnv(env = process.env) {
  const clean = { ...env }
  for (const key of Object.keys(clean)) if (REPO_ENV.includes(key.toUpperCase()) || /^GIT_CONFIG_(KEY|VALUE)_\d+$/i.test(key)) delete clean[key]
  return clean
}

/** `git <args>` in `cwd` (always its repository, whatever git environment the CLI inherited), its trimmed output; throws with `stderr` when git fails. */
export const git = (cwd, args, options = {}) =>
  run('git', args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'], ...options, env: gitEnv(options.env) }).trim()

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

/**
 * Runs `command` (a .cmd too) to its end, `input` on its stdin: { code (-1 when it could not start), stdout, output
 * (stdout and stderr as they came) }, each kept to its last `max` characters. `onData(text)`: every chunk as it comes.
 */
export function runToEnd(command, args, { input = '', cwd, env, onData = () => {}, max = 200_000 } = {}) {
  return new Promise((resolve) => {
    const { file, argv, verbatim } = spawnable(command, args)
    const child = start(file, argv, { cwd, env, windowsVerbatimArguments: verbatim })
    let output = ''
    let stdout = ''
    const take = (isOut) => (chunk) => {
      const text = chunk.toString()
      onData(text)
      output = (output + text).slice(-max)
      if (isOut) stdout = (stdout + text).slice(-max)
    }
    child.stdout.on('data', take(true))
    child.stderr.on('data', take(false))
    child.on('error', (error) => {
      onData(`${error.message}\n`)
      resolve({ code: -1, output: error.message, stdout: '' })
    })
    child.on('close', (code) => resolve({ code, output, stdout }))
    child.stdin.end(input)
  })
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
