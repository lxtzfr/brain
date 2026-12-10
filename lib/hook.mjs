import { backup, pull } from './backup.mjs'
import { findHome, readManifest } from './home.mjs'
import { isDevClone, pkg } from './package.mjs'
import { checkForUpdate, compareVersions } from './version.mjs'
import { loadNotes } from './notes.mjs'
import { search } from './search.mjs'
import { learnHint, userPromptHint } from './live.mjs'
import { status, takeUnreadReport } from './status.mjs'

// Below this a match is noise (one body mention of one word out of four): better no hint than a wrong one.
const MIN_SCORE = 2
const MAX_NOTES = 5

/**
 * Claude Code's UserPromptSubmit hook. In the brain: the paths of the notes matching the prompt (paths and summaries
 * only, so the context stays small: the agent opens what it needs), and the learning hint. `user`: the user-level hook,
 * in every project: only the learning hint, nothing in the brain (its own hook gives it) nor where no brain exists.
 */
export function promptHints(input, { user = false } = {}) {
  const prompt = String(input.prompt ?? '').trim()
  if (user) return userPromptHint(input)
  // A scheduled job's own agent (BRAIN_JOB, set by the daemon) is not the owner talking.
  if (!prompt || prompt.startsWith('/') || process.env.BRAIN_JOB) return ''
  const home = findHome(input.cwd || process.cwd())
  if (!home) return ''
  const hits = search(loadNotes(home), prompt, { limit: MAX_NOTES }).filter((hit) => hit.score >= MIN_SCORE)
  const notes = hits.length
    ? ['[brain] notes matching this prompt (read the relevant ones before answering):', ...hits.map((hit) => `- ${hit.rel}${hit.summary ? ` - ${hit.summary}` : ''}`)]
    : []
  return [...notes, learnHint(prompt, { inBrain: true })].filter(Boolean).join('\n')
}

/**
 * Claude Code's SessionStart hook: a line per chore due (update, sync, tidying), nothing otherwise, so the session's
 * agent does them in the background without the owner having to remember them.
 */
export async function sessionHint(input, { checkUpdate = !isDevClone() } = {}) {
  const home = findHome(input.cwd || process.cwd())
  // A scheduled job's own agent (BRAIN_JOB, set by the daemon) is the chore: no chores to add to it.
  if (!home || process.env.BRAIN_JOB) return ''
  const lines = []
  // What another machine pushed comes first, so the session starts from the latest notes.
  const pulled = pull(home)
  if (pulled.conflict) lines.push('[brain] `git pull --rebase` hit a conflict (a note changed here and on another machine; nothing was changed): resolve it in a background agent now, keeping both versions\' facts, then tell the owner in one line.')
  // A developer's clone is updated with git: only a published install asks the repository.
  const update = checkUpdate ? await checkForUpdate() : { available: false }
  const { brain } = readManifest(home)
  if (update.available) {
    lines.push(`[brain] update available (${update.current} -> ${update.latest}): run \`brain update --commit\` in a background agent now, apply what its changelog says, then tell the owner in one line.`)
  } else if (compareVersions(brain, pkg.version) < 0) {
    lines.push(`[brain] this brain is at ${brain}, the CLI at ${pkg.version}: run \`brain sync --commit\` in a background agent now, apply what its changelog says, then tell the owner in one line.`)
  }
  const report = takeUnreadReport(home)
  if (report) lines.push(`[brain] the scheduled tidying left a report (${report}): read it, then tell the owner in a few lines what it did and ask its questions.`)
  const { due, reasons } = status(home, loadNotes(home))
  if (due) lines.push(`[brain] tidying due (${reasons.join(', ')}): run the brain-garden skill in a background agent now, then tell the owner in one line what it did.`)
  return lines.join('\n')
}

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
