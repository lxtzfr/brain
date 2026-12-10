import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

// The agent sessions saved on this machine, one reader per agent: where its sessions are, and which of their messages
// the owner typed. `brain learn` reads only those (plus the agent text around them), never tool calls or outputs.
// Codex and Gemini CLI save sessions too: an entry here, with its fixture test, when their format is checked.
export const READERS = {
  claude: {
    // Claude Code: ~/.claude/projects/<cwd as a folder name>/<session id>.jsonl, one JSON event per line.
    root: () => join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects'),
    sessions: claudeSessions,
    exchanges: claudeExchanges,
  },
}

// What an agent said is context, not the subject: its tail before the owner's message (what they react to), its head
// after (whether it agreed it was corrected). An owner's long paste (a log, a document) keeps its start and end.
const BEFORE = 400
const AFTER = 250
const OWNER = 1500

/** Every saved session of `agents` on this machine: [{ agent, file, id, size, mtime }]. */
export function listSessions(agents = Object.keys(READERS)) {
  return agents.flatMap((agent) => (READERS[agent] ? READERS[agent].sessions().map((s) => ({ agent, ...s })) : []))
}

/** A session's exchanges after `after` (ms, 0: all): { project, exchanges: [{ at (ms), owner, before, after }] }. */
export function readExchanges(session, after = 0) {
  return READERS[session.agent].exchanges(session.file, after)
}

function claudeSessions() {
  const root = READERS.claude.root()
  if (!existsSync(root)) return []
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) =>
      readdirSync(join(root, d.name))
        .filter((name) => name.endsWith('.jsonl'))
        .map((name) => {
          const file = join(root, d.name, name)
          const { size, mtimeMs } = statSync(file)
          return { file, id: basename(name, '.jsonl'), size, mtime: mtimeMs }
        }),
    )
}

/**
 * The owner's own messages: `origin.kind: human` (typed, or a suggestion they accepted). Everything else a transcript
 * calls `user` is not theirs: tool results, skill bodies and hook output (`isMeta`), compaction summaries, task
 * notifications, other sessions' messages and briefs (no origin). Transcripts older than `origin`: the same, by shape.
 */
export function isOwnerMessage(event) {
  if (event.type !== 'user' || event.isSidechain || event.isMeta || event.isCompactSummary) return false
  const content = event.message?.content
  if (Array.isArray(content) && content.some((c) => c.type === 'tool_result')) return false
  if (event.origin) return event.origin.kind === 'human'
  return event.userType === 'external' && event.promptSource !== 'sdk' && !/^\s*[<[]/.test(textOf(content))
}

const textOf = (content) =>
  typeof content === 'string' ? content : Array.isArray(content) ? content.filter((c) => c.type === 'text').map((c) => c.text).join('\n') : ''

// What the IDE or the harness adds to a typed message: not the owner's words.
const INJECTED = /<(ide_opened_file|ide_selection|system-reminder|local-command-caveat)>[\s\S]*?<\/\1>|\[Image #\d+\]|\[Pasted text #\d+[^\]]*\]/g

export const cleanOwnerText = (text) => text.replace(INJECTED, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()

const cut = (text, max) => (text.length <= max ? text : `${text.slice(0, max * 0.7)} […] ${text.slice(-max * 0.3)}`)

function claudeExchanges(file, after = 0) {
  let project = null
  const exchanges = []
  let lastAgent = ''
  let waiting = null // the exchange whose agent reply comes next
  for (const line of readFileSync(file, 'utf-8').split('\n')) {
    if (!line.trim()) continue
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue // a line being written while we read
    }
    if (event.cwd && !project) project = basename(event.cwd)
    if (event.isSidechain) continue
    if (event.type === 'assistant') {
      const text = textOf(event.message?.content).trim()
      if (!text) continue
      lastAgent = text
      if (waiting) {
        waiting.after = text.slice(0, AFTER)
        waiting = null
      }
    } else if (isOwnerMessage(event)) {
      const owner = cleanOwnerText(textOf(event.message?.content))
      const at = Date.parse(event.timestamp)
      if (!owner || !(at > after)) continue
      waiting = { at, owner: cut(owner, OWNER), before: lastAgent.slice(-BEFORE), after: '' }
      exchanges.push(waiting)
      lastAgent = ''
    }
  }
  return { project: project ?? basename(file, '.jsonl'), exchanges }
}
