import { pull } from './backup.mjs'
import { findHome, readManifest } from './home.mjs'
import { loadNotes } from './notes.mjs'
import { isDevClone, pkg } from './package.mjs'
import { status, takeUnreadReport } from './status.mjs'
import { checkForUpdate, compareVersions } from './version.mjs'

/**
 * Claude Code's SessionStart hook: a line per chore due (update, sync, tidying), nothing otherwise, so the session's
 * agent does them in the background without the owner having to remember them.
 */
export async function sessionHint(input, { checkUpdate = !isDevClone() } = {}) {
  const home = findHome(input.cwd || process.cwd())
  // A scheduled job's own agent (BRAIN_JOB, set by the daemon) is the chore: no chores to add to it.
  if (!home || process.env.BRAIN_JOB) return ''
  const lines = []
  // What another machine pushed comes first, so the session starts from the latest notes.
  const pulled = pull(home)
  if (pulled.conflict) lines.push('[brain] `git pull --rebase` hit a conflict (a note changed here and on another machine; nothing was changed): resolve it in a background agent now, keeping both versions\' facts, then tell the owner in one line.')
  // A developer's clone is updated with git: only a published install asks the repository.
  const update = checkUpdate ? await checkForUpdate() : { available: false }
  const { brain } = readManifest(home)
  if (update.available) {
    lines.push(`[brain] update available (${update.current} -> ${update.latest}): run \`brain update --commit\` in a background agent now, apply what its changelog says, then tell the owner in one line.`)
  } else if (compareVersions(brain, pkg.version) < 0) {
    lines.push(`[brain] this brain is at ${brain}, the CLI at ${pkg.version}: run \`brain sync --commit\` in a background agent now, apply what its changelog says, then tell the owner in one line.`)
  }
  const report = takeUnreadReport(home)
  if (report) lines.push(`[brain] the scheduled tidying left a report (${report}): read it, then tell the owner in a few lines what it did and ask its questions.`)
  const { due, reasons } = status(home, loadNotes(home))
  if (due) lines.push(`[brain] tidying due (${reasons.join(', ')}): run the brain-garden skill in a background agent now, then tell the owner in one line what it did.`)
  return lines.join('\n')
}
