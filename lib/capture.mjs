import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pushInBackground, readConfig } from './backup.mjs'
import { commitPaths } from './commit.mjs'
import { BrainError } from './errors.mjs'
import { frontmatter } from './frontmatter.mjs'
import { findSecrets } from './secrets.mjs'

const pad = (n) => String(n).padStart(2, '0')
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Appends a raw capture to today's inbox note; returns its path. Filing it is an agent's job (brain-capture). */
export function capture(home, text, now = new Date()) {
  const line = text.replace(/\s*\n\s*/g, ' ').trim()
  if (!line) throw new BrainError('nothing to capture')
  const secret = findSecrets(line)[0]
  if (secret) throw new BrainError(`not captured: it holds a possible ${secret.kind} (${secret.preview}). Name the vault item instead.`)
  return appendInbox(home, [line], { now })
}

/**
 * Appends lines (already checked for secrets) to today's inbox note `notes/inbox/<date><suffix>.md`, each timed;
 * returns its path. `suffix`: a note of its own for one producer (`-learned`).
 */
export function appendInbox(home, lines, { now = new Date(), suffix = '', what = 'Raw captures' } = {}) {
  const date = localDate(now)
  const rel = `notes/inbox/${date}${suffix}.md`
  const file = join(home, rel)
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true })
    const head = frontmatter({ summary: `${what} of ${date}, to file into their notes`, type: 'inbox', updated: date })
    writeFileSync(file, `${head}# Inbox ${date}${suffix}\n\n`, 'utf-8')
  }
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`
  appendFileSync(file, lines.map((line) => `- ${time} ${line}\n`).join(''), 'utf-8')
  return rel
}

/**
 * Captures, then commits the inbox note and pushes it in the background: a capture from another project or the web
 * viewer has no agent session (and its autosave) behind it. Returns { rel, warning } (warning: not committed, why).
 */
export function captureAndSave(home, text) {
  const rel = capture(home, text)
  if (!readConfig(home).autoSave) return { rel, warning: null }
  try {
    if (commitPaths(home, [rel], `brain: capture in ${rel}`)) pushInBackground(home)
    return { rel, warning: null }
  } catch (error) {
    return { rel, warning: `captured in ${rel}, not committed: ${error.stderr?.toString().trim() || error.message}` }
  }
}
