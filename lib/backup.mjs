import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULTS = { autoSave: true, autoPush: true }

/** `.brain/config.json` over the defaults: the brain saves and pushes itself unless the owner turns it off. */
export function readConfig(home) {
  const file = join(home, '.brain', 'config.json')
  return { ...DEFAULTS, ...(existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {}) }
}

function git(home, args, { timeout = 30_000 } = {}) {
  return execFileSync('git', args, { cwd: home, encoding: 'utf-8', timeout, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

const tryGit = (home, args, options) => {
  try {
    return { ok: true, out: git(home, args, options) }
  } catch (error) {
    return { ok: false, out: `${error.stderr ?? ''}${error.stdout ?? ''}`.trim() || error.message }
  }
}

const isRepo = (home) => existsSync(join(home, '.git'))
const hasRemote = (home) => tryGit(home, ['remote']).out !== ''

/** { dirty, ahead, behind, remote }: uncommitted files and commits not yet pushed (as of the last fetch). */
export function gitState(home) {
  if (!isRepo(home)) return null
  const dirty = tryGit(home, ['status', '--porcelain']).out.split('\n').filter(Boolean).length
  const remote = hasRemote(home)
  const counts = tryGit(home, ['rev-list', '--left-right', '--count', '@{upstream}...HEAD'])
  const [behind, ahead] = counts.ok ? counts.out.split(/\s+/).map(Number) : [0, remote ? Number(tryGit(home, ['rev-list', '--count', 'HEAD']).out) || 0 : 0]
  return { dirty, ahead, behind, remote }
}

function saveMessage(files) {
  const shown = files.slice(0, 3).join(', ')
  return `brain: save ${shown}${files.length > 3 ? ` (+${files.length - 3})` : ''}`
}

/**
 * Commits every change in the brain (the pre-commit guard refuses secrets), then pushes when it has a remote.
 * `push`: 'sync' waits, 'detach' leaves a background process (a hook must not slow the session), 'none'.
 * Returns { committed, pushed, refused } where refused is git's message when the commit was refused.
 */
export function backup(home, { push = 'sync' } = {}) {
  const result = { committed: null, pushed: false, refused: null }
  if (!isRepo(home)) return result
  const config = readConfig(home)
  if (config.autoSave) {
    git(home, ['add', '-A'])
    const files = tryGit(home, ['diff', '--cached', '--name-only']).out.split('\n').filter(Boolean)
    if (files.length) {
      const commit = tryGit(home, ['commit', '-q', '-m', saveMessage(files)])
      if (!commit.ok) {
        git(home, ['reset', '-q']) // leave the owner's tree as it was, nothing half-staged
        result.refused = commit.out
        return result
      }
      result.committed = git(home, ['rev-parse', '--short', 'HEAD'])
    }
  }
  if (!config.autoPush || push === 'none' || !hasRemote(home)) return result
  if (push === 'detach') {
    pushInBackground(home)
    return result
  }
  result.pushed = pushNow(home)
  return result
}

/** Pushes from a detached process when the brain pushes and has a remote: the caller does not wait for the network. */
export function pushInBackground(home) {
  if (!readConfig(home).autoPush || !hasRemote(home)) return
  const cli = fileURLToPath(new URL('../bin/brain.mjs', import.meta.url))
  spawn(process.execPath, [cli, 'backup', '--push-only'], { cwd: home, detached: true, stdio: 'ignore', windowsHide: true }).unref()
}

/** Pushes, rebasing on the remote first when it moved (another machine); false when offline or in conflict. */
export function pushNow(home) {
  const upstream = tryGit(home, ['rev-parse', '--abbrev-ref', '@{upstream}']).ok
  const pushArgs = upstream ? ['push', '-q'] : ['push', '-q', '-u', 'origin', 'HEAD']
  if (tryGit(home, pushArgs).ok) return true
  if (!upstream || !pull(home).ok) return false
  return tryGit(home, pushArgs).ok
}

/** `git pull --rebase` (local changes kept aside meanwhile); a conflict is rolled back, never left half-done. */
export function pull(home) {
  if (!isRepo(home) || !hasRemote(home)) return { ok: true, changed: false }
  if (!tryGit(home, ['rev-parse', '--abbrev-ref', '@{upstream}']).ok) return { ok: true, changed: false }
  const before = tryGit(home, ['rev-parse', 'HEAD']).out
  const result = tryGit(home, ['pull', '-q', '--rebase', '--autostash'], { timeout: 20_000 })
  if (!result.ok) {
    // Offline is not worth a word; a conflict is (the same note changed on two machines).
    const conflict = ['rebase-merge', 'rebase-apply'].some((dir) => existsSync(join(home, '.git', dir)))
    if (conflict) tryGit(home, ['rebase', '--abort'])
    return { ok: false, changed: false, conflict, message: result.out }
  }
  return { ok: true, changed: tryGit(home, ['rev-parse', 'HEAD']).out !== before }
}
