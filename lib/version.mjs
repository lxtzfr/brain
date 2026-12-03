import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pkg } from './package.mjs'

const DAY = 24 * 60 * 60 * 1000

/** -1, 0 or 1, comparing `x.y.z` versions (a missing version is the oldest). */
export function compareVersions(a, b) {
  const parts = (v) => String(v ?? '0').split('.').map((n) => Number.parseInt(n, 10) || 0)
  const [pa, pb] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1
  return 0
}

/** The URL of a file on the repository's default branch, from package.json's `github:owner/repo[#ref]`. */
export function rawUrl(repository, file) {
  const match = String(repository).match(/^github:([^/#]+)\/([^#]+)(?:#(.+))?$/)
  return match ? `https://raw.githubusercontent.com/${match[1]}/${match[2]}/${match[3] ?? 'main'}/${file}` : null
}

// Per machine, never in the brain: the CLI installed differs from one machine to the next.
const cacheFile = () => join(process.env.BRAIN_CACHE_DIR ?? join(homedir(), '.cache', 'brain'), 'update-check.json')

/**
 * { current, latest, available } against the repository's package.json, asked at most once a day (`fresh` forces it).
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
  const url = rawUrl(pkg.repository, 'package.json')
  if (!url) return null
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeout) })
    return response.ok ? (await response.json()).version ?? null : null
  } catch {
    return null
  }
}
