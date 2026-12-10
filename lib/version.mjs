import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { cacheDir } from './cache.mjs'
import { pkg } from './package.mjs'

const DAY = 24 * 60 * 60 * 1000

/** -1, 0 or 1, comparing `x.y.z` versions (a missing version is the oldest). */
export function compareVersions(a, b) {
  const parts = (v) => String(v ?? '0').split('.').map((n) => Number.parseInt(n, 10) || 0)
  const [pa, pb] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1
  return 0
}

/** `owner/repo` from package.json's `github:owner/repo`, else null. */
export function githubRepo(repository) {
  const match = String(repository).match(/^github:([^/#]+)\/([^/#]+)$/)
  return match ? `${match[1]}/${match[2]}` : null
}

/**
 * What `npm install -g` installs: the packed CLI attached to the repository's latest release (CI builds the viewer
 * into it, the repository does not hold it), else the repository itself.
 */
export function installSource(repository) {
  const repo = githubRepo(repository)
  return repo ? `https://github.com/${repo}/releases/latest/download/brain.tgz` : String(repository)
}

// Per machine, never in the brain: the CLI installed differs from one machine to the next.
const cacheFile = () => join(cacheDir(), 'update-check.json')

/**
 * { current, latest, available } against the repository's latest release, asked at most once a day (`fresh` forces it).
 * `latest` is null when the check failed (offline, rate limit): never an error, the next check retries.
 */
export async function checkForUpdate({ fresh = false, timeout = 1500, now = Date.now() } = {}) {
  const file = cacheFile()
  let cached = null
  try {
    cached = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null
  } catch {}
  let latest = cached?.latest ?? null
  if (fresh || !cached || now - cached.checkedAt > DAY) {
    latest = await fetchLatest(timeout)
    if (latest) {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, `${JSON.stringify({ checkedAt: now, latest })}\n`, 'utf-8')
    }
  }
  return { current: pkg.version, latest, available: Boolean(latest) && compareVersions(pkg.version, latest) < 0 }
}

async function fetchLatest(timeout) {
  const repo = githubRepo(pkg.repository)
  if (!repo) return null
  try {
    // Unauthenticated: 60 requests an hour per address, and this asks once a day.
    const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'brain-cli' },
      signal: AbortSignal.timeout(timeout),
    })
    return response.ok ? String((await response.json()).tag_name ?? '').replace(/^v/, '') || null : null
  } catch {
    return null
  }
}
