import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { capture } from '../lib/capture.mjs'
import { findHome, writeManifest } from '../lib/home.mjs'
import { globalSkillFile, installMachineFiles } from '../lib/machine.mjs'
import { pkg } from '../lib/package.mjs'

// This machine's real setup stays out of the tests.
process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-claude-'))
process.env.BRAIN_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-config-'))
delete process.env.BRAIN_HOME

function brain() {
  const home = mkdtempSync(join(tmpdir(), 'brain-machine-'))
  writeManifest(home, { brain: pkg.version, files: {} })
  return home
}

test('machine: installs the global skill once, and remembers the brain for any folder', () => {
  const home = brain()
  assert.match(installMachineFiles(home)[0], /^wrote .*brain[\\/]SKILL\.md/)
  assert.match(readFileSync(globalSkillFile(), 'utf-8'), /^---\nname: brain\n/)
  assert.deepEqual(installMachineFiles(home), [])
  assert.equal(findHome(mkdtempSync(join(tmpdir(), 'elsewhere-'))), home)
})

test('machine: never touches a brain skill the owner wrote; globalSkill false removes ours', () => {
  const home = brain()
  mkdirSync(dirname(globalSkillFile()), { recursive: true })
  writeFileSync(globalSkillFile(), '---\nname: brain\n---\nmine\n')
  assert.match(installMachineFiles(home)[0], /^kept /)
  assert.equal(readFileSync(globalSkillFile(), 'utf-8'), '---\nname: brain\n---\nmine\n')

  writeFileSync(globalSkillFile(), readFileSync(new URL('../global/brain/SKILL.md', import.meta.url)))
  writeFileSync(join(home, '.brain', 'config.json'), '{ "globalSkill": false }\n')
  assert.match(installMachineFiles(home)[0], /^removed /)
  assert.ok(!existsSync(globalSkillFile()))
})

test('capture refuses a secret, before writing anything', () => {
  const home = brain()
  assert.throws(() => capture(home, `deploy key AK${'IA'}${'Q'.repeat(16)}`), /not captured: it holds a possible AWS access key/)
  assert.ok(!existsSync(join(home, 'notes')))
})
