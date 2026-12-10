import { findHome } from './home.mjs'
import { learnHint, userPromptHint } from './live.mjs'
import { loadNotes } from './notes.mjs'
import { search } from './search.mjs'

// Runs on every prompt: its imports stay small (no git, no version check, no status): see `runHook`.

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
