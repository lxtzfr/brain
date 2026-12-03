import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { frontmatter } from './frontmatter.mjs'

const pad = (n) => String(n).padStart(2, '0')
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Appends a raw capture to today's inbox note; returns its path. Filing it is an agent's job (brain-capture). */
export function capture(home, text, now = new Date()) {
  const line = text.replace(/\s*\n\s*/g, ' ').trim()
  if (!line) throw new Error('nothing to capture')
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
