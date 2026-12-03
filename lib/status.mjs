import { existsSync, readFileSync, writeFileSync } from 'node:fs'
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

/** Records that the brain was just tidied (the brain-garden skill's last step). */
export function markGardened(home, now = new Date()) {
  const state = { ...readState(home), lastGarden: localDate(now) }
  writeFileSync(join(home, STATE), `${JSON.stringify(state, null, 2)}\n`, 'utf-8')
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
