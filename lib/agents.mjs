import { execFileSync } from 'node:child_process'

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
  const found = Object.entries(AGENTS).filter(([, { cli }]) => {
    try {
      execFileSync(process.platform === 'win32' ? 'where' : 'which', [cli], { stdio: 'ignore' })
      return true
    } catch {
      return false
    }
  })
  return [...new Set([...DEFAULT_AGENTS, ...found.map(([name]) => name)])]
}

/** The brain's agents (`agents` in .brain/config.json), unknown names dropped. */
export const enabledAgents = (config) => (config.agents ?? DEFAULT_AGENTS).filter((name) => AGENTS[name])
