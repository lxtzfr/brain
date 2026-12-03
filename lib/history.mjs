import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { git } from './proc.mjs'

const hasGit = (home) => existsSync(join(home, '.git'))

/** When each file last changed in the brain's history: Map rel -> ms. A file never committed is absent. */
export function lastChanges(home) {
  const map = new Map()
  if (!hasGit(home)) return map
  let out
  try {
    out = git(home, ['log', '--format=%x1e%ct', '--name-only', '--no-renames'], { maxBuffer: 64 * 1024 * 1024 })
  } catch {
    return map // no commit yet
  }
  for (const block of out.split('\x1e')) {
    const [time, ...files] = block.trim().split('\n')
    for (const file of files) if (file && !map.has(file)) map.set(file, Number(time) * 1000)
  }
  return map
}

/** The files committed since `since` (a git date), the tidying's own commits left out: they need no review. */
export function changedSince(home, since) {
  if (!hasGit(home)) return []
  try {
    const out = git(home, ['log', `--since=${since}`, '--invert-grep', '--grep=^garden:', '--format=', '--name-only', '--no-renames'])
    return [...new Set(out.split('\n').filter(Boolean))]
  } catch {
    return []
  }
}
