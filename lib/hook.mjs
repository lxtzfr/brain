import { readStdin } from './stdin.mjs'

// `brain hook <name>`: an agent's hook, run on every prompt / session start / reply. Each hook's module is imported
// only when it runs (the prompt's one is small: no git, no version check), and `bin/brain.mjs` calls this before it
// loads the CLI: Node's start is most of what a hook costs.
const HOOKS = {
  prompt: async () => (await import('./hook-prompt.mjs')).promptHints,
  session: async () => (await import('./hook-session.mjs')).sessionHint,
  stop: async () => (await import('./hook-stop.mjs')).stopHook,
}

export const HOOK_NAMES = Object.keys(HOOKS)

/**
 * Runs the hook `name` on the agent's JSON input (stdin) and prints its output (stdout: the context for the agent;
 * `json`: wrapped as hookSpecificOutput for Gemini CLI; stderr and the exit code for a refusal). `user`: the
 * user-level hook (every project). A hook must never break the session: any failure prints nothing.
 */
export async function runHook(name, { json = false, user = false } = {}) {
  try {
    const input = JSON.parse((await readStdin()) || '{}')
    const out = await (await HOOKS[name]())(input, { user })
    const { text = '', stderr = '', exitCode = 0 } = typeof out === 'string' ? { text: out } : out
    // --json: agents that read context from JSON only (Gemini CLI); the others take plain text.
    if (text && json) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: text } }))
    else if (text) console.log(text)
    if (stderr) console.error(stderr)
    process.exitCode = exitCode
  } catch {}
}
