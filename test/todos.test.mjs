import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { addTodo, parseTodo, todos, updateTodo } from '../lib/todos.mjs'

const NOW = new Date(2026, 0, 15, 10, 0)

function brain() {
  const home = mkdtempSync(join(tmpdir(), 'brain-todos-'))
  const git = (...args) => execFileSync('git', args, { cwd: home })
  git('init', '-q')
  git('config', 'user.name', 'Me')
  git('config', 'user.email', 'me@example.com')
  // No remote: the background push has nothing to do.
  return { home, git, log: () => git('log', '--format=%s').toString().trim().split('\n') }
}

function write(home, rel, text) {
  mkdirSync(join(home, rel, '..'), { recursive: true })
  writeFileSync(join(home, rel), text)
}

test('parseTodo: text, due date, done', () => {
  assert.deepEqual(parseTodo('- [ ] send the parcel due:2026-01-16'), { text: 'send the parcel', due: '2026-01-16', done: false })
  assert.deepEqual(parseTodo('  * [x] call acme'), { text: 'call acme', due: null, done: true })
  assert.equal(parseTodo('- a plain item'), null)
})

test('todos: every checkbox line with its line number, not in code blocks nor the inbox', () => {
  const { home } = brain()
  write(home, 'notes/todo.md', '---\nsummary: x\n---\n# Todo\n\n- [ ] one due:2026-01-20\n- [x] two\n\n```\n- [ ] in code\n```\n')
  write(home, 'notes/inbox/2026-01-15.md', '- [ ] raw\n')
  assert.deepEqual(
    todos(home).map(({ rel, line, text, due, done }) => ({ rel, line, text, due, done })),
    [
      { rel: 'notes/todo.md', line: 6, text: 'one', due: '2026-01-20', done: false },
      { rel: 'notes/todo.md', line: 7, text: 'two', due: null, done: true },
    ],
  )
})

test('updateTodo: checks, unchecks, deletes, keeps CRLF, bumps updated, commits; refuses a stale line', () => {
  const { home, log } = brain()
  write(home, 'notes/todo.md', '---\nsummary: x\nupdated: 2025-01-01\n---\r\n- [ ] one\r\n- [ ] two\r\n'.replaceAll(/(?<!\r)\n/g, '\r\n'))
  const [one, two] = todos(home)
  updateTodo(home, { rel: one.rel, line: one.line, raw: one.raw, action: 'check' }, NOW)
  assert.equal(readFileSync(join(home, 'notes/todo.md'), 'utf-8'), '---\r\nsummary: x\r\nupdated: 2026-01-15\r\n---\r\n- [x] one\r\n- [ ] two\r\n')
  assert.deepEqual(log(), ['brain: done todo in notes/todo.md: one'])
  assert.throws(() => updateTodo(home, { rel: one.rel, line: one.line, raw: one.raw, action: 'delete' }, NOW), /changed since/)
  updateTodo(home, { rel: two.rel, line: two.line, raw: two.raw, action: 'delete' }, NOW)
  assert.equal(readFileSync(join(home, 'notes/todo.md'), 'utf-8'), '---\r\nsummary: x\r\nupdated: 2026-01-15\r\n---\r\n- [x] one\r\n')
  assert.throws(() => updateTodo(home, { rel: '../x.md', line: 1, raw: '- [ ] x', action: 'check' }, NOW), /no note/)
})

test('addTodo: creates the todo note, then appends; refuses a secret or a bad date', () => {
  const { home, log } = brain()
  addTodo(home, { text: 'send the parcel', due: '2026-01-16' }, NOW)
  addTodo(home, { text: 'call acme' }, NOW)
  const text = readFileSync(join(home, 'notes/todo.md'), 'utf-8')
  assert.match(text, /^---\nsummary: .+\ntype: todo\ntags: \[todo\]\nupdated: 2026-01-15\n---\n# Todo\n\n- \[ \] send the parcel due:2026-01-16\n- \[ \] call acme\n$/)
  assert.equal(log().length, 2)
  assert.throws(() => addTodo(home, { text: 'x', due: 'tomorrow' }, NOW), /YYYY-MM-DD/)
  assert.throws(() => addTodo(home, { text: 'key ghp_abcdefghijklmnopqrstuvwxyz0123456789' }, NOW), /vault/)
})
