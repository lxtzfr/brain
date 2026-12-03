import { findHome } from './home.mjs'
import { loadNotes } from './notes.mjs'
import { search } from './search.mjs'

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

export async function readStdin() {
  if (process.stdin.isTTY) return ''
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf-8')
}
