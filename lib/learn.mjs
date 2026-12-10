import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { oneShotAgent } from './agents.mjs'
import { pushInBackground, readConfig } from './backup.mjs'
import { appendInbox, localDate } from './capture.mjs'
import { commitPaths } from './commit.mjs'
import { BrainError } from './errors.mjs'
import { cacheDir } from './cache.mjs'
import { readLearnState, writeLearnState } from './learn-state.mjs'
import { loadNotes } from './notes.mjs'
import { runToEnd } from './proc.mjs'
import { search } from './search.mjs'
import { findSecrets } from './secrets.mjs'
import { languageOf, normalize, stem, tokenize } from './text.mjs'
import { listSessions, readExchanges } from './transcripts.mjs'

// Characters per model call: big enough that the fixed overhead (~900 tokens) is small, small enough for one answer.
const CHUNK = 40_000
const PARALLEL = 3
const DAY = 24 * 60 * 60 * 1000
// The smallest model finds facts well enough; ~4 characters a token, so a run sends at most ~100k tokens.
const MODEL = 'haiku'
const BUDGET = 400_000
// A machine's first run (no `--since`) reads the last week, not its whole history.
const FIRST_RUN = 7 * DAY
const KINDS = new Set(['correction', 'decision', 'preference', 'habit', 'blocker', 'fact'])
// What a fact is about: the model names it rather than leaving details out (it labels more reliably than it omits), and
// a detail of one part of a project or of the task at hand is dropped here. A fact without a scope is kept.
const SCOPES = new Set(['owner', 'setup', 'project', 'feature', 'task'])
const DETAIL = new Set(['feature', 'task'])
const SCOPE_RULES = `"scope" says what a fact is about:
- "owner": how the owner works with agents, wants things done or decides, true across their projects
- "setup": their tools, accounts, machines, network, infrastructure, the people they work with
- "project": what a project is (its purpose, its repos, its stack) or a rule for all of its work (conventions,
  branches, releases, licence); a few lines per project at most
- "feature": a choice or a fact about one part of a project, even an important one: how a component, a module, a flow
  or a protocol works, where its data comes from, a page, a screen, a part, a pin, a wire, a text, a colour, a style,
  an install or update step; the repository is where it belongs
- "task": a detail of the work at hand: a bug, a fix, a value, a file, what was tried, a problem met once
Most facts in a project's conversations are "feature" or "task": label them so, they are dropped.`
// How much of a fact's key terms (weighed by how rare they are in the notes) a note line must hold: past DUPLICATE it
// is already known; past CITE the note is the one to compare it with (the review sees that line, the garden checks the
// fact against that note). Below CITE no note is named: a wrong one sends the review and the garden astray.
const DUPLICATE = 0.8
const CITE = 0.4

// How facts name the owner, per language: told "the owner (in French)", a small model writes "l'owner".
const OWNER = { French: 'le propriétaire', English: 'the owner' }
const ownerIn = (language) => (OWNER[language] ? `"${OWNER[language]}"` : `"the owner", said in ${language}`)

/** The extraction's system prompt: facts written in `language`, the language of the owner's notes. */
export const extractPrompt = (language) => `You read excerpts of a person's conversations with AI coding agents and extract durable facts about that
person (the owner) for their personal memory, which every future agent reads. In each excerpt, [agent] is the end of
what the agent had just said, [owner] what the owner wrote, [agent reply] the start of the agent's answer.

Most of these conversations are about one task: almost everything said in them is a detail of that task, not a fact.
Extract only what will still be true and useful in months, to sessions on other tasks:
- correction: the owner corrected how an agent works; what to do instead, and why when they said it
- decision: a choice with lasting effect beyond the task (a convention, a tool, an architecture, a rule for a
  project), with its why and the options set aside when said
- preference: how they want things done (tools, style, language, workflow, communication)
- habit: something they do or ask for again and again
- blocker: missing access, a tool or a setup problem that stopped an agent, and how it was solved
- fact: their tools, accounts, machines and infrastructure; what a project is, its stack, its rules; the people they
  work with

The test: would an agent starting an unrelated task next month work better with the owner for knowing it? When in
doubt, leave it out.

Never extract the details of the task at hand: a bug and its fix, a file, a part or a component, a material, a
dimension, an address, a value, a label, a color, a layout, what one screen, feature, script or part should do or
look like, a product or design choice inside one feature. Nor code, command output, what a repository already records
(its code, its rules), what the agent did, guesses. Never copy a password, token, key, Wi-Fi code or any other
credential, not even partly. Few facts are better than many; none is a fine answer.

${SCOPE_RULES}

Each fact is one standalone sentence, clear without the conversation, naming the project when it applies to one only,
about the owner, called ${ownerIn(language)}, never their name or "he"/"she". Write every fact in ${language},
the language of the owner's notes, whatever language the conversation is in: never in another language; technical
terms, names, commands and paths stay as they are. "confidence": "low" when the owner hesitated, the fact rests on one
passing remark, or it may be a one-off; else "high".

Answer with a JSON array only, no prose:
[{"s": "S1", "kind": "correction", "scope": "owner", "fact": "...", "confidence": "high"}]`

/** The review's system prompt: every fact kept comes back in `language`. */
export const mergePrompt = (language) => `You review facts about a person (the owner) just extracted from their conversations with AI agents,
before they go into their personal memory. Some come with "known:", the closest line already in their notes.

Return the facts worth adding:
- facts that say the same thing (even worded differently) become one, listing all their ids;
- drop a fact its known line already says;
- give each fact you return its scope, again, by the rules below: keep only corrections and their why, decisions with
  lasting effect, preferences and habits, the owner's tools, accounts and infrastructure, and what a project is (its
  stack, its rules); a fact about one part of a project or about the task at hand is "feature" or "task";
- a fact that contradicts or updates its known line: keep it, with "check": true;
- keep each kept fact's kind and meaning; "confidence": "low" unless the facts merged agree or it is clear;
- write every fact you return in ${language} (the language of the owner's notes), translating one that is not, the
  owner called ${ownerIn(language)}; technical terms, names, commands and paths stay as they are.

${SCOPE_RULES}

Answer with a JSON array only, no prose:
[{"ids": ["F1", "F7"], "kind": "preference", "scope": "owner", "fact": "...", "confidence": "high", "check": false}]`

const PROMPTS = { extract: extractPrompt, merge: mergePrompt }

/**
 * The language learned facts are written in: `language` in `.brain/config.json`, else the one most of the owner's
 * notes are in (one vote per note: a long note weighs no more), else the one the owner writes to agents in.
 */
export function notesLanguage(home, notes, ownerTexts = []) {
  const set = readConfig(home).language
  if (set) return set
  const votes = { French: 0, English: 0 }
  for (const note of notes) {
    // The inbox holds raw captures, sources.md starts from the template: neither says how the owner writes notes.
    if (note.rel.startsWith('notes/inbox/') || note.rel === 'sources.md') continue
    const language = languageOf(note.body)
    if (language) votes[language]++
  }
  if (votes.French !== votes.English) return votes.French > votes.English ? 'French' : 'English'
  return languageOf(...ownerTexts) ?? 'English'
}

/** `--since`: `7d` (days ago) or a date (`2026-12-01`); ms, or null when not given. Throws on anything else. */
export function parseSince(value, now = Date.now()) {
  if (value === undefined || value === null || value === true) return value === true ? invalidSince() : null
  const days = String(value).match(/^(\d+)d$/)
  if (days) return now - Number(days[1]) * DAY
  const at = Date.parse(String(value).length === 10 ? `${value}T00:00:00` : value)
  return Number.isNaN(at) ? invalidSince() : at
}

const invalidSince = () => {
  throw new BrainError('--since takes a number of days (7d) or a date (2026-12-01)')
}

/**
 * The sessions to read and from when: new ones, and grown ones after the last exchange read; on a machine's first run,
 * the last week (`startedAt`, from the nightly job learning once had, still bounds it). `since` (ms) reads everything
 * after it instead. Newest first: the budget goes to what is fresh.
 */
export function pending(sessions, state, { since = null, now = Date.now() } = {}) {
  const floor = since ?? (state.startedAt ? Date.parse(state.startedAt) : state.ranAt ? 0 : now - FIRST_RUN)
  return sessions
    .map((session) => {
      const seen = state.files?.[session.file]
      if (since === null && seen?.size === session.size) return null
      const after = Math.max(floor, since === null ? (seen?.last ?? 0) : 0)
      return session.mtime > after ? { ...session, after } : null
    })
    .filter(Boolean)
    .sort((a, b) => b.mtime - a.mtime)
}

const formatExchange = ({ before, owner, after }) =>
  [before && `[agent] …${before}`, `[owner] ${owner}`, after && `[agent reply] ${after}…`].filter(Boolean).join('\n')

/**
 * Packs the sessions' exchanges into model calls of at most CHUNK characters, `budget` in all: [{ text, tags: { S1:
 * session } }], plus each session's last exchange packed (its new cursor) and whether it was packed whole.
 */
export function pack(sessions, budget, chunk = CHUNK) {
  const calls = []
  const progress = new Map()
  let used = 0
  let call = null
  let tag = 0
  let full = false
  for (const session of sessions) {
    if (full) break
    let head = null
    let last = null
    for (const exchange of session.exchanges) {
      const text = formatExchange(exchange)
      if (used + text.length > budget) {
        full = true
        break
      }
      if (!call || call.size + text.length > chunk) {
        call = { parts: [], size: 0, tags: {} }
        calls.push(call)
        head = null
      }
      if (!head) {
        head = `S${++tag}`
        call.tags[head] = session
        const line = `### ${head} project=${session.project} date=${localDate(new Date(exchange.at))}`
        call.parts.push(line)
        call.size += line.length
      }
      call.parts.push(text)
      call.size += text.length + 2
      used += text.length
      last = exchange.at
    }
    // A session cut by the budget keeps its cursor at its last exchange sent, without its size: the next run goes on.
    if (last !== null || !full) progress.set(session.file, { last: last ?? session.after, whole: !full })
  }
  return { calls: calls.map((c) => ({ text: c.parts.join('\n\n'), tags: c.tags })), progress, used }
}

/** The model's answer as facts: [{ s, ids, check, kind, scope, fact, confidence }]; throws when it is not the JSON array asked for. */
export function parseFacts(text) {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start < 0 || end < start) throw new Error('no JSON array in the answer')
  const items = JSON.parse(text.slice(start, end + 1))
  if (!Array.isArray(items)) throw new Error('not an array')
  return items
    .filter((i) => i && typeof i.fact === 'string')
    .map((i) => ({
      s: String(i.s ?? ''),
      ids: Array.isArray(i.ids) ? i.ids.map(String) : [],
      check: i.check === true,
      kind: KINDS.has(i.kind) ? i.kind : 'fact',
      scope: SCOPES.has(i.scope) ? i.scope : null,
      fact: i.fact.replace(/\s+/g, ' ').trim(),
      confidence: i.confidence === 'low' ? 'low' : 'high',
    }))
    .filter((i) => i.fact.length >= 10 && i.fact.length <= 400)
}

const stemsOf = (text) => new Set(tokenize(text).map(stem))

// How rare each word is in the notes: sharing "agent" or "projet" with a line says little, sharing "semver" a lot.
const rarities = new WeakMap()
function rarity(notes) {
  let weight = rarities.get(notes)
  if (weight) return weight
  const counts = new Map()
  for (const note of notes) for (const s of stemsOf(`${note.title} ${note.body}`)) counts.set(s, (counts.get(s) ?? 0) + 1)
  weight = (s) => Math.log(1 + (notes.length + 1) / ((counts.get(s) ?? 0) + 1))
  rarities.set(notes, weight)
  return weight
}

/** How much of `fact`'s words `line` holds (0..1), each word weighed by its rarity. */
function overlap(factStems, line, weight) {
  let total = 0
  let shared = 0
  const lineStems = stemsOf(line)
  for (const s of factStems) {
    total += weight(s)
    if (lineStems.has(s)) shared += weight(s)
  }
  return total ? shared / total : 0
}

const words = (text) => normalize(text).split(/[^a-z0-9]+/).filter(Boolean)
const projectOf = (rel) => rel.match(/^projects\/([^/]+)\//)?.[1] ?? null

/** The brain's projects (`projects/<name>/`) whose name the fact holds. */
function namedProjects(notes, fact) {
  const factWords = new Set(words(fact))
  const names = new Set(notes.map((n) => projectOf(n.rel)).filter(Boolean))
  return new Set([...names].filter((name) => words(name).every((w) => factWords.has(w))))
}

/**
 * The note line closest to `fact`, among the notes the brain's search finds for it and `extra` lines (this run's
 * facts): { rel, line, score }. A fact naming a project is compared with that project's notes, its README first, and
 * never with another project's. Inbox notes count for duplicates only: a related line there says nothing to check.
 */
export function closest(notes, fact, extra = []) {
  const weight = rarity(notes)
  const factStems = stemsOf(fact)
  const named = namedProjects(notes, fact)
  let best = { rel: null, line: null, score: 0, inbox: false }
  const consider = (rel, line) => {
    const score = overlap(factStems, line, weight)
    if (score > best.score) best = { rel, line: line.trim(), score, inbox: rel === null || rel.startsWith('notes/inbox/') }
  }
  for (const line of extra) consider(null, line)
  const byRel = new Map(notes.map((n) => [n.rel, n]))
  const own = notes.filter((n) => named.has(projectOf(n.rel))).sort((a, b) => b.rel.endsWith('/README.md') - a.rel.endsWith('/README.md'))
  const found = search(notes, fact, { limit: 10 }).map((hit) => byRel.get(hit.rel))
  for (const note of new Set([...own, ...found])) {
    if (named.size && projectOf(note.rel) && !named.has(projectOf(note.rel))) continue
    for (const line of note.body.split('\n')) if (line.trim()) consider(note.rel, line)
  }
  return best
}

/** The note a fact is compared with: the closest one when close enough, never an inbox; else null. */
export const cited = (near) => (near.score >= CITE && !near.inbox ? near.rel : null)

/**
 * The default model call: the brain's agent CLI, one shot, `prompt` naming the system prompt (extract, merge), facts
 * written in `language`. Returns { text, cost, tokens: { input, output } }.
 */
export function cliModel(home, model, language) {
  mkdirSync(cacheDir(), { recursive: true })
  const agents = {}
  for (const [name, prompt] of Object.entries(PROMPTS)) {
    const systemFile = join(cacheDir(), `learn-${name}.md`)
    writeFileSync(systemFile, prompt(language), 'utf-8')
    agents[name] = oneShotAgent(readConfig(home), { model, systemFile })
  }
  if (!agents.extract) return null
  return async (input, prompt) => {
    const agent = agents[prompt]
    // Run outside the brain and any repo, so no project context loads into the call.
    const { code, stdout, output } = await runToEnd(agent.path, agent.args, { input, cwd: cacheDir(), env: { ...process.env, BRAIN_JOB: 'learn' } })
    let reply
    try {
      reply = JSON.parse(stdout)
    } catch {
      throw new Error(`${agent.name} exited with ${code}: ${output.trim().split('\n').at(-1) ?? ''}`)
    }
    if (reply.is_error) throw new Error(`${agent.name}: ${reply.result ?? reply.subtype}`)
    const u = reply.usage ?? {}
    return {
      text: String(reply.result ?? ''),
      cost: reply.total_cost_usd ?? 0,
      tokens: { input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), output: u.output_tokens ?? 0 },
    }
  }
}

async function pool(items, size, worker) {
  const results = new Array(items.length)
  let next = 0
  const lane = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await worker(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, lane))
  return results
}

const strip = ({ id, near, ref, ...fact }) => fact

/**
 * The run's candidate facts reviewed in one model call: rewordings merged, facts the notes already hold or task details
 * dropped, an update or a contradiction of a note marked to check. Each candidate comes back with its status: `new`
 * (the merged fact, its sources joined), `merged` (into another) or `dropped`. No answer: every candidate stays new.
 */
async function merge(candidates, ask, log) {
  if (!candidates.length) return []
  const list = candidates.map((c) => {
    const known = c.ref && c.near.line ? `\n   known (${c.ref}): ${c.near.line.slice(0, 300)}` : ''
    return `${c.id} [${c.kind}${c.confidence === 'low' ? ', low' : ''}] ${c.fact}${known}`
  })
  let reviewed
  try {
    reviewed = await ask(list.join('\n'), 'merge')
  } catch (error) {
    log(`review failed, facts kept as found: ${error.message}`)
    return candidates.map((c) => ({ ...strip(c), check: c.ref }))
  }
  const byId = new Map(candidates.map((c) => [c.id, c]))
  const used = new Set()
  const out = []
  for (const r of reviewed) {
    const from = r.ids.map((id) => byId.get(id)).filter((c) => c && !used.has(c.id))
    if (!from.length || findSecrets(r.fact).length) continue
    for (const c of from) used.add(c.id)
    const sources = [...new Set(from.map((c) => c.source))]
    const check = r.check ? (from.find((c) => c.ref)?.ref ?? null) : null
    const source = sources.length > 1 ? `${sources[0]}, +${sources.length - 1}` : sources[0]
    out.push({ kind: r.kind, scope: r.scope, confidence: r.confidence, fact: r.fact, source, status: DETAIL.has(r.scope) ? 'task' : 'new', check })
    for (const c of from.slice(1)) out.push({ ...strip(c), status: 'merged' })
  }
  for (const c of candidates) if (!used.has(c.id)) out.push({ ...strip(c), status: 'dropped', check: c.ref })
  return out
}

/**
 * Learns from the agent sessions saved on this machine: their new exchanges, packed into model calls, give facts about
 * the owner; a last call merges and reviews them against the notes; each one left, holding no secret, goes to today's
 * `notes/inbox/<date>-learned.md` with its source. `dryRun`: nothing written, the cursor kept. Returns what it read, found, dropped and spent.
 */
export async function learn(home, options = {}) {
  const started = Date.now()
  const { since = null, dryRun = false, now = new Date(), sessions = listSessions(), read = readExchanges, log = () => {} } = options
  const budget = Number(options.budget ?? BUDGET)
  const state = readLearnState()
  const todo = pending(sessions, state, { since, now: now.getTime() })
    .map((session) => ({ ...session, ...read(session, session.after) }))
  const { calls, progress, used } = pack(todo, budget)
  const notes = loadNotes(home)
  const language = notesLanguage(home, notes, todo.flatMap((s) => s.exchanges.map((e) => e.owner)))
  const model = options.model ?? cliModel(home, MODEL, language)
  if (!model) return { skipped: 'no agent here can make a model call (Claude Code\'s `claude`)' }
  log(`${todo.length} sessions with new messages, ${calls.length} model calls (${used} characters), facts in ${language}`)

  const spent = { calls: 0, cost: 0, input: 0, output: 0, failed: 0 }
  const ask = async (text, prompt) => {
    spent.calls++
    const reply = await model(text, prompt)
    spent.cost += reply.cost ?? 0
    spent.input += reply.tokens?.input ?? 0
    spent.output += reply.tokens?.output ?? 0
    return parseFacts(reply.text)
  }
  const raw = await pool(calls, PARALLEL, async (call, index) => {
    try {
      return (await ask(call.text, 'extract')).map((f) => ({ ...f, session: call.tags[f.s] ?? Object.values(call.tags)[0] }))
    } catch (error) {
      spent.failed++
      log(`call ${index + 1} failed: ${error.message}`)
      return null
    }
  })

  const facts = []
  const candidates = []
  for (const f of raw.flat().filter(Boolean)) {
    const s = f.session
    const date = localDate(new Date(s.exchanges.at(-1)?.at ?? s.mtime))
    const out = { kind: f.kind, scope: f.scope, confidence: f.confidence, fact: f.fact, source: `${s.agent}/${s.project} ${s.id.slice(0, 8)} ${date}`, status: 'new', check: null }
    if (findSecrets(f.fact).length) facts.push({ ...out, status: 'secret', fact: '(dropped: it held a possible secret)' })
    else if (DETAIL.has(f.scope)) facts.push({ ...out, scope: f.scope, status: 'task' })
    else {
      const near = closest(notes, f.fact)
      if (near.score >= DUPLICATE) facts.push({ ...out, status: 'duplicate', check: near.rel })
      else candidates.push({ ...out, id: `F${candidates.length + 1}`, near, ref: cited(near) })
    }
  }
  facts.push(...(await merge(candidates, ask, log)))
  const fresh = facts.filter((f) => f.status === 'new')

  let written = null
  let warning = null
  if (!dryRun) {
    if (fresh.length) {
      written = appendInbox(home, fresh.map(inboxLine), { now, suffix: '-learned', what: 'Facts learned from agent sessions' })
      if (readConfig(home).autoSave) {
        try {
          if (commitPaths(home, [written], `brain: learned ${fresh.length} facts`)) pushInBackground(home)
        } catch (error) {
          warning = `not committed: ${error.stderr?.toString().trim() || error.message}`
        }
      }
    }
    // A failed call leaves its sessions' cursors where they were: they are read again next time.
    const failedFiles = new Set(raw.flatMap((r, i) => (r === null ? Object.values(calls[i].tags).map((s) => s.file) : [])))
    const files = { ...state.files }
    for (const s of todo) {
      const p = progress.get(s.file)
      if (!p || failedFiles.has(s.file)) continue
      files[s.file] = p.whole ? { size: s.size, last: Math.max(p.last ?? 0, s.after) } : { last: p.last }
    }
    writeLearnState({ ...state, ranAt: now.toISOString(), files })
  }
  return {
    language,
    sessions: todo.length,
    exchanges: todo.reduce((n, s) => n + s.exchanges.length, 0),
    characters: used,
    calls: spent.calls,
    failed: spent.failed,
    cost: Math.round(spent.cost * 10000) / 10000,
    tokens: { input: spent.input, output: spent.output },
    ms: Date.now() - started,
    facts,
    written,
    warning,
  }
}

/** A fact as the inbox keeps it: `learned <kind>: <fact> (<source>)`, `learned?` when uncertain, the note to check. */
export const inboxLine = (f) =>
  `learned${f.confidence === 'low' ? '?' : ''} ${f.kind}: ${f.fact} (${f.source})${f.check ? `; check ${f.check}` : ''}`
