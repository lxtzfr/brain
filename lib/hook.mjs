import { findHome } from './home.mjs'
import { loadNotes } from './notes.mjs'
import { search } from './search.mjs'
import { status } from './status.mjs'

// Below this a match is noise (one body mention of one word out of four): better no hint than a wrong one.
const MIN_SCORE = 2
const MAX_NOTES = 5

/**
 * Claude Code's UserPromptSubmit hook: prints the paths of the notes matching the prompt, which Claude Code adds to
 * the context. Paths and summaries only, so the context stays small: the agent opens what it needs.
 */
export function promptHints(input) {
  const prompt = String(input.prompt ?? '').trim()
  if (!prompt || prompt.startsWith('/')) return ''
  const home = findHome(input.cwd || process.cwd())
  if (!home) return ''
  const hits = search(loadNotes(home), prompt, { limit: MAX_NOTES }).filter((hit) => hit.score >= MIN_SCORE)
  if (hits.length === 0) return ''
  return [
    '[brain] notes matching this prompt (read the relevant ones before answering):',
    ...hits.map((hit) => `- ${hit.rel}${hit.summary ? ` - ${hit.summary}` : ''}`),
  ].join('\n')
}

/**
 * Claude Code's SessionStart hook: one line when the brain needs tidying, nothing otherwise, so the session's agent
 * runs brain-garden in the background without the owner having to remember it.
 */
export function sessionHint(input) {
  const home = findHome(input.cwd || process.cwd())
  if (!home) return ''
  const { due, reasons } = status(home, loadNotes(home))
  if (!due) return ''
  return `[brain] tidying due (${reasons.join(', ')}): run the brain-garden skill in a background agent now, then tell the owner in one line what it did.`
}

export async function readStdin() {
  if (process.stdin.isTTY) return ''
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf-8')
}
