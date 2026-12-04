import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { deleteInbox, inbox } from '../lib/inbox.mjs'

function brain() {
  const home = mkdtempSync(join(tmpdir(), 'brain-inbox-'))
  const git = (...args) => execFileSync('git', args, { cwd: home })
  git('init', '-q')
  git('config', 'user.name', 'Me')
  git('config', 'user.email', 'me@example.com')
  const write = (rel, text) => {
    mkdirSync(join(home, rel, '..'), { recursive: true })
    writeFileSync(join(home, rel), text)
  }
  // Like a real brain: the inbox notes are committed (a capture commits them), so a deletion shows in git.
  const commitAll = () => {
    git('add', '-A')
    git('commit', '-q', '-m', 'init')
  }
  return { home, write, commitAll, log: () => git('log', '--format=%s').toString().trim().split('\n') }
}

const HEAD = '---\nsummary: Raw captures\ntype: inbox\n---\n# Inbox\n\n'

test('inbox: every inbox note, newest first, with its captures and their line numbers', () => {
  const { home, write } = brain()
  write('notes/inbox/2026-01-14.md', `${HEAD}- 09:00 one\n`)
  write('notes/inbox/2026-01-15.md', `${HEAD}- 10:00 two\nnot a capture\n- 11:00 three\n`)
  write('notes/other.md', '- 12:00 not inbox\n')
  assert.deepEqual(
    inbox(home).map(({ rel, items }) => ({ rel, items: items.map(({ line, text }) => ({ line, text })) })),
    [
      { rel: 'notes/inbox/2026-01-15.md', items: [{ line: 7, text: '10:00 two' }, { line: 9, text: '11:00 three' }] },
      { rel: 'notes/inbox/2026-01-14.md', items: [{ line: 7, text: '09:00 one' }] },
    ],
  )
})

test('deleteInbox: one capture, keeping the rest; the last one takes the note with it; commits each', () => {
  const { home, write, commitAll, log } = brain()
  write('notes/inbox/2026-01-15.md', `${HEAD}- 10:00 two\n- 11:00 three\n`)
  commitAll()
  const [{ rel, items }] = inbox(home)
  const result = deleteInbox(home, { rel, line: items[0].line, raw: items[0].raw })
  assert.equal(result.removed, false)
  assert.equal(readFileSync(join(home, rel), 'utf-8'), `${HEAD}- 11:00 three\n`)
  assert.equal(log()[0], `brain: delete capture in ${rel}`)
  const [{ items: left }] = inbox(home)
  assert.equal(deleteInbox(home, { rel, line: left[0].line, raw: left[0].raw }).removed, true)
  assert.equal(existsSync(join(home, rel)), false)
  assert.equal(log()[0], `brain: delete last capture of ${rel}`)
})

test('deleteInbox: a whole inbox note; refuses a stale line, a note outside the inbox, a missing note', () => {
  const { home, write, commitAll, log } = brain()
  write('notes/inbox/2026-01-15.md', `${HEAD}- 10:00 two\n- 11:00 three\n`)
  write('notes/keep.md', '- 10:00 mine\n')
  commitAll()
  const rel = 'notes/inbox/2026-01-15.md'
  assert.throws(() => deleteInbox(home, { rel, line: 7, raw: '- 10:00 changed' }), /changed since/)
  assert.throws(() => deleteInbox(home, { rel, line: 6, raw: '' }), /changed since/)
  assert.throws(() => deleteInbox(home, { rel: 'notes/keep.md' }), /no inbox note/)
  assert.throws(() => deleteInbox(home, { rel: 'notes/inbox/2030-01-01.md' }), /no inbox note/)
  assert.throws(() => deleteInbox(home, { rel: 'notes/inbox/../keep.md' }), /no inbox note/)
  assert.equal(deleteInbox(home, { rel }).removed, true)
  assert.equal(existsSync(join(home, rel)), false)
  assert.equal(existsSync(join(home, 'notes/keep.md')), true)
  assert.equal(log()[0], `brain: delete inbox ${rel}`)
})
