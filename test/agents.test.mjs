import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { writeManifest } from '../lib/home.mjs'
import { installMachineFiles } from '../lib/machine.mjs'
import { pkg } from '../lib/package.mjs'
import { sync } from '../lib/sync.mjs'

process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-claude-'))
process.env.BRAIN_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-config-'))
process.env.BRAIN_USER_HOME = mkdtempSync(join(tmpdir(), 'brain-user-'))

function brainUsing(agents) {
  const home = mkdtempSync(join(tmpdir(), 'brain-agents-'))
  writeManifest(home, { brain: pkg.version, files: {} })
  if (agents) writeFileSync(join(home, '.brain', 'config.json'), JSON.stringify({ agents }))
  return home
}

const json = (home, rel) => JSON.parse(readFileSync(join(home, rel), 'utf-8'))

test('default: Claude Code only, nothing for the other agents', () => {
  const home = brainUsing()
  sync(home)
  assert.ok(existsSync(join(home, '.claude/skills/brain-capture/SKILL.md')))
  for (const rel of ['.agents', '.codex', '.gemini', 'GEMINI.md']) assert.ok(!existsSync(join(home, rel)), rel)
})

test('codex and gemini: skills in .agents/skills, their hooks and context import', () => {
  const home = brainUsing(['claude', 'codex', 'gemini'])
  sync(home)
  assert.ok(existsSync(join(home, '.agents/skills/brain-capture/SKILL.md')))
  assert.deepEqual(json(home, '.codex/hooks.json').hooks.Stop, [{ hooks: [{ type: 'command', command: 'brain hook stop' }] }])
  const gemini = json(home, '.gemini/settings.json').hooks
  assert.deepEqual(Object.keys(gemini).sort(), ['AfterAgent', 'BeforeAgent', 'SessionStart'])
  assert.deepEqual(gemini.BeforeAgent[0].hooks[0], { type: 'command', command: 'brain hook prompt --json', name: 'brain', timeout: 60000 })
  assert.match(readFileSync(join(home, 'GEMINI.md'), 'utf-8'), /^@\.\/AGENTS\.md$/m)
  const again = sync(home)
  assert.deepEqual([again.written, again.kept, again.removed], [[], [], []])
})

test('dropping an agent removes its skill copies and hooks, keeps the owner\'s settings', () => {
  const home = brainUsing(['claude', 'gemini'])
  sync(home)
  const settings = json(home, '.gemini/settings.json')
  settings.ui = { theme: 'dark' }
  writeFileSync(join(home, '.gemini/settings.json'), JSON.stringify(settings))
  writeFileSync(join(home, '.brain', 'config.json'), JSON.stringify({ agents: ['claude'] }))
  const report = sync(home)
  assert.ok(report.removed.includes('.agents/skills/brain-capture/SKILL.md'))
  assert.ok(!existsSync(join(home, '.agents')))
  assert.deepEqual(json(home, '.gemini/settings.json'), { ui: { theme: 'dark' } })
})

test('a dropped agent whose hooks file held only brain\'s hooks loses the file', () => {
  const home = brainUsing(['claude', 'codex'])
  sync(home)
  writeFileSync(join(home, '.brain', 'config.json'), JSON.stringify({ agents: ['claude'] }))
  sync(home)
  assert.ok(!existsSync(join(home, '.codex/hooks.json')))
})

test('global skill: ~/.agents/skills too when the brain uses Codex or Gemini CLI', () => {
  const home = brainUsing(['claude', 'codex'])
  const agentsSkill = join(process.env.BRAIN_USER_HOME, '.agents/skills/brain/SKILL.md')
  assert.equal(installMachineFiles(home).filter((line) => line.includes('SKILL.md')).length, 2)
  assert.ok(existsSync(agentsSkill))
  writeFileSync(join(home, '.brain', 'config.json'), JSON.stringify({ agents: ['claude'] }))
  assert.deepEqual(installMachineFiles(home), [`removed ${agentsSkill}`])
})

test('hook --json: Gemini CLI gets hookSpecificOutput.additionalContext', async () => {
  const { execFileSync } = await import('node:child_process')
  const home = brainUsing()
  mkdirSync(join(home, 'notes'), { recursive: true })
  writeFileSync(join(home, 'notes/proxmox.md'), '---\nsummary: Homelab on Proxmox\n---\n# Proxmox\n')
  const cli = new URL('../bin/brain.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
  const out = execFileSync(process.execPath, [cli, 'hook', 'prompt', '--json'], {
    input: JSON.stringify({ prompt: 'proxmox homelab', cwd: home, hook_event_name: 'BeforeAgent' }),
    encoding: 'utf-8',
  })
  const { hookSpecificOutput } = JSON.parse(out)
  assert.equal(hookSpecificOutput.hookEventName, 'BeforeAgent')
  assert.match(hookSpecificOutput.additionalContext, /notes\/proxmox\.md - Homelab on Proxmox/)
})
