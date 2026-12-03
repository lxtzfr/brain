import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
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
  const date = localDate(now)
  const rel = `notes/inbox/${date}.md`
  const file = join(home, rel)
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true })
    const head = frontmatter({ summary: `Raw captures of ${date}, to file into their notes`, type: 'inbox', updated: date })
    writeFileSync(file, `${head}# Inbox ${date}\n\n`, 'utf-8')
  }
  appendFileSync(file, `- ${pad(now.getHours())}:${pad(now.getMinutes())} ${line}\n`, 'utf-8')
  return rel
}
