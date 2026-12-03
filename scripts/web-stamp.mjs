// This hash of what the viewer is built from, stored next to its build by `pnpm web:build`, tells a dev clone's git
// hooks whether web/build is stale: `node scripts/web-stamp.mjs --stale` exits 0 when it must be rebuilt.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WEB = join(ROOT, 'web')
const SKIP = new Set(['build', 'dist', 'node_modules', '.tanstack'])
export const STAMP = join(WEB, 'build', 'stamp.json')

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return []
    const path = join(dir, entry.name)
    return entry.isDirectory() ? files(path) : [path]
  })
}

/** sha256 of the viewer's sources (LF line endings, sorted paths) and of the dependency versions they build with. */
export function webSourceHash() {
  const hash = createHash('sha256')
  const paths = [...files(WEB), join(ROOT, 'pnpm-lock.yaml')].map((p) => relative(ROOT, p).replaceAll('\\', '/')).sort()
  for (const rel of paths) hash.update(`${rel}\n`).update(readFileSync(join(ROOT, rel), 'utf-8').replaceAll('\r\n', '\n'))
  return hash.digest('hex')
}

/** True when web/build is missing or was built from other sources. */
export function isStale() {
  if (!existsSync(STAMP)) return true
  try {
    return JSON.parse(readFileSync(STAMP, 'utf-8')).sources !== webSourceHash()
  } catch {
    return true
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv[2] === '--stale') process.exit(isStale() ? 0 : 1)
  writeFileSync(STAMP, `${JSON.stringify({ sources: webSourceHash() }, null, 2)}\n`, 'utf-8')
  console.log(`[web] stamp written: ${relative(ROOT, STAMP)}`)
}
