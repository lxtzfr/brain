import { readConfig } from './backup.mjs'
import { localDate } from './capture.mjs'
import { readFeedback } from './feedback.mjs'
import { changedSince, lastChanges } from './history.mjs'
import { lint } from './lint.mjs'
import { gardenSince, readState, writeState } from './status.mjs'
import { noteLanguage } from './text.mjs'

// The tidying's work, found by the CLI so the agent reads only the notes that need it: what it costs is what it reads.
export const LIMITS = { review: 5, translate: 3, reviewAfterDays: 60, staleDays: 90, archiveDays: 180, longLines: 80 }
const DAY = 24 * 60 * 60 * 1000
const CLOSED = new Set(['archived', 'done'])
const isInbox = (rel) => rel.startsWith('notes/inbox/')
const isProject = (rel) => /^projects\/[^/]+\/README\.md$/.test(rel)
// A dated decision line (`- 2026-12-04: ...`): a project's README is its hub, its decisions belong in subject notes.
const DECISION = /^\s*[-*]\s+\d{4}-\d{2}-\d{2}\b/m

/**
 * The tidying's work list: inbox files, notes saved since the last tidying, lint issues, notes too long, project
 * READMEs holding decisions (to move into subject notes), projects to
 * archive (no change in 180 days) or to ask about (active, none in 90), the notes longest unread (reviewed in turn),
 * notes in another language than the brain's (`language` in `.brain/config.json`; a few per run, the ones untouched
 * longest first), and how many feedback items wait.
 */
export function gardenPlan(home, notes, now = new Date()) {
  const state = readState(home)
  const changes = lastChanges(home)
  const known = new Set(notes.map((n) => n.rel))
  // A note never committed is new: it is as fresh as now.
  const age = (rel) => (now - (changes.get(rel) ?? now.getTime())) / DAY
  const since = gardenSince(state)
  const projects = notes.filter((n) => isProject(n.rel) && !CLOSED.has(String(n.data?.status ?? '')))
  const archive = projects.filter((n) => age(n.rel) >= LIMITS.archiveDays).map((n) => n.rel)
  const stale = projects.filter((n) => n.data?.status === 'active' && age(n.rel) >= LIMITS.staleDays && !archive.includes(n.rel)).map((n) => n.rel)
  // Closed projects and those already in the plan need no rereading.
  const skip = new Set([...archive, ...stale, ...notes.filter((n) => CLOSED.has(String(n.data?.status ?? ''))).map((n) => n.rel)])
  const reviewed = state.reviewed ?? {}
  const lastLook = (rel) => Math.max(changes.get(rel) ?? now.getTime(), reviewed[rel] ? Date.parse(reviewed[rel]) : 0)
  return {
    inbox: notes.filter((n) => isInbox(n.rel)).map((n) => n.rel),
    changed: since ? changedSince(home, since).filter((rel) => known.has(rel) && !isInbox(rel)) : [],
    issues: lint(home, notes).sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1)),
    long: notes.filter((n) => !isInbox(n.rel) && n.text.split('\n').length > LIMITS.longLines).map((n) => n.rel),
    hubs: projects.filter((n) => DECISION.test(n.body)).map((n) => n.rel),
    archive,
    stale,
    review: notes
      .filter((n) => !isInbox(n.rel) && !skip.has(n.rel) && now - lastLook(n.rel) >= LIMITS.reviewAfterDays * DAY)
      .sort((a, b) => lastLook(a.rel) - lastLook(b.rel))
      .slice(0, LIMITS.review)
      .map((n) => n.rel),
    translate: toTranslate(notes, readConfig(home).language, (rel) => changes.get(rel) ?? now.getTime()),
    feedback: readFeedback(home).length,
  }
}

// Only when the owner set the language: a brain with no `language` may be bilingual on purpose.
function toTranslate(notes, language, changedAt) {
  if (!language) return []
  return notes
    .filter((n) => !isInbox(n.rel))
    .map((n) => ({ rel: n.rel, from: noteLanguage(n.body) }))
    .filter((n) => n.from && n.from !== language)
    .sort((a, b) => changedAt(a.rel) - changedAt(b.rel))
    .slice(0, LIMITS.translate)
    .map((n) => ({ ...n, to: language }))
}

/** Whether a plan holds anything for an agent to do (lint warnings alone wait for a run with real work). */
export const planHasWork = (p) =>
  p.inbox.length + p.changed.length + p.long.length + p.hubs.length + p.archive.length + p.stale.length + p.review.length + p.translate.length + p.feedback > 0 ||
  p.issues.some((i) => i.level === 'error')

/** The plan as the agent reads it; remembers which notes it hands out for review (`brain garden --done` marks them). */
export function formatPlan(home, plan) {
  writeState(home, { reviewing: plan.review })
  if (!planHasWork(plan)) return 'Nothing to tidy: run `brain garden --done`.'
  const list = (items) => items.map((i) => `  ${i}`).join('\n')
  const sections = [
    [plan.inbox, 'Inbox: file each item into its note, then empty these files'],
    [plan.changed, 'Saved since the last tidying: keep what is durable, fix or remove the rest'],
    [plan.issues.map((i) => `${i.rel}: ${i.level === 'error' ? 'ERROR ' : ''}${i.message}`), 'Lint'],
    [plan.long, `Over ${LIMITS.longLines} lines: split by subject`],
    [plan.hubs, 'Project READMEs holding decisions: move each subject (its state, its dated decisions) to projects/<slug>/<subject>.md, linked from the README'],
    [plan.archive, `Projects with no change in ${LIMITS.archiveDays} days: set status: archived`],
    [plan.stale, `Active projects with no change in ${LIMITS.staleDays} days: ask the owner`],
    [plan.review, 'Oldest unread notes: still true? Remove what is outdated, delete a note wholly obsolete'],
    [
      plan.translate.map((t) => `${t.rel} (${t.from})`),
      `Not in ${plan.translate[0]?.to}: translate into it, same meaning; keep the file name, frontmatter keys, [[links]], code, commands, paths and \`key:\` field names as they are`,
    ],
  ]
  const out = ['Tidying plan: read only the notes named here.']
  for (const [items, title] of sections) if (items.length) out.push(`${title} (${items.length}):\n${list(items)}`)
  if (plan.feedback) out.push(`Feedback for the brain's maintainers: ${plan.feedback} items (\`brain feedback --list\`)`)
  return out.join('\n\n')
}

/** Records the tidying: its time, and the notes the plan handed out as reviewed (notes gone are forgotten). */
export function markGardened(home, notes, now = new Date()) {
  const state = readState(home)
  const known = new Set(notes.map((n) => n.rel))
  const reviewed = Object.fromEntries(Object.entries(state.reviewed ?? {}).filter(([rel]) => known.has(rel)))
  for (const rel of state.reviewing ?? []) if (known.has(rel)) reviewed[rel] = localDate(now)
  writeState(home, { lastGarden: localDate(now), gardenedAt: now.toISOString(), reviewed, reviewing: undefined })
}
