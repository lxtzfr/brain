import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { cited, closest, extractPrompt, learn, mergePrompt, notesLanguage, pack, parseFacts, parseSince, pending } from '../lib/learn.mjs'
import { readLearnState, startLearning } from '../lib/learn-state.mjs'
import { loadNotes } from '../lib/notes.mjs'
import { isOwnerMessage, listSessions, readExchanges } from '../lib/transcripts.mjs'

process.env.BRAIN_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-learn-config-'))
process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'brain-learn-claude-'))
// A machine where learning started a day ago, before the sessions the tests write.
function freshCache({ started = true } = {}) {
  process.env.BRAIN_CACHE_DIR = mkdtempSync(join(tmpdir(), 'brain-learn-cache-'))
  if (started) startLearning(Date.now() - 86_400_000)
}

const NOW = new Date()
const at = (minutesAgo) => new Date(NOW - minutesAgo * 60_000).toISOString()
const owner = (text, minutesAgo, extra = {}) => ({ type: 'user', timestamp: at(minutesAgo), cwd: '/code/acme', origin: { kind: 'human' }, userType: 'external', message: { role: 'user', content: text }, ...extra })
const agent = (text, minutesAgo) => ({ type: 'assistant', timestamp: at(minutesAgo), message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'hidden' }, { type: 'text', text }] } })

// A Claude Code transcript as saved: the owner's messages among everything else the harness records as `user`.
const SESSION = [
  { type: 'queue-operation' },
  owner('Deploy the API please', 60),
  agent('I will commit and push to main now.', 59),
  { type: 'user', timestamp: at(58), message: { role: 'user', content: [{ type: 'tool_result', content: 'git push output, very long' }] } },
  { type: 'user', timestamp: at(58), isMeta: true, message: { role: 'user', content: [{ type: 'text', text: 'Base directory for this skill: ...' }] } },
  { type: 'user', timestamp: at(57), origin: { kind: 'task-notification' }, message: { role: 'user', content: '<task-notification>done</task-notification>' } },
  { type: 'user', timestamp: at(57), isCompactSummary: true, message: { role: 'user', content: 'This session is being continued...' } },
  { type: 'user', timestamp: at(57), userType: 'external', promptSource: 'sdk', message: { role: 'user', content: 'Task: a brief from another session' } },
  { type: 'user', timestamp: at(57), isSidechain: true, origin: { kind: 'human' }, message: { role: 'user', content: 'a subagent prompt' } },
  agent('Pushed.', 56),
  owner([{ type: 'text', text: '<ide_opened_file>The user opened x.ts</ide_opened_file>' }, { type: 'text', text: 'Never push without asking me: I review first' }], 55),
  agent('Understood, I will not push without asking.', 54),
]

function writeSession(id, events, project = 'C--code-acme') {
  const dir = join(process.env.CLAUDE_CONFIG_DIR, 'projects', project)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${id}.jsonl`)
  writeFileSync(file, events.map((e) => JSON.stringify(e)).join('\n') + '\n')
  return file
}

function brain() {
  const home = mkdtempSync(join(tmpdir(), 'brain-learn-'))
  const git = (...args) => execFileSync('git', args, { cwd: home, encoding: 'utf-8' })
  git('init', '-q')
  git('config', 'user.name', 'Me')
  git('config', 'user.email', 'me@example.com')
  mkdirSync(join(home, '.brain'))
  writeFileSync(join(home, '.brain', 'config.json'), JSON.stringify({ autoPush: false }))
  mkdirSync(join(home, 'me'))
  writeFileSync(join(home, 'me', 'work.md'), '---\nsummary: How I work\n---\n# Work\n\n- Agents write commit messages in English.\n- I deploy the acme API from the CI only, never by hand.\n')
  return { home, log: () => git('log', '--format=%s').trim().split('\n') }
}

// The review keeps every candidate as is, to check against its known line when it has one.
function keepAll(text) {
  const lines = text.split('\n')
  return lines.flatMap((line, i) => {
    const m = line.match(/^(F\d+) \[(\w+)(, low)?\] (.*)$/)
    if (!m) return []
    const [, id, kind, low, fact] = m
    return [{ ids: [id], kind, fact, confidence: low ? 'low' : 'high', check: (lines[i + 1] ?? '').trim().startsWith('known') }]
  })
}

/** A fake model: answers each extraction with `facts` for its first session tag, recording what it was sent. */
function fakeModel(facts, sent = [], review = keepAll) {
  return async (text, prompt) => {
    if (prompt === 'merge') return { text: JSON.stringify(review(text)), cost: 0.0005, tokens: { input: 50, output: 10 } }
    sent.push(text)
    const tags = [...text.matchAll(/### (S\d+)/g)].map((m) => m[1])
    const answer = tags.flatMap((s) => facts.map((f) => ({ s, ...f })))
    return { text: `Here you go:\n${JSON.stringify(answer)}`, cost: 0.001, tokens: { input: 100, output: 20 } }
  }
}

test('transcripts: only the owner\'s own messages, cleaned, with the agent text around them; tool output never', () => {
  writeSession('11111111-aaaa', SESSION)
  const session = listSessions(['claude']).find((s) => s.id === '11111111-aaaa')
  const { project, exchanges } = readExchanges(session)
  assert.equal(project, 'acme')
  assert.deepEqual(exchanges.map((e) => e.owner), ['Deploy the API please', 'Never push without asking me: I review first'])
  assert.equal(exchanges[0].after, 'I will commit and push to main now.')
  assert.equal(exchanges[1].before, 'Pushed.')
  assert.equal(exchanges[1].after, 'Understood, I will not push without asking.')
  const all = JSON.stringify(exchanges)
  for (const leak of ['git push output', 'Base directory', 'task-notification', 'continued', 'brief from another', 'subagent', 'ide_opened', 'hidden']) {
    assert.ok(!all.includes(leak), leak)
  }
  assert.deepEqual(readExchanges(session, Date.parse(at(58))).exchanges.map((e) => e.owner), ['Never push without asking me: I review first'])
  // Older transcripts, before `origin`: by shape.
  assert.equal(isOwnerMessage({ type: 'user', userType: 'external', message: { content: 'hello' } }), true)
  assert.equal(isOwnerMessage({ type: 'user', userType: 'external', message: { content: '<command-name>/clear</command-name>' } }), false)
})

test('learn: new facts to the learned inbox with their source; known, secret and uncertain ones handled; committed', async () => {
  freshCache()
  const { home, log } = brain()
  const file = writeSession('22222222-bbbb', SESSION)
  const sent = []
  const model = fakeModel(
    [
      { kind: 'correction', fact: 'Never push without asking the owner: they review first.', confidence: 'high' },
      { kind: 'preference', fact: 'Agents write commit messages in English.', confidence: 'high' },
      { kind: 'decision', fact: 'The acme API is deployed from the CI only, never by hand, since the outage.', confidence: 'high' },
      { kind: 'fact', fact: 'The staging token is ghp_abcdefghijklmnopqrstuvwxyz0123456789', confidence: 'high' },
      { kind: 'decision', scope: 'task', fact: 'The gripper of the acme arm is printed in PETG.', confidence: 'high' },
      { kind: 'habit', fact: 'Maybe prefers short replies in the evening.', confidence: 'low' },
      { kind: 'bogus', fact: 'too short' },
    ],
    sent,
  )
  const result = await learn(home, { model, sessions: listSessions(['claude']).filter((s) => s.file === file) })
  assert.equal(result.sessions, 1)
  assert.equal(result.calls, 2, 'one extraction, one review')
  assert.ok(sent[0].includes('[owner] Never push without asking me'))
  assert.ok(!sent[0].includes('git push output'))
  assert.deepEqual(result.facts.map((f) => f.status), ['duplicate', 'secret', 'task', 'new', 'new', 'new'])
  assert.ok(!JSON.stringify(result).includes('ghp_'), 'a secret never leaves learn()')
  const text = readFileSync(join(home, result.written), 'utf-8')
  assert.match(result.written, /^notes\/inbox\/\d{4}-\d{2}-\d{2}-learned\.md$/)
  assert.match(text, /type: inbox/)
  assert.match(text, /- \d\d:\d\d learned correction: Never push without asking the owner: they review first\. \(claude\/acme 22222222 \d{4}-\d{2}-\d{2}\)\n/)
  assert.match(text, /learned decision: The acme API is deployed .*; check me\/work\.md\n/)
  assert.match(text, /learned\? habit: Maybe prefers short replies/)
  assert.doesNotMatch(text, /commit messages in English|ghp_|PETG/)
  assert.deepEqual(log(), ['brain: learned 3 facts'])

  // Nothing new since: no call. The same facts found again later are known (the learned inbox counts).
  const again = await learn(home, { model, sessions: listSessions(['claude']).filter((s) => s.file === file) })
  assert.equal(again.calls, 0)
  appendFileSync(file, `${JSON.stringify(owner('Use pnpm, never npm', 1))}\n`)
  const grown = await learn(home, { model, sessions: listSessions(['claude']).filter((s) => s.file === file) })
  assert.equal(grown.exchanges, 1, 'only what the session gained')
  assert.ok(sent.at(-1).includes('Use pnpm') && !sent.at(-1).includes('Deploy the API'))
  assert.deepEqual(grown.facts.map((f) => f.status), ['duplicate', 'duplicate', 'duplicate', 'secret', 'task', 'duplicate'])
})

test('learn --dry-run writes nothing and keeps the cursor; a failed call is read again next time', async () => {
  freshCache()
  const { home } = brain()
  const file = writeSession('33333333-cccc', SESSION)
  const sessions = () => listSessions(['claude']).filter((s) => s.file === file)
  const facts = [{ kind: 'correction', fact: 'Never push without asking the owner first.', confidence: 'high' }]
  const dry = await learn(home, { model: fakeModel(facts), sessions: sessions(), dryRun: true })
  assert.equal(dry.facts[0].status, 'new')
  assert.equal(dry.written, null)
  assert.equal(existsSync(join(home, 'notes', 'inbox')), false)
  const failing = async () => ({ text: 'Sorry, I cannot help with that.', cost: 0, tokens: {} })
  const failed = await learn(home, { model: failing, sessions: sessions(), log: () => {} })
  assert.equal(failed.calls, 1)
  assert.equal(failed.failed, 1)
  const retried = await learn(home, { model: fakeModel(facts), sessions: sessions() })
  assert.equal(retried.calls, 2, 'neither the dry run nor the failed call moved the cursor')
  assert.equal(retried.facts[0].status, 'new')
})

test('the review merges rewordings into one fact with every source, drops what it judges known or a detail', async () => {
  freshCache()
  const { home } = brain()
  const one = writeSession('44444444-dddd', SESSION, 'C--code-one')
  const two = writeSession('55555555-eeee', SESSION, 'C--code-two')
  const facts = [
    { kind: 'preference', fact: 'The owner works on Windows 11 with PowerShell.', confidence: 'high' },
    { kind: 'habit', fact: 'The owner fixes typos in labels on Fridays.', confidence: 'high' },
  ]
  let reviewed = ''
  const review = (text) => {
    reviewed = text
    return [
      { ids: ['F1', 'F3'], kind: 'fact', fact: 'The owner works on Windows 11 (PowerShell).', confidence: 'high', check: false },
      { ids: ['F2'], kind: 'habit', scope: 'feature', fact: 'The owner fixes typos in labels on Fridays.', confidence: 'high' },
    ]
  }
  const sessions = listSessions(['claude']).filter((s) => s.file === one || s.file === two)
  const result = await learn(home, { model: fakeModel(facts, [], review), sessions, dryRun: true })
  assert.match(reviewed, /^F1 \[preference\] The owner works on Windows 11/m)
  assert.deepEqual(result.facts.map((f) => f.status).sort(), ['dropped', 'merged', 'new', 'task'], 'a detail the review scopes to one feature is dropped')
  const fresh = result.facts.find((f) => f.status === 'new')
  assert.equal(fresh.fact, 'The owner works on Windows 11 (PowerShell).')
  assert.match(fresh.source, /^claude\/acme (44444444|55555555) [\d-]+, \+1$/)
})

test('pack: calls of at most a chunk, the budget across them, a session cut keeps its cursor at what was sent', () => {
  const ex = (n, minutesAgo) => ({ at: Date.parse(at(minutesAgo)), owner: 'x'.repeat(n), before: '', after: '' })
  const a = { file: 'a', project: 'a', after: 0, exchanges: [ex(100, 30), ex(100, 20)] }
  const b = { file: 'b', project: 'b', after: 0, exchanges: [ex(100, 10), ex(100, 5)] }
  const c = { file: 'c', project: 'c', after: 0, exchanges: [ex(100, 1)] }
  const { calls, progress, used } = pack([a, b, c], 330, 250)
  assert.equal(calls.length, 2)
  assert.ok(calls.every((call) => call.text.length < 300))
  assert.ok(used <= 330)
  assert.deepEqual(progress.get('a'), { last: a.exchanges[1].at, whole: true })
  assert.deepEqual(progress.get('b'), { last: b.exchanges[0].at, whole: false })
  assert.equal(progress.has('c'), false)
  assert.match(calls[0].text, /^### S1 project=a date=/)
  assert.equal(Object.values(calls[1].tags)[0], b)
})

test('pending: new and grown sessions, newest first, never before learning started; --since rereads', () => {
  const now = Date.now()
  const day = 86_400_000
  const sessions = [
    { file: 'old', size: 10, mtime: now - 30 * day },
    { file: 'seen', size: 10, mtime: now - day },
    { file: 'grown', size: 20, mtime: now - 2 * day },
  ]
  assert.deepEqual(pending(sessions, { files: {} }, { now }), [], 'no backlog: a machine that never learned starts now')
  const started = { startedAt: new Date(now - 3 * day).toISOString(), files: {} }
  assert.deepEqual(pending(sessions, started, { now }).map((s) => s.file), ['seen', 'grown'])
  const state = { ...started, ranAt: 'x', files: { seen: { size: 10, last: now - day }, grown: { size: 10, last: now - 4 * day } } }
  assert.deepEqual(pending(sessions, state, { now }).map((s) => [s.file, s.after]), [['grown', now - 3 * day]])
  assert.deepEqual(pending(sessions, state, { now, since: now - 40 * day }).map((s) => s.file), ['seen', 'grown', 'old'])
})

test('learn starts when first run: earlier sessions wait for --since; the start is kept across runs', async () => {
  freshCache({ started: false })
  const { home } = brain()
  const file = writeSession('66666666-ffff', SESSION)
  const sessions = () => listSessions(['claude']).filter((s) => s.file === file)
  const facts = [{ kind: 'correction', fact: 'Never push without asking the owner first.', confidence: 'high' }]
  const first = await learn(home, { model: fakeModel(facts), sessions: sessions(), dryRun: true })
  assert.equal(first.calls, 0)
  assert.equal(readLearnState().startedAt, undefined, 'a dry run records nothing')
  const run = await learn(home, { model: fakeModel(facts), sessions: sessions() })
  assert.equal(run.calls, 0)
  const { startedAt } = readLearnState()
  assert.ok(startedAt)
  const since = await learn(home, { model: fakeModel(facts), sessions: sessions(), since: Date.now() - 86_400_000, dryRun: true })
  assert.equal(since.calls, 2)
  await learn(home, { model: fakeModel(facts), sessions: sessions() })
  assert.equal(readLearnState().startedAt, startedAt)
})

test("learned facts are written in the notes' language: config, else a vote per note, else the owner's messages", () => {
  const { home } = brain()
  const note = (text, rel = 'x.md') => ({ rel, body: text })
  const fr = note('Le daemon tourne sur la machine et les notes sont dans le dossier.')
  const en = note('The daemon runs on the machine and the notes are in the folder.')
  assert.equal(notesLanguage(home, [fr, fr, en]), 'French')
  assert.equal(notesLanguage(home, [fr, en, note('The long template.', 'sources.md')], ['Fais-le pour la suite']), 'French')
  assert.equal(notesLanguage(home, [], []), 'English')
  writeFileSync(join(home, '.brain', 'config.json'), JSON.stringify({ language: 'German' }))
  assert.equal(notesLanguage(home, [fr]), 'German')
  assert.match(extractPrompt('French'), /Write every fact in French/)
  assert.match(extractPrompt('French'), /called "le propriétaire"/)
  assert.match(mergePrompt('French'), /in French .*translating/)
})

test('parseFacts and parseSince', () => {
  assert.deepEqual(parseFacts('[]'), [])
  assert.deepEqual(parseFacts('```json\n[{"s":"S1","kind":"odd","fact":"  A fact long enough  "}]\n```'), [
    { s: 'S1', ids: [], check: false, kind: 'fact', scope: null, fact: 'A fact long enough', confidence: 'high' },
  ])
  assert.equal(parseFacts('[{"scope":"task","fact":"The gripper is printed in PETG."}]')[0].scope, 'task')
  assert.throws(() => parseFacts('no facts here'))
  const now = Date.parse('2026-12-10T12:00:00Z')
  assert.equal(parseSince('7d', now), now - 7 * 86_400_000)
  assert.equal(parseSince('2026-12-01'), new Date('2026-12-01T00:00:00').getTime())
  assert.equal(parseSince(undefined), null)
  assert.throws(() => parseSince('last week'), /--since/)
})

test("closest: the note line holding most of a fact's rare words; a note is cited only when close enough", () => {
  const { home } = brain()
  mkdirSync(join(home, 'projects', 'acme'), { recursive: true })
  mkdirSync(join(home, 'projects', 'porlocal'), { recursive: true })
  writeFileSync(join(home, 'projects', 'acme', 'README.md'), '# acme\n\nThe acme API, deployed by the CI.\n')
  writeFileSync(join(home, 'projects', 'acme', 'releases.md'), '# Releases\n\nEvery commit bumps the SemVer version and its changelog.\n')
  writeFileSync(join(home, 'projects', 'porlocal', 'local-domains.md'), '# Local domains\n\nThe owner wants local domains for every project, versioned in git.\n')
  const notes = loadNotes(home)
  assert.equal(closest(notes, 'Agents write the commit messages in English').score, 1)
  assert.equal(cited(closest(notes, 'Agents write the commit messages in English')), 'me/work.md')
  assert.equal(cited(closest(notes, 'The owner likes hiking in the Alps')), null)
  assert.equal(closest(notes, 'Hiking in the Alps on weekends', ['Hiking in the Alps on weekends']).score, 1)
  assert.equal(cited(closest(notes, 'Hiking in the Alps on weekends', ['Hiking in the Alps on weekends'])), null, 'never an inbox line')
  // Shared common words ("owner", "project", "version") never make a note the one to compare with.
  assert.equal(cited(closest(notes, 'The owner publishes every library on npm with a SemVer tag')), null)
  assert.equal(cited(closest(notes, 'In acme, the owner bumps the SemVer version with each commit')), 'projects/acme/releases.md')
  const other = closest(notes, 'In acme the owner wants local domains for every project')
  assert.notEqual(other.rel, 'projects/porlocal/local-domains.md', "a fact naming a project never cites another project's note")
})
