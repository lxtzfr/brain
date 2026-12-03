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
