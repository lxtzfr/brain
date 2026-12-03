// The viewer's build is committed (web/build): this hash of what it is built from, stored next to it by `pnpm web:build`,
// lets a test catch a source change committed without its rebuild.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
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

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(STAMP, `${JSON.stringify({ sources: webSourceHash() }, null, 2)}\n`, 'utf-8')
  console.log(`[web] stamp written: ${relative(ROOT, STAMP)}`)
}
