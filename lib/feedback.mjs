import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { localDate } from './capture.mjs'
import { BrainError } from './errors.mjs'
import { pkg } from './package.mjs'
import { run } from './proc.mjs'
import { findSecrets } from './secrets.mjs'
import { lf } from './text.mjs'

// What got in the way of the brain itself (its CLI, skills, rules), queued until the owner agrees to send it to the
// repository the CLI comes from, as issues: the loop that improves the product from its use.
export const FEEDBACK = '.brain/feedback.md'
const HEAD = '# Feedback for the brain\n\nQueued by `brain feedback`, sent as issues by `brain feedback --send` once the owner agrees.\n\n'

/** The queued items: [{ date, text }]. */
export function readFeedback(home) {
  const file = join(home, FEEDBACK)
  if (!existsSync(file)) return []
  return lf(readFileSync(file, 'utf-8'))
    .split('\n')
    .map((line) => line.match(/^- (\d{4}-\d{2}-\d{2}) (.+)$/))
    .filter(Boolean)
    .map(([, date, text]) => ({ date, text }))
}

function writeFeedback(home, items) {
  mkdirSync(join(home, '.brain'), { recursive: true })
  writeFileSync(join(home, FEEDBACK), HEAD + items.map((i) => `- ${i.date} ${i.text}\n`).join(''), 'utf-8')
}

/** Queues one item; refuses a secret, and a repeat of a queued item. Returns the queue's length. */
export function addFeedback(home, text, now = new Date()) {
  const line = text.replace(/\s*\n\s*/g, ' ').trim()
  if (!line) throw new BrainError('usage: brain feedback "<what got in the way, what would have helped>"')
  const secret = findSecrets(line)[0]
  if (secret) throw new BrainError(`not queued: it holds a possible ${secret.kind} (${secret.preview})`)
  const items = readFeedback(home)
  if (!items.some((i) => i.text === line)) items.push({ date: localDate(now), text: line })
  writeFeedback(home, items)
  return items.length
}

/** `owner/name` of the CLI's GitHub repository. */
export const feedbackRepo = () => String(pkg.repository?.url ?? pkg.repository).replace(/^github:|^.*github\.com[/:]|\.git$/g, '')

/** An issue title from an item: its first sentence, at most 80 characters. */
export const issueTitle = (text) => {
  const first = text.split(/(?<=[.!?])\s/)[0].replace(/[.!]$/, '')
  return first.length > 80 ? `${first.slice(0, 77)}...` : first
}

/**
 * Sends every queued item as an issue of the CLI's repository with `gh` (the owner's login), skipping one whose title
 * an open issue already has; the queue keeps what failed. Returns [{ text, url | skipped | error }].
 */
export function sendFeedback(home, { gh = (args) => run('gh', args, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() } = {}) {
  const repo = feedbackRepo()
  const left = []
  const results = readFeedback(home).map((item) => {
    const title = issueTitle(item.text)
    try {
      const open = JSON.parse(gh(['issue', 'list', '-R', repo, '--state', 'open', '--search', `${title} in:title`, '--json', 'title']))
      if (open.some((i) => i.title === title)) return { text: item.text, skipped: 'an open issue has this title' }
      const body = `${item.text}\n\nSent by \`brain feedback\` (brain ${pkg.version}, noted ${item.date}).`
      return { text: item.text, url: gh(['issue', 'create', '-R', repo, '--title', title, '--body', body]) }
    } catch (error) {
      left.push(item)
      return { text: item.text, error: `${error.stderr ?? error.message}`.trim().split('\n')[0] }
    }
  })
  writeFeedback(home, left)
  return results
}
