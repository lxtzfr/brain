import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrainError } from './errors.mjs'
import { listNotes } from './notes.mjs'
import { save } from './todos.mjs'

const INBOX = 'notes/inbox/'
const BULLET = /^\s*- /

const readLines = (file) => {
  const raw = readFileSync(file, 'utf-8')
  return { eol: raw.includes('\r\n') ? '\r\n' : '\n', lines: raw.split(/\r?\n/) }
}

/** Every inbox note, newest first, with its captures: [{ rel, items: [{ line (1-based), raw, text }] }]. */
export function inbox(home) {
  return listNotes(home)
    .filter((rel) => rel.startsWith(INBOX))
    .sort()
    .reverse()
    .map((rel) => ({
      rel,
      items: readLines(join(home, rel))
        .lines.map((raw, index) => ({ line: index + 1, raw, text: raw.replace(BULLET, '').trim() }))
        .filter((item) => BULLET.test(item.raw)),
    }))
}

/**
 * Deletes a whole inbox note, or one capture of it (`line`, with `raw` as the page saw it: a note changed on disk
 * since is refused rather than the wrong line deleted). A note left without any capture goes too. Returns
 * { rel, removed (the note itself is gone), warning }.
 */
export function deleteInbox(home, { rel, line = null, raw = '' }) {
  if (!rel.startsWith(INBOX) || !listNotes(home).includes(rel)) throw new BrainError(`no inbox note ${rel}`)
  const file = join(home, rel)
  let removed = line === null
  if (!removed) {
    const { eol, lines } = readLines(file)
    const index = Number(line) - 1
    if (lines[index] !== raw || !BULLET.test(raw)) throw new BrainError(`${rel} changed since it was read: reload`)
    lines.splice(index, 1)
    removed = !lines.some((l) => BULLET.test(l))
    if (!removed) writeFileSync(file, lines.join(eol), 'utf-8')
  }
  if (removed) rmSync(file)
  const what = line === null ? 'inbox' : removed ? 'last capture of' : 'capture in'
  return { removed, ...save(home, rel, `brain: delete ${what} ${rel}`) }
}
