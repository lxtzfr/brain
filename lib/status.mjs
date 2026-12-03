import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { localDate } from './capture.mjs'
import { readFeedback } from './feedback.mjs'
import { changedSince } from './history.mjs'
import { lint } from './lint.mjs'

const STATE = '.brain/state.json'
// Past one of these, the brain is worth tidying: enough raw captures to file, a week of unreviewed saves, or a month
// (old notes to reread, projects to archive). A week with nothing saved is not worth an agent's tokens.
export const THRESHOLDS = { inbox: 10, days: 7, reviewDays: 30 }
const DAY = 24 * 60 * 60 * 1000

export function readState(home) {
  const file = join(home, STATE)
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {}
}

/** Merges `patch` into .brain/state.json (committed: every machine sees it); an undefined value removes the key. */
export function writeState(home, patch) {
  const state = JSON.parse(JSON.stringify({ ...readState(home), ...patch }))
  mkdirSync(join(home, '.brain'), { recursive: true })
  writeFileSync(join(home, STATE), `${JSON.stringify(state, null, 2)}\n`, 'utf-8')
}

/** Since when the last tidying's saves count as reviewed (a git date), or null when the brain was never tidied. */
export const gardenSince = (state) => state.gardenedAt ?? (state.lastGarden ? `${state.lastGarden} 00:00` : null)

// The scheduled tidying's reports: what it did and the questions it left, for the next session to relay.
export const REPORTS = '.brain/reports'

export function writeReport(home, text, now = new Date()) {
  const rel = `${REPORTS}/garden-${localDate(now)}.md`
  mkdirSync(join(home, REPORTS), { recursive: true })
  writeFileSync(join(home, rel), `${text.trim()}\n`, 'utf-8')
  return rel
}

/** The newest report, or null: { rel, text }. */
export function latestReport(home) {
  const dir = join(home, REPORTS)
  const name = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).sort().at(-1) : null
  return name ? { rel: `${REPORTS}/${name}`, text: readFileSync(join(dir, name), 'utf-8') } : null
}

/** The newest report no session has relayed yet, marked relayed; null when there is none. */
export function takeUnreadReport(home) {
  const report = latestReport(home)
  if (!report || readState(home).reportSeen === report.rel) return null
  writeState(home, { reportSeen: report.rel })
  return report.rel
}

/** What needs tidying: inbox items, lint problems, days since the last garden, and whether that is due. */
export function status(home, notes, now = new Date()) {
  const inbox = notes
    .filter((n) => n.rel.startsWith('notes/inbox/'))
    .reduce((count, n) => count + n.body.split('\n').filter((l) => /^\s*- /.test(l)).length, 0)
  const issues = lint(home, notes)
  const errors = issues.filter((i) => i.level === 'error').length
  const state = readState(home)
  const { lastGarden = null } = state
  const days = lastGarden ? Math.floor((now - new Date(`${lastGarden}T00:00:00`)) / DAY) : null
  const known = new Set(notes.filter((n) => !n.rel.startsWith('notes/inbox/')).map((n) => n.rel))
  const since = gardenSince(state)
  const changed = since ? changedSince(home, since).filter((rel) => known.has(rel)).length : 0
  const feedback = readFeedback(home).length
  const reasons = []
  if (inbox >= THRESHOLDS.inbox) reasons.push(`${inbox} inbox items`)
  if (errors) reasons.push(`${errors} lint errors`)
  // A brain never tidied is due only once it holds something to tidy.
  if (days === null) {
    if (notes.length > 3) reasons.push('never tidied')
  } else if (days >= THRESHOLDS.reviewDays || (days >= THRESHOLDS.days && changed + inbox + feedback > 0)) {
    reasons.push(`last tidied ${days} days ago`)
  }
  return { notes: notes.length, inbox, errors, warnings: issues.length - errors, changed, feedback, lastGarden, days, due: reasons.length > 0, reasons }
}
