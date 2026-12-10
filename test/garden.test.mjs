import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { addFeedback, feedbackRepo, issueTitle, readFeedback, sendFeedback } from '../lib/feedback.mjs'
import { formatPlan, gardenPlan, markGardened, planHasWork } from '../lib/garden.mjs'
import { loadNotes } from '../lib/notes.mjs'
import { readState } from '../lib/status.mjs'

const NOW = new Date('2026-12-03T12:00:00Z')
const daysAgo = (d) => new Date(NOW - d * 86_400_000)

function brain() {
  const home = mkdtempSync(join(tmpdir(), 'brain-garden-'))
  execFileSync('git', ['init', '-q'], { cwd: home })
  return home
}

/** Writes a note and commits it as of `date`. */
function commit(home, rel, text, date, message = `save ${rel}`) {
  mkdirSync(dirname(join(home, rel)), { recursive: true })
  writeFileSync(join(home, rel), text)
  const env = { ...process.env, GIT_AUTHOR_DATE: date.toISOString(), GIT_COMMITTER_DATE: date.toISOString() }
  execFileSync('git', ['add', rel], { cwd: home })
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', message], { cwd: home, env })
}

const project = (status) => `---\nsummary: a project\nstatus: ${status}\n---\n# P\n`
const note = '---\nsummary: a note\n---\n# N\n'

test('plan: archive, ask, reread the oldest in turn, review what was saved since the last tidying', () => {
  const home = brain()
  commit(home, 'projects/old/README.md', project('active'), daysAgo(200))
  commit(home, 'projects/done/README.md', project('done'), daysAgo(300))
  commit(home, 'projects/quiet/README.md', project('active'), daysAgo(100))
  for (let i = 0; i < 7; i++) commit(home, `notes/n${i}.md`, note, daysAgo(70 + i))
  markGardened(home, loadNotes(home), daysAgo(5))
  commit(home, 'notes/fresh.md', note, daysAgo(2))
  commit(home, 'notes/n0.md', `${note}tidied\n`, daysAgo(1), 'garden: merged')

  const plan = gardenPlan(home, loadNotes(home), NOW)
  assert.deepEqual(plan.archive, ['projects/old/README.md'])
  assert.deepEqual(plan.stale, ['projects/quiet/README.md'])
  assert.deepEqual(plan.changed, ['notes/fresh.md'])
  assert.deepEqual(plan.review, ['notes/n6.md', 'notes/n5.md', 'notes/n4.md', 'notes/n3.md', 'notes/n2.md'])
  assert.ok(planHasWork(plan))
  assert.match(formatPlan(home, plan), /Projects with no change in 180 days: set status: archived \(1\):\n {2}projects\/old\/README\.md/)

  markGardened(home, loadNotes(home), NOW)
  assert.equal(readState(home).reviewing, undefined)
  assert.deepEqual(gardenPlan(home, loadNotes(home), NOW).review, ['notes/n1.md'])
})

test('plan: a project README holding dated decisions is to split into subject notes', () => {
  const home = brain()
  commit(home, 'projects/acme/README.md', `${project('active')}\n## Decisions\n\n- 2026-11-02: deploy on Fridays, because QA\n`, daysAgo(3))
  commit(home, 'projects/beta/README.md', `${project('active')}\n## Subjects\n\n- [[deploy]]: when we ship\n`, daysAgo(3))
  commit(home, 'projects/beta/deploy.md', `${note}\n- 2026-11-02: deploy on Fridays\n`, daysAgo(3))
  markGardened(home, loadNotes(home), daysAgo(1))
  const plan = gardenPlan(home, loadNotes(home), NOW)
  assert.deepEqual(plan.hubs, ['projects/acme/README.md'])
  assert.ok(planHasWork(plan))
  assert.match(formatPlan(home, plan), /Project READMEs holding decisions: .+ \(1\):\n {2}projects\/acme\/README\.md/)
})

test('plan: notes in another language than the brain\'s, a few per run, untouched longest first', () => {
  const home = brain()
  const en = `${note}\nThe deploy runs from the CI only, and it is the owner who reviews it. This is for the API in \`le code\`.\n`
  const fr = `${note}\nLe déploiement est fait par la CI pour les tests et la prod, avec une revue dans la journée.\n`
  for (let i = 0; i < 4; i++) commit(home, `notes/en${i}.md`, en, daysAgo(10 + i))
  commit(home, 'notes/fr.md', fr, daysAgo(30))
  commit(home, 'notes/short.md', `${note}\nThe API.\n`, daysAgo(30))
  commit(home, 'notes/mixed.md', `${note}\n${en}\n${fr}\n`, daysAgo(30))
  commit(home, 'notes/inbox/x.md', en, daysAgo(30))
  markGardened(home, loadNotes(home), daysAgo(1))
  assert.deepEqual(gardenPlan(home, loadNotes(home), NOW).translate, [], 'no language set: nothing to translate')

  mkdirSync(join(home, '.brain'), { recursive: true })
  writeFileSync(join(home, '.brain', 'config.json'), JSON.stringify({ language: 'French' }))
  const plan = gardenPlan(home, loadNotes(home), NOW)
  assert.deepEqual(plan.translate.map((t) => t.rel), ['notes/en3.md', 'notes/en2.md', 'notes/en1.md'])
  assert.deepEqual(plan.translate[0], { rel: 'notes/en3.md', from: 'English', to: 'French' })
  assert.ok(planHasWork(plan))
  assert.match(formatPlan(home, plan), /Not in French: translate into it, .+ \(3\):\n {2}notes\/en3\.md \(English\)/)
})

test('plan: nothing to do in a tidy brain, and the agent is told so', () => {
  const home = brain()
  commit(home, 'notes/a.md', note, daysAgo(3))
  markGardened(home, loadNotes(home), daysAgo(1))
  const plan = gardenPlan(home, loadNotes(home), NOW)
  assert.equal(planHasWork(plan), false)
  assert.equal(formatPlan(home, plan), 'Nothing to tidy: run `brain garden --done`.')
})

test('feedback: queued once, never a secret, sent as issues with gh, failures kept', () => {
  const home = brain()
  assert.equal(addFeedback(home, 'brain lint: flags a date in a code block as broken. A code block should be skipped.', NOW), 1)
  assert.equal(addFeedback(home, 'brain lint: flags a date in a code block as broken. A code block should be skipped.', NOW), 1)
  assert.throws(() => addFeedback(home, 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789'), /possible/)
  addFeedback(home, 'brain search: misses plurals', NOW)
  addFeedback(home, 'already reported', NOW)
  assert.equal(issueTitle(readFeedback(home)[0].text), 'brain lint: flags a date in a code block as broken')
  assert.equal(feedbackRepo(), 'lxtzfr/brain')

  const created = []
  const gh = (args) => {
    if (args[1] === 'list') return JSON.stringify(args.includes('already reported in:title') ? [{ title: 'already reported' }] : [])
    if (args.includes('brain search: misses plurals')) throw Object.assign(new Error('x'), { stderr: 'HTTP 401' })
    created.push(args)
    return 'https://github.com/lxtzfr/brain/issues/42'
  }
  const results = sendFeedback(home, { gh })
  assert.deepEqual(results.map((r) => r.url ?? r.skipped ?? r.error), ['https://github.com/lxtzfr/brain/issues/42', 'HTTP 401', 'an open issue has this title'])
  assert.equal(created[0][3], 'lxtzfr/brain')
  assert.deepEqual(readFeedback(home).map((i) => i.text), ['brain search: misses plurals'])
})
