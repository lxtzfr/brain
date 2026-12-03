import { linkResolver, linksOf } from './links.mjs'
import { findSecrets } from './secrets.mjs'

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Problems in the notes: [{ rel, level: 'error' | 'warn', message }]. Errors break links or parsing. */
export function lint(home, notes) {
  const issues = []
  const add = (rel, level, message) => issues.push({ rel, level, message })
  const resolve = linkResolver(home, notes.map((n) => n.rel))
  const byTitle = new Map()

  for (const note of notes) {
    for (const s of findSecrets(note.text)) {
      add(note.rel, 'error', `line ${s.line}: possible ${s.kind} (${s.preview}): remove it, name the vault item that holds it instead`)
    }
    if (note.error) add(note.rel, 'error', note.error)
    else if (!note.data) add(note.rel, 'warn', 'no frontmatter (summary, type, tags, updated)')
    else {
      if (!note.summary) add(note.rel, 'warn', 'no `summary`: search and the index show nothing for it')
      if (note.data.updated && !DATE.test(String(note.data.updated))) add(note.rel, 'warn', '`updated` is not YYYY-MM-DD')
    }
    for (const link of linksOf(note.body)) {
      if (!resolve(note.rel, link)) add(note.rel, 'error', `line ${link.line}: broken link ${link.kind === 'wiki' ? `[[${link.target}]]` : link.target}`)
    }
    const title = note.title.toLowerCase()
    if (byTitle.has(title)) add(note.rel, 'warn', `same title as ${byTitle.get(title)}: merge them or rename one`)
    else byTitle.set(title, note.rel)
  }
  return issues
}
