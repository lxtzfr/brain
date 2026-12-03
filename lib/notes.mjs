import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { parseNote } from './frontmatter.mjs'
import { lf } from './text.mjs'

// Files at the root that steer agents or are generated: not notes.
const ROOT_FILES = new Set(['AGENTS.md', 'CLAUDE.md', 'CLAUDE.local.md', 'README.md', '_index.md'])

/** Every note's path relative to the brain, `/`-separated, sorted. */
export function listNotes(home) {
  const out = []
  const walk = (dir, rel) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
      const path = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(join(dir, entry.name), path)
      else if (entry.name.endsWith('.md') && !(rel === '' && ROOT_FILES.has(entry.name))) out.push(path)
    }
  }
  walk(home, '')
  return out.sort()
}

export function readNote(home, rel) {
  const text = lf(readFileSync(join(home, rel), 'utf-8'))
  const { data, body, error } = parseNote(text)
  const meta = data ?? {}
  const heading = body.match(/^#\s+(.+)$/m)?.[1].trim()
  const name = basename(rel, '.md')
  const tags = Array.isArray(meta.tags) ? meta.tags : typeof meta.tags === 'string' ? meta.tags.split(',').map((t) => t.trim()) : []
  return {
    rel,
    text,
    data,
    body,
    error,
    title: str(meta.title) || heading || (name === 'README' ? rel.split('/').at(-2) ?? name : name),
    summary: str(meta.summary),
    tags: tags.filter(Boolean),
  }
}

const str = (value) => (typeof value === 'string' ? value.trim() : '')

export const loadNotes = (home) => listNotes(home).map((rel) => readNote(home, rel))
