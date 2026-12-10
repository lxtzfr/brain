import { run } from './proc.mjs'

// What each supported agent reads, from its official docs. AGENTS.md is the shared context; Codex and Gemini CLI both
// read skills from .agents/skills (the open standard's folder). Hooks: Codex uses Claude Code's event names, input and
// plain-text output; Gemini CLI has its own event names and wants JSON on stdout (`--json`).
export const AGENTS = {
  claude: {
    cli: 'claude',
    skillsDir: '.claude/skills',
    userSkillsDir: '.claude/skills', // under $CLAUDE_CONFIG_DIR or ~
    context: { file: 'CLAUDE.md', line: '@AGENTS.md' },
    hooks: {
      file: '.claude/settings.json',
      events: { UserPromptSubmit: 'brain hook prompt', SessionStart: 'brain hook session', Stop: 'brain hook stop' },
    },
    // User settings (~/.claude/settings.json, every project; `brain hooks install|uninstall`): only what helps any
    // session, the live learning hint; the brain's chores (pull, tidying, autosave) stay in the brain's own hooks. It
    // runs on every prompt, so in exec form (`command` + `args`: no shell, no `brain` shim, ~250 ms less on Windows):
    // `node <this CLI> ...args`, its path rewritten by every sync.
    userHooks: { file: 'settings.json', events: { UserPromptSubmit: ['hook', 'prompt', '--user'] } },
    // Scheduled jobs (`claude --help`): the prompt on stdin, file edits accepted, only the brain's and git's commands.
    // Not --bare: it skips the OAuth login a subscription uses.
    headless: { args: ['-p', '--permission-mode', 'acceptEdits', '--allowedTools', 'Bash(brain *)', 'Bash(git *)'], model: '--model' },
    // One model call, text in, text out (`brain learn`): no tools, no settings, MCP servers, hooks or skills loaded,
    // our own system prompt, and no session saved (it would be read back as one of the owner's). ~900 tokens overhead.
    oneShot: {
      args: ['-p', '--output-format', 'json', '--tools', '', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands'],
      model: '--model',
      systemFile: '--system-prompt-file',
    },
  },
  codex: {
    cli: 'codex',
    skillsDir: '.agents/skills',
    userSkillsDir: '.agents/skills',
    context: null, // reads AGENTS.md itself
    hooks: {
      file: '.codex/hooks.json', // a project's hooks run once the owner trusts them (`/hooks` in Codex)
      events: { UserPromptSubmit: 'brain hook prompt', SessionStart: 'brain hook session', Stop: 'brain hook stop' },
    },
  },
  gemini: {
    cli: 'gemini',
    skillsDir: '.agents/skills',
    userSkillsDir: '.agents/skills',
    context: { file: 'GEMINI.md', line: '@./AGENTS.md' },
    hooks: {
      file: '.gemini/settings.json',
      events: { BeforeAgent: 'brain hook prompt --json', SessionStart: 'brain hook session --json', AfterAgent: 'brain hook stop' },
      timeoutMs: 60_000,
    },
  },
}

export const DEFAULT_AGENTS = ['claude']

/** The agents whose CLI is installed on this machine (what `brain init` enables), Claude Code always included. */
export function detectAgents() {
  const found = Object.entries(AGENTS).filter(([, { cli }]) => commandPath(cli))
  return [...new Set([...DEFAULT_AGENTS, ...found.map(([name]) => name)])]
}

/** Where a command is installed (the first one on the PATH), or null. */
export function commandPath(cli) {
  try {
    const out = run(process.platform === 'win32' ? 'where' : 'which', [cli], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] })
    return out.split(/\r?\n/)[0].trim() || null
  } catch {
    return null
  }
}

/**
 * The first of the brain's agents that can run a job unattended and is installed here: { name, path, args }, or null.
 * `model`: the model to run it with, when the agent takes one ('default': the account's own).
 */
export function headlessAgent(config, { model } = {}) {
  for (const name of enabledAgents(config)) {
    const { cli, headless } = AGENTS[name]
    const path = headless && commandPath(cli)
    const withModel = model && model !== 'default' && headless?.model ? [headless.model, model] : []
    if (path) return { name, path, args: [...headless.args, ...withModel] }
  }
  return null
}

/**
 * The first of the brain's agents that makes a one-shot model call and is installed here: { name, path, args }, or
 * null. The system prompt is read from `systemFile`.
 */
export function oneShotAgent(config, { model, systemFile }) {
  for (const name of enabledAgents(config)) {
    const { cli, oneShot } = AGENTS[name]
    const path = oneShot && commandPath(cli)
    const withModel = model && model !== 'default' ? [oneShot.model, model] : []
    if (path) return { name, path, args: [...oneShot.args, ...withModel, oneShot.systemFile, systemFile] }
  }
  return null
}

/** The brain's agents (`agents` in .brain/config.json), unknown names dropped. */
export const enabledAgents = (config) => (config.agents ?? DEFAULT_AGENTS).filter((name) => AGENTS[name])
