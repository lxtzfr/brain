import { enclosingHome, findHome } from './home.mjs'
import { ownerSignal } from './signal.mjs'
import { readStdin } from './stdin.mjs'

// Learning live: on every prompt of every session, a hint when the owner's message looks durable. It runs on each
// prompt, so this module and its imports stay small (no notes, no git, no daemon kit): `bin/brain.mjs` loads only it.

const KINDS = { correction: 'a correction', rule: 'a rule to follow', preference: 'a preference' }

/**
 * One line when the owner's message looks like a correction, a rule or a preference (`ownerSignal`: words only, no
 * model): the agent, which has the whole exchange, judges whether it lasts beyond the task and saves it right away.
 */
export function learnHint(prompt, { inBrain }) {
  const kind = ownerSignal(prompt)
  if (!kind) return ''
  const how = inBrain ? 'brain-capture skill: the right note, dated, with the why' : '`brain` skill: `brain capture "<project>: <what>, because <why>"`'
  return `[brain] this message looks like ${KINDS[kind]}: if it holds something durable (how the owner wants things done, beyond this task) that no rule or note records yet, save it in the brain now, without asking (${how}), and say so in one line.`
}

/**
 * The user-level prompt hook (every project): the learning hint only. Silent in the brain (its own hook gives it), where
 * no brain exists, and for a scheduled job's agent (BRAIN_JOB: not the owner talking).
 */
export function userPromptHint(input) {
  const prompt = String(input.prompt ?? '').trim()
  if (!prompt || process.env.BRAIN_JOB) return ''
  const cwd = input.cwd || process.cwd()
  if (enclosingHome(cwd) || !findHome(cwd)) return ''
  return learnHint(prompt, { inBrain: false })
}

/** `brain hook prompt --user`: the hint on stdout for Claude Code; any failure prints nothing (never break a session). */
export async function runUserPromptHook() {
  try {
    const text = userPromptHint(JSON.parse((await readStdin()) || '{}'))
    if (text) console.log(text)
  } catch {}
}
