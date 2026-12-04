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
 * Resolves a link to a note path, or null. `[[slug]]` matches, first, a note in the linking note's folder (a project's
 * subjects link each other by name: `[[viewer]]` in projects/acme/ is projects/acme/viewer.md), then a note's file
 * name, its path, or the folder of a README.md (`[[brain]]` -> projects/brain/README.md); a markdown link is
 * relative to the linking note.
 */
export function linkResolver(home, rels) {
  const byKey = new Map()
  const byPath = new Map(rels.map((rel) => [key(rel), rel]))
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
    if (link.kind === 'wiki') {
      const dir = posix.dirname(from)
      const near = dir === '.' ? null : byPath.get(key(`${dir}/${link.target}`))
      return near ?? byKey.get(key(link.target)) ?? null
    }
    if (!link.target) return from
    const rel = posix.normalize(posix.join(posix.dirname(from), link.target))
    return existsSync(join(home, rel)) ? rel : null
  }
}

/** { nodes: [{ id, title, group }], links: [{ source, target }] }: the notes and the links between them, once each. */
export function linkGraph(home, notes) {
  const resolve = linkResolver(home, notes.map((n) => n.rel))
  const seen = new Set()
  const links = []
  for (const note of notes) {
    for (const link of linksOf(note.body)) {
      const target = resolve(note.rel, link)
      const id = `${note.rel}\n${target}`
      if (!target || target === note.rel || seen.has(id)) continue
      seen.add(id)
      links.push({ source: note.rel, target })
    }
  }
  const nodes = notes.map((n) => ({ id: n.rel, title: n.title, group: n.rel.includes('/') ? n.rel.split('/')[0] : 'root' }))
  return { nodes, links }
}

/**
 * The body with its note links pointing at `${base}<path>` (a broken one at `#broken`), for a viewer: `[[slug|label]]`
 * becomes a Markdown link. Code is left as written.
 */
export function rewriteLinks(body, from, resolve, base = '/notes/') {
  const href = (rel) => (rel ? `${base}${rel.split('/').map(encodeURIComponent).join('/')}` : '#broken')
  // Markdown links first: a wiki link's rewritten form must not be rewritten again.
  const prose = (text) =>
    text
      .replace(MARKDOWN_FULL, (whole, label, target) => {
        if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#') || !/\.md(#|$)/.test(target)) return whole
        return `[${label}](${href(resolve(from, { kind: 'md', target: safeDecode(target.split('#')[0]) }))})`
      })
      .replace(WIKI_FULL, (_, target, label) => `[${(label ?? target).trim()}](${href(resolve(from, { kind: 'wiki', target: target.trim() }))})`)
  // Fenced blocks, then inline code spans, stay untouched.
  return body
    .split(/(```[\s\S]*?```)/g)
    .map((part, i) => (i % 2 ? part : part.split(/(`[^`\n]*`)/g).map((p, j) => (j % 2 ? p : prose(p))).join('')))
    .join('')
}

const WIKI_FULL = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g
const MARKDOWN_FULL = /\[([^\]]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g
