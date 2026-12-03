import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setBlock } from '../lib/blocks.mjs'
import { capture } from '../lib/capture.mjs'
import { writeManifest } from '../lib/home.mjs'
import { promptHints } from '../lib/hook.mjs'
import { HOOK_COMMAND, SKILLS_DIR, sync } from '../lib/sync.mjs'

function freshBrain() {
  const home = mkdtempSync(join(tmpdir(), 'brain-sync-'))
  writeManifest(home, { brain: null, files: {} })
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
  assert.equal(settings.hooks.UserPromptSubmit[0].hooks[0].command, HOOK_COMMAND)
  assert.deepEqual(sync(home), { written: [], kept: [], removed: [] })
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
