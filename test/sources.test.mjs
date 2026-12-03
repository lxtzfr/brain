import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readNote } from '../lib/notes.mjs'
import { checkSources, parseSources, readSources } from '../lib/sources.mjs'

const SOURCES = [
  '# Sources',
  '<!--',
  '## example',
  'cli: nope',
  '-->',
  '## node',
  'cli: node',
  'check: node -e "process.exit(0)"',
  'read: node --version',
  'write (ask first): npm publish',
  'account: me',
  '## broken',
  'cli: node',
  'check: node -e "console.error(\'not logged in\'); process.exit(1)"',
  '## absent',
  'cli: brain-test-no-such-cli-xyz',
  'check: brain-test-no-such-cli-xyz whoami',
  '## manual',
  'read: open the dashboard',
].join('\r\n')

test('parseSources: sections and fields, comments skipped, CRLF read as LF', () => {
  const home = mkdtempSync(join(tmpdir(), 'brain-sources-'))
  writeFileSync(join(home, 'sources.md'), SOURCES)
  const tools = readSources(home)
  assert.deepEqual(tools.map((t) => t.name), ['node', 'broken', 'absent', 'manual'])
  assert.deepEqual(tools[0].fields, {
    cli: 'node', check: 'node -e "process.exit(0)"', read: 'node --version', 'write (ask first)': 'npm publish', account: 'me',
  })
  assert.deepEqual(parseSources('## a\ncli: x (community)\n')[0].fields, { cli: 'x (community)' })
})

test('checkSources: ok, login needed, missing CLI, nothing to check', async () => {
  const home = mkdtempSync(join(tmpdir(), 'brain-sources-'))
  writeFileSync(join(home, 'sources.md'), SOURCES)
  const states = Object.fromEntries((await checkSources(home)).map((r) => [r.name, [r.state, r.detail]]))
  assert.deepEqual(states.node, ['ok', ''])
  assert.deepEqual(states.broken, ['login', 'not logged in'])
  assert.equal(states.absent[0], 'missing')
  assert.equal(states.manual[0], 'unchecked')
})

test('notes written with CRLF parse like LF ones', () => {
  const home = mkdtempSync(join(tmpdir(), 'brain-crlf-'))
  writeFileSync(join(home, 'n.md'), '---\r\nsummary: Windows note\r\ntags: [a]\r\n---\r\n# Title\r\nbody\r\n')
  const note = readNote(home, 'n.md')
  assert.equal(note.summary, 'Windows note')
  assert.equal(note.title, 'Title')
  assert.deepEqual(note.tags, ['a'])
})
