import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { machineConfig } from './home.mjs'

const COMMON_ROOTS = ['Git', 'git', 'code', 'src', 'projects', 'dev', 'repos', 'Documents/GitHub']

// Per machine (clones live in different places on each): `codeRoots` in ~/.config/brain/config.json.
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

/** `https://host/owner/name` for a remote, whatever its form; null when it is no remote. */
export function webUrl(url) {
  const key = repoKey(url)
  return key ? `https://${key}` : null
}

function originOf(gitDir) {
  try {
    const config = readFileSync(join(gitDir, 'config'), 'utf-8')
    return config.match(/\[remote "origin"\][^[]*?\burl\s*=\s*(\S+)/)?.[1] ?? null
  } catch {
    return null
  }
}

// Read from .git's files, not `git`: a process per clone would make the page slow with dozens of clones.
function headOf(gitDir) {
  try {
    const head = readFileSync(join(gitDir, 'HEAD'), 'utf-8').trim()
    return head.match(/^ref: refs\/heads\/(.+)$/)?.[1] ?? head.slice(0, 7)
  } catch {
    return null
  }
}

/** When HEAD last moved (a commit, a checkout, a pull): the clone's last activity. */
function activeAt(gitDir) {
  for (const file of [join(gitDir, 'logs', 'HEAD'), join(gitDir, 'HEAD')]) {
    try {
      return statSync(file).mtime.toISOString()
    } catch {}
  }
  return null
}

/** The git clones under the code roots (not inside other clones, nor worktrees): [{ path, origin, key, web, branch, active }]. */
export function localRepos(roots = codeRoots(), depth = 3) {
  const repos = []
  const walk = (dir, level) => {
    const gitDir = join(dir, '.git')
    if (existsSync(gitDir)) {
      // A worktree (.git is a file) is not listed: its main clone is.
      if (statSync(gitDir).isDirectory()) {
        const origin = originOf(gitDir)
        repos.push({ path: dir, origin, key: repoKey(origin), web: webUrl(origin), branch: headOf(gitDir), active: activeAt(gitDir) })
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

// A project is its folder's README; the subject notes beside it (even typed `project`) are not projects of their own.
const isProjectNote = (note) => /^projects\/[^/]+\/README\.md$/.test(note.rel) || (note.data?.type === 'project' && !/^projects\/[^/]+\//.test(note.rel))
/** A git remote (`git@host:owner/name.git`, `https://host/owner/name`), not a local path nor prose. */
export const isRemote = (value) => typeof value === 'string' && !/\s/.test(value) && repoKey(value) !== null
const list = (value) => (Array.isArray(value) ? value : value == null ? [] : [value])

/** The remotes a project note names: `repos:` (a list or one), then `repo:`, then a `source:` that is a remote. */
export function declaredRepos(data = {}) {
  return [...new Set([...list(data.repos), data.repo, data.source].filter(isRemote).map(String))]
}

/**
 * The project notes, each with its repos on this machine: a clone per remote the note names (every clone of it, or
 * the remote alone when it is not cloned here), the note's `path` when it exists; a note naming neither gets the
 * clones named like the project or inside a folder named like it. `others`: the clones no project claims.
 */
export function projectRepos(notes, repos = localRepos()) {
  const claimed = new Set()
  const projects = notes.filter(isProjectNote).map((note) => {
    const data = note.data ?? {}
    const slug = note.rel.startsWith('projects/') ? note.rel.split('/')[1] : basename(note.rel, '.md')
    const found = []
    const add = (clone) => {
      if (clone.path && found.some((c) => c.path === clone.path)) return
      found.push(clone)
      if (clone.path) claimed.add(clone.path)
    }
    for (const url of declaredRepos(data)) {
      const clones = repos.filter((r) => r.key && r.key === repoKey(url))
      if (clones.length) clones.forEach(add)
      else add({ path: null, origin: url, key: repoKey(url), web: webUrl(url), branch: null, active: null })
    }
    if (typeof data.path === 'string' && existsSync(data.path)) {
      const path = resolve(data.path)
      add(repos.find((r) => r.path === path) ?? { path, origin: null, key: null, web: null, branch: null, active: null })
    }
    return { slug, note: note.rel, title: note.title, status: typeof data.status === 'string' ? data.status : null, summary: note.summary, repos: found }
  })
  // Names only after every note's remotes: a clone a note names is never taken by another's name.
  for (const project of projects.filter((p) => !p.repos.length)) {
    const named = (dir) => basename(dir).toLowerCase() === project.slug.toLowerCase()
    project.repos = repos.filter((r) => !claimed.has(r.path) && (named(r.path) || named(dirname(r.path))))
    project.repos.forEach((r) => claimed.add(r.path))
  }
  const others = repos.filter((r) => !claimed.has(r.path)).sort((a, b) => String(b.active).localeCompare(String(a.active)))
  return { projects, others }
}
