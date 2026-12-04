import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pushInBackground, readConfig } from './backup.mjs'
import { localDate } from './capture.mjs'
import { commitPaths } from './commit.mjs'
import { BrainError } from './errors.mjs'
import { frontmatter } from './frontmatter.mjs'
import { listNotes } from './notes.mjs'
import { findSecrets } from './secrets.mjs'

// Where the owner's own todos go (a project's go to its tracker, else its note): the viewer adds them here.
export const TODO_NOTE = 'notes/todo.md'
const ITEM = /^(\s*[-*+]\s+\[)([ xX])(\]\s+)(.*)$/
const DUE = /(?:^|\s)due:(\d{4}-\d{2}-\d{2})\b/

/** One todo line's parts: its text without the due date, the date (or null), done or not. */
export function parseTodo(line) {
  const match = line.match(ITEM)
  if (!match) return null
  const rest = match[4]
  const due = rest.match(DUE)?.[1] ?? null
  return { text: rest.replace(DUE, '').trim(), due, done: match[2] !== ' ' }
}

const readLines = (file) => {
  const raw = readFileSync(file, 'utf-8')
  return { eol: raw.includes('\r\n') ? '\r\n' : '\n', lines: raw.split(/\r?\n/) }
}

/**
 * Every checkbox line of every note, outside code blocks: { rel, line (1-based), raw, text, due, done }. The inbox is
 * left out: its captures are not filed yet.
 */
export function todos(home) {
  const out = []
  for (const rel of listNotes(home)) {
    if (rel.startsWith('notes/inbox/')) continue
    let fenced = false
    readLines(join(home, rel)).lines.forEach((raw, index) => {
      if (/^\s*(```|~~~)/.test(raw)) fenced = !fenced
      const todo = !fenced && parseTodo(raw)
      if (todo && todo.text) out.push({ rel, line: index + 1, raw, ...todo })
    })
  }
  return out
}

/** Today's date in `updated:` of the note's frontmatter, when it has one. */
function touch(lines, today) {
  if (lines[0]?.trim() !== '---') return
  for (let i = 1; i < lines.length && lines[i]?.trim() !== '---'; i++) {
    if (/^updated:/.test(lines[i])) lines[i] = `updated: ${today}`
  }
}

/** Commits the note and pushes in the background, like a capture: no agent session saves behind the viewer. */
export function save(home, rel, message) {
  if (!readConfig(home).autoSave) return { rel, warning: null }
  try {
    if (commitPaths(home, [rel], message)) pushInBackground(home)
    return { rel, warning: null }
  } catch (error) {
    return { rel, warning: `changed ${rel}, not committed: ${error.stderr?.toString().trim() || error.message}` }
  }
}

/**
 * Checks, unchecks or deletes the todo at `rel`:`line`. `raw` is the line as the page saw it: a note changed on disk
 * since is refused rather than the wrong line edited.
 */
export function updateTodo(home, { rel, line, raw, action }, now = new Date()) {
  if (!listNotes(home).includes(rel)) throw new BrainError(`no note ${rel}`)
  if (!['check', 'uncheck', 'delete'].includes(action)) throw new BrainError(`unknown action ${action}`)
  const file = join(home, rel)
  const { eol, lines } = readLines(file)
  const index = Number(line) - 1
  if (lines[index] !== raw || !parseTodo(raw)) throw new BrainError(`${rel} changed since it was read: reload`)
  if (action === 'delete') lines.splice(index, 1)
  else lines[index] = raw.replace(ITEM, (_, open, __, close, rest) => `${open}${action === 'check' ? 'x' : ' '}${close}${rest}`)
  touch(lines, localDate(now))
  writeFileSync(file, lines.join(eol), 'utf-8')
  const todo = parseTodo(raw)
  return save(home, rel, `brain: ${action === 'delete' ? 'delete' : action === 'check' ? 'done' : 'reopen'} todo in ${rel}: ${todo.text}`)
}

/** Adds an open todo to the owner's todo note, created when missing. */
export function addTodo(home, { text, due = null }, now = new Date()) {
  const line = String(text ?? '').replace(/\s*\n\s*/g, ' ').trim()
  if (!line) throw new BrainError('nothing to add')
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new BrainError(`due date ${due}: expected YYYY-MM-DD`)
  const secret = findSecrets(line)[0]
  if (secret) throw new BrainError(`not added: it holds a possible ${secret.kind} (${secret.preview}). Name the vault item instead.`)
  const file = join(home, TODO_NOTE)
  const today = localDate(now)
  const item = `- [ ] ${line}${due ? ` due:${due}` : ''}`
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true })
    const head = frontmatter({ summary: "The owner's own todos (not a project's), with their due dates", type: 'todo', tags: ['todo'], updated: today })
    writeFileSync(file, `${head}# Todo\n\n${item}\n`, 'utf-8')
  } else {
    const { eol, lines } = readLines(file)
    while (lines.length && lines.at(-1) === '') lines.pop()
    lines.push(item, '')
    touch(lines, today)
    writeFileSync(file, lines.join(eol), 'utf-8')
  }
  return save(home, TODO_NOTE, `brain: add todo in ${TODO_NOTE}: ${line}`)
}
