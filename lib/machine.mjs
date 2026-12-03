import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { readConfig } from './backup.mjs'
import { rememberHome } from './home.mjs'
import { PKG_ROOT } from './package.mjs'

// Files outside the brain, per machine: what makes the brain reachable from any project. Only the CLI's commands
// (init, sync, update) write them, never sync() itself: tests and other brains must not touch this machine's setup.

const MARK = 'Managed by `brain sync`'
const claudeDir = () => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')
export const globalSkillFile = () => join(claudeDir(), 'skills', 'brain', 'SKILL.md')

/**
 * Remembers this brain as the machine's, and installs the user-level `brain` skill (or removes it when the brain's
 * config says `"globalSkill": false`). A `brain` skill the owner wrote is never touched. Returns what changed.
 */
export function installMachineFiles(home) {
  rememberHome(home)
  const file = globalSkillFile()
  const current = existsSync(file) ? readFileSync(file, 'utf-8') : null
  if (current !== null && !current.includes(MARK)) return [`kept ${file}: a skill of yours has that name`]
  if (readConfig(home).globalSkill === false) {
    if (current === null) return []
    rmSync(dirname(file), { recursive: true, force: true })
    return [`removed ${file} (globalSkill: false)`]
  }
  const content = readFileSync(join(PKG_ROOT, 'global', 'brain', 'SKILL.md'), 'utf-8')
  if (current === content) return []
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content, 'utf-8')
  return [`wrote ${file} (the brain from any project)`]
}
