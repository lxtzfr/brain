import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setBlock } from '../lib/blocks.mjs'
import { capture } from '../lib/capture.mjs'
import { writeManifest } from '../lib/home.mjs'
import { loadNotes } from '../lib/notes.mjs'
import { pkg } from '../lib/package.mjs'
import { promptHints } from '../lib/hook-prompt.mjs'
import { sessionHint } from '../lib/hook-session.mjs'
import { markGardened } from '../lib/garden.mjs'
import { status } from '../lib/status.mjs'
import { CLI_PATH } from '../lib/hooks.mjs'
import { HOOKS, SKILLS_DIR, sync } from '../lib/sync.mjs'

function freshBrain() {
  const home = mkdtempSync(join(tmpdir(), 'brain-sync-'))
  writeManifest(home, { brain: pkg.version, files: {} })
  return home
}

test('blocks: inserted first, then replaced in place, the rest kept', () => {
  const once = setBlock('# Mine\n', 'brain', 'v1')
  assert.equal(once, '<!-- brain:start -->\nv1\n<!-- brain:end -->\n\n# Mine\n')
  assert.equal(setBlock(once, 'brain', 'v2'), once.replace('v1', 'v2'))
})

test('sync: installs skills, blocks, CLAUDE.md import, hook, sources.md; idempotent', () => {
  const home = freshBrain()
  writeFileSync(join(home, 'AGENTS.md'), '# My own rules\n')
  const first = sync(home)
  assert.ok(first.written.includes(`${SKILLS_DIR}/brain-capture/SKILL.md`))
  assert.match(readFileSync(join(home, 'AGENTS.md'), 'utf-8'), /brain:end -->\n\n# My own rules\n$/)
  assert.match(readFileSync(join(home, 'CLAUDE.md'), 'utf-8'), /^@AGENTS\.md$/m)
  assert.ok(existsSync(join(home, 'sources.md')))
  const settings = JSON.parse(readFileSync(join(home, '.claude/settings.json'), 'utf-8'))
  for (const [event, command] of Object.entries(HOOKS)) assert.deepEqual(settings.hooks[event][0].hooks[0], { type: 'command', command: 'node', args: [CLI_PATH, ...command] })
  const again = sync(home)
  assert.deepEqual([again.written, again.kept, again.removed], [[], [], []])
})

test('sync: a skill edited by hand is kept unless forced', () => {
  const home = freshBrain()
  sync(home)
  const skill = join(home, SKILLS_DIR, 'brain-skill/SKILL.md')
  writeFileSync(skill, 'mine')
  assert.deepEqual(sync(home).kept, [`${SKILLS_DIR}/brain-skill/SKILL.md`])
  assert.equal(readFileSync(skill, 'utf-8'), 'mine')
  sync(home, { force: true })
  assert.notEqual(readFileSync(skill, 'utf-8'), 'mine')
})

test('sync: keeps the user\'s settings and hooks', () => {
  const home = freshBrain()
  const other = { hooks: [{ type: 'command', command: 'echo hi' }] }
  sync(home)
  const file = join(home, '.claude/settings.json')
  const settings = JSON.parse(readFileSync(file, 'utf-8'))
  settings.model = 'opus'
  settings.hooks.UserPromptSubmit.unshift(other)
  writeFileSync(file, JSON.stringify(settings))
  sync(home)
  const after = JSON.parse(readFileSync(file, 'utf-8'))
  assert.equal(after.model, 'opus')
  assert.equal(after.hooks.UserPromptSubmit.length, 2)
})

test('capture then hook: the prompt gets the matching note path', () => {
  const home = freshBrain()
  const rel = capture(home, 'Idée: migrer le homelab vers Proxmox\nplus tard', new Date(2026, 11, 3, 9, 5))
  assert.equal(rel, 'notes/inbox/2026-12-03.md')
  assert.match(readFileSync(join(home, rel), 'utf-8'), /- 09:05 Idée: migrer le homelab vers Proxmox plus tard\n$/)
  const hints = promptHints({ prompt: 'où en est le homelab proxmox ?', cwd: home })
  assert.match(hints, /^\[brain\] .*\n- notes\/inbox\/2026-12-03\.md - Raw captures/)
  assert.equal(promptHints({ prompt: '/help', cwd: home }), '')
})

test('status: due on a full inbox, a week with saves, or a month; quiet right after one or after a week of nothing', async () => {
  const home = freshBrain()
  const day = (d) => new Date(2026, 11, d, 10, 0)
  for (let i = 0; i < 10; i++) capture(home, `item ${i}`, day(3))
  const notes = () => loadNotes(home)
  assert.deepEqual(status(home, notes(), day(3)).reasons, ['10 inbox items'])
  markGardened(home, notes(), day(3))
  writeFileSync(join(home, 'notes/inbox/2026-12-03.md'), '---\nsummary: s\n---\n')
  assert.equal(status(home, notes(), day(9)).due, false)
  assert.equal(status(home, notes(), day(10)).due, false)
  assert.deepEqual(status(home, notes(), day(33)).reasons, ['last tidied 30 days ago'])
  capture(home, 'one more', day(10))
  assert.deepEqual(status(home, notes(), day(10)).reasons, ['last tidied 7 days ago'])
  markGardened(home, notes(), new Date())
  assert.equal(await sessionHint({ cwd: home }, { checkUpdate: false }), '')
  markGardened(home, notes(), new Date(2000, 0, 1))
  assert.match(await sessionHint({ cwd: home }, { checkUpdate: false }), /^\[brain\] tidying due \(last tidied \d+ days ago\): run the brain-garden skill/)
})

test('sync: refuses a CLI older than the brain, tells a lagging brain to sync', async () => {
  const home = freshBrain()
  sync(home)
  markGardened(home, [])
  writeManifest(home, { brain: '0.1.0', files: {} })
  assert.match(await sessionHint({ cwd: home }, { checkUpdate: false }), /^\[brain\] this brain is at 0\.1\.0, the CLI at .*run `brain sync --commit`/)
  writeManifest(home, { brain: '999.0.0', files: {} })
  assert.throws(() => sync(home), /this brain is at 999\.0\.0/)
})
