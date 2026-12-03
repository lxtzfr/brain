import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/**
 * Commits `paths` (and only them: the owner's staged or unsaved work stays out) in the brain's repository.
 * Returns the short commit id, or null when the brain has no git repository or nothing changed.
 */
export function commitPaths(home, paths, message) {
  if (!existsSync(join(home, '.git')) || paths.length === 0) return null
  git(home, 'add', '-A', '--', ...paths)
  try {
    git(home, 'diff', '--cached', '--quiet', '--', ...paths)
    return null // exit 0: nothing staged on these paths
  } catch {}
  git(home, 'commit', '-q', '-m', message, '--', ...paths)
  return git(home, 'rev-parse', '--short', 'HEAD')
}

/** The clone's commit when the CLI runs from one, to say in the brain's history what it was synced from. */
export function sourceCommit(root) {
  try {
    return git(root, 'rev-parse', '--short', 'HEAD')
  } catch {
    return null
  }
}

/** The brain's last commits, newest first: [{ id, at (ms), subject, files }]; [] without history. */
export function recentCommits(home, limit = 20) {
  if (!existsSync(join(home, '.git'))) return []
  let out
  try {
    out = git(home, 'log', `-n${limit}`, '--pretty=format:%x1e%h%x09%ct%x09%s', '--name-only')
  } catch {
    return [] // no commit yet
  }
  return out
    .split('\x1e')
    .filter((block) => block.trim())
    .map((block) => {
      const [head, ...files] = block.trim().split('\n')
      const [id, time, subject] = head.split('\t')
      return { id, at: Number(time) * 1000, subject, files: files.filter(Boolean) }
    })
}
