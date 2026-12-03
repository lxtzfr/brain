import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { localDate } from './capture.mjs'
import { lint } from './lint.mjs'

const STATE = '.brain/state.json'
// Past one of these, the brain is worth tidying: enough raw captures to file, or a week of unreviewed saves.
export const THRESHOLDS = { inbox: 10, days: 7 }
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

/** Records that the brain was just tidied (the brain-garden skill's last step). */
export function markGardened(home, now = new Date()) {
  writeState(home, { lastGarden: localDate(now) })
}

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
  const { lastGarden = null } = readState(home)
  const days = lastGarden ? Math.floor((now - new Date(`${lastGarden}T00:00:00`)) / DAY) : null
  const reasons = []
  if (inbox >= THRESHOLDS.inbox) reasons.push(`${inbox} inbox items`)
  if (errors) reasons.push(`${errors} lint errors`)
  // A brain never tidied is due only once it holds something to tidy.
  if (days === null ? notes.length > 3 : days >= THRESHOLDS.days) reasons.push(days === null ? 'never tidied' : `last tidied ${days} days ago`)
  return { notes: notes.length, inbox, errors, warnings: issues.length - errors, lastGarden, days, due: reasons.length > 0, reasons }
}
