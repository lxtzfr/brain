import { existsSync } from 'node:fs'
import { join, posix } from 'node:path'

const WIKI = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g
const MARKDOWN = /\[[^\]]*\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g

// Code shows link syntax without meaning a link.
const withoutCode = (body) => body.replace(/```[\s\S]*?```/g, (m) => m.replace(/[^\n]/g, ' ')).replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length))

/** [{ kind: 'wiki' | 'md', target, line }] in a note's body. */
export function linksOf(body) {
  const links = []
  for (const [index, line] of withoutCode(body).split('\n').entries()) {
    for (const m of line.matchAll(WIKI)) links.push({ kind: 'wiki', target: m[1].trim(), line: index + 1 })
    for (const m of line.matchAll(MARKDOWN)) {
      const target = m[1]
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue
      links.push({ kind: 'md', target: safeDecode(target.split('#')[0]), line: index + 1 })
    }
  }
  return links
}

function safeDecode(target) {
  try {
    return decodeURI(target)
  } catch {
    return target // a stray `%`: the literal path
  }
}

const key = (text) => text.toLowerCase().replace(/\.md$/, '')

/**
 * Resolves a link to a note path, or null. `[[slug]]` matches a note's file name, its path, or the folder of a
 * README.md (`[[brain]]` -> projects/brain/README.md); a markdown link is relative to the linking note.
 */
export function linkResolver(home, rels) {
  const byKey = new Map()
  const add = (k, rel) => byKey.has(k) || byKey.set(k, rel)
  for (const rel of rels) {
    const parts = rel.split('/')
    const name = parts.at(-1)
    add(key(rel), rel)
    if (name === 'README.md' && parts.length > 1) {
      add(key(parts.slice(0, -1).join('/')), rel)
      add(key(parts.at(-2)), rel)
    } else add(key(name), rel)
  }
  return (from, link) => {
    if (link.kind === 'wiki') return byKey.get(key(link.target)) ?? null
    if (!link.target) return from
    const rel = posix.normalize(posix.join(posix.dirname(from), link.target))
    return existsSync(join(home, rel)) ? rel : null
  }
}
