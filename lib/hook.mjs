import { findHome, readManifest } from './home.mjs'
import { isDevClone, pkg } from './package.mjs'
import { checkForUpdate, compareVersions } from './version.mjs'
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
 * Claude Code's SessionStart hook: a line per chore due (update, sync, tidying), nothing otherwise, so the session's
 * agent does them in the background without the owner having to remember them.
 */
export async function sessionHint(input, { checkUpdate = !isDevClone() } = {}) {
  const home = findHome(input.cwd || process.cwd())
  if (!home) return ''
  const lines = []
  // A developer's clone is updated with git: only a published install asks the repository.
  const update = checkUpdate ? await checkForUpdate() : { available: false }
  const { brain } = readManifest(home)
  if (update.available) {
    lines.push(`[brain] update available (${update.current} -> ${update.latest}): run \`brain update\` in a background agent now, apply what its changelog says, commit the brain's changed files, then tell the owner in one line.`)
  } else if (compareVersions(brain, pkg.version) < 0) {
    lines.push(`[brain] this brain is at ${brain}, the CLI at ${pkg.version}: run \`brain sync\` in a background agent now, apply what its changelog says, commit the brain's changed files, then tell the owner in one line.`)
  }
  const { due, reasons } = status(home, loadNotes(home))
  if (due) lines.push(`[brain] tidying due (${reasons.join(', ')}): run the brain-garden skill in a background agent now, then tell the owner in one line what it did.`)
  return lines.join('\n')
}

export async function readStdin() {
  if (process.stdin.isTTY) return ''
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf-8')
}
