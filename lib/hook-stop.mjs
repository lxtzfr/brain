import { backup } from './backup.mjs'
import { findHome } from './home.mjs'

/**
 * Claude Code's Stop hook, after each reply: commits what the turn changed and pushes it in the background, so the
 * owner never has to save. A commit refused for a possible secret goes back to the agent (exit 2) to fix, once.
 */
export function stopHook(input) {
  const home = findHome(input.cwd || process.cwd())
  if (!home) return {}
  const { refused } = backup(home, { push: 'detach' })
  if (!refused || input.stop_hook_active) return {}
  return { exitCode: 2, stderr: `[brain] autosave refused:\n${refused}\nRemove the value from the note (name the vault item instead), then reply in one line.` }
}
