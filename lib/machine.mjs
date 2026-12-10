import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { AGENTS, enabledAgents } from './agents.mjs'
import { readConfig } from './backup.mjs'
import { machineConfig, rememberHome, setMachineConfig } from './home.mjs'
import { setHooks } from './hooks.mjs'
import { PKG_ROOT } from './package.mjs'

// Files outside the brain, per machine: what makes the brain reachable from any project. Only the CLI's commands
// (init, sync, update) write them, never sync() itself: tests and other brains must not touch this machine's setup.

const MARK = 'Managed by `brain sync`'
// Forward slashes: the same path whatever shell or exec form reads it.
const CLI = join(PKG_ROOT, 'bin', 'brain.mjs').replaceAll('\\', '/')
const claudeDir = () => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')
const userHome = () => process.env.BRAIN_USER_HOME ?? homedir()

/** Where each agent reads the user-level `brain` skill: Claude Code's config dir, ~/.agents for Codex and Gemini CLI. */
function globalSkillFiles(home) {
  const config = readConfig(home)
  const wanted = config.globalSkill === false ? [] : enabledAgents(config)
  const files = new Map()
  for (const [name, agent] of Object.entries(AGENTS)) {
    const base = name === 'claude' ? claudeDir() : join(userHome(), dirname(agent.userSkillsDir))
    const file = join(base, 'skills', 'brain', 'SKILL.md')
    files.set(file, files.get(file) || wanted.includes(name))
  }
  return files
}

export const globalSkillFile = () => join(claudeDir(), 'skills', 'brain', 'SKILL.md')

/**
 * Remembers this brain as the machine's, and installs the user-level `brain` skill for each agent the brain uses (or
 * removes it: an agent dropped, or `"globalSkill": false`). A `brain` skill the owner wrote is never touched.
 * Returns what changed.
 */
export function installMachineFiles(home) {
  rememberHome(home)
  const content = readFileSync(join(PKG_ROOT, 'global', 'brain', 'SKILL.md'), 'utf-8')
  const changes = []
  for (const [file, wanted] of globalSkillFiles(home)) {
    const current = existsSync(file) ? readFileSync(file, 'utf-8') : null
    if (current !== null && !current.includes(MARK)) {
      if (wanted) changes.push(`kept ${file}: a skill of yours has that name`)
      continue
    }
    if (!wanted) {
      if (current === null) continue
      rmSync(dirname(file), { recursive: true, force: true })
      changes.push(`removed ${file}`)
      continue
    }
    if (current === content) continue
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content, 'utf-8')
    changes.push(`wrote ${file} (the brain from any project)`)
  }
  const hooks = userHooks(home)
  if (hooks) changes.push(hooks)
  return changes
}

export const userSettingsFile = () => join(claudeDir(), AGENTS.claude.userHooks.file)

/**
 * The user-level hooks (every project's sessions, not only the brain's), for the agents that have them: on when the
 * brain uses the agent and this machine did not turn them off (`userHooks: false` in ~/.config/brain/config.json,
 * `brain hooks uninstall`). The owner's other settings and hooks are kept. Returns what changed, or null.
 */
export function userHooks(home, { enabled } = {}) {
  if (enabled !== undefined) setMachineConfig('userHooks', enabled)
  const wanted = machineConfig().userHooks !== false && enabledAgents(readConfig(home)).includes('claude')
  const file = userSettingsFile()
  const events = Object.fromEntries(Object.entries(AGENTS.claude.userHooks.events).map(([event, args]) => [event, { command: 'node', args: [CLI, ...args] }]))
  if (!setHooks(file, { events }, wanted)) return null
  return wanted ? `wrote the brain's hooks in ${file} (live hints in every project)` : `removed the brain's hooks from ${file}`
}
