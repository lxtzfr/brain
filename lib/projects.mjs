import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'

// Per machine (clones live in different places on each): `codeRoots` in ~/.config/brain/config.json.
const machineConfigFile = () => join(process.env.BRAIN_CONFIG_DIR ?? join(homedir(), '.config', 'brain'), 'config.json')

function machineConfig() {
  try {
    return JSON.parse(readFileSync(machineConfigFile(), 'utf-8'))
  } catch {
    return {}
  }
}

const COMMON_ROOTS = ['Git', 'git', 'code', 'src', 'projects', 'dev', 'repos', 'Documents/GitHub']

/** The folders holding this machine's clones: the configured ones, else the usual ones that exist. */
export function codeRoots() {
  const configured = machineConfig().codeRoots
  const candidates = configured ?? [
    ...COMMON_ROOTS.map((dir) => join(homedir(), dir)),
    ...(process.platform === 'win32' ? ['C:/Git', 'D:/Git'] : []),
  ]
  return [...new Set(candidates.map((dir) => resolve(dir)))].filter((dir) => existsSync(dir))
}

/** `host/owner/name`, lowercase, whatever the URL's form (ssh, https, scp-like, with or without .git). */
export function repoKey(url) {
  if (!url) return null
  const text = String(url).trim()
  let host
  let path
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    try {
      const parsed = new URL(text)
      ;[host, path] = [parsed.hostname, parsed.pathname]
    } catch {
      return null
    }
  } else {
    const scp = text.match(/^(?:[^@/]+@)?([^/:]+):(.+)$/) // git@host:owner/name
    if (!scp || scp[1].length === 1) return null // `C:/...` is a Windows path, not a host
    ;[host, path] = [scp[1], scp[2]]
  }
  const clean = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '')
  return clean.includes('/') ? `${host}/${clean}`.toLowerCase() : null
}

function originOf(repoDir) {
  try {
    const config = readFileSync(join(repoDir, '.git', 'config'), 'utf-8')
    return config.match(/\[remote "origin"\][^[]*?\burl\s*=\s*(\S+)/)?.[1] ?? null
  } catch {
    return null // a worktree (.git is a file) or no config: its main clone is found instead
  }
}

/** The git clones under the code roots (not inside other clones): [{ path, origin, key }]. */
export function localRepos(roots = codeRoots(), depth = 3) {
  const repos = []
  const walk = (dir, level) => {
    if (existsSync(join(dir, '.git'))) {
      if (statSync(join(dir, '.git')).isDirectory()) {
        const origin = originOf(dir)
        repos.push({ path: dir, origin, key: repoKey(origin) })
      }
      return
    }
    if (level >= depth) return
    let entries = []
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') walk(join(dir, entry.name), level + 1)
    }
  }
  for (const root of roots) walk(root, 0)
  return repos
}

const isProjectNote = (note) => /^projects\/[^/]+\/README\.md$/.test(note.rel) || note.data?.type === 'project'
const looksLikeRepo = (value) => typeof value === 'string' && /[:/].+\/.+/.test(value) && !/\s/.test(value)

/**
 * The project notes, each with where its code is on this machine: `path` from the note when it exists here, else the
 * clone whose origin matches the note's `repo` (or `source`), else a clone named like the project.
 */
export function projects(notes, repos = localRepos()) {
  const byKey = new Map(repos.filter((r) => r.key).map((r) => [r.key, r]))
  return notes.filter(isProjectNote).map((note) => {
    const data = note.data ?? {}
    const slug = note.rel.startsWith('projects/') ? note.rel.split('/')[1] : basename(note.rel, '.md')
    const repo = [data.repo, data.source].find(looksLikeRepo) ?? null
    const stated = typeof data.path === 'string' && existsSync(data.path) ? resolve(data.path) : null
    const clone = stated ? null : byKey.get(repoKey(repo)) ?? repos.find((r) => basename(r.path).toLowerCase() === slug.toLowerCase())
    return {
      slug,
      note: note.rel,
      title: note.title,
      status: typeof data.status === 'string' ? data.status : null,
      summary: note.summary,
      repo,
      path: stated ?? clone?.path ?? null,
    }
  })
}
