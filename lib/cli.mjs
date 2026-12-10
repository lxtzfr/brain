import { runDaemonCommand } from '../src/my-stack/daemon/command.mjs'
import { DaemonError } from '../src/my-stack/daemon/daemon.mjs'
import { openUrl } from '../src/my-stack/daemon/proc.mjs'
import { backup, gitState, pull, pushNow } from './backup.mjs'
import { captureAndSave } from './capture.mjs'
import { addFeedback, readFeedback, sendFeedback } from './feedback.mjs'
import { formatPlan, gardenPlan, markGardened } from './garden.mjs'
import { brainDaemon, runDaemon } from './daemon.mjs'
import { BrainError, log } from './errors.mjs'
import { findHome, requireHome } from './home.mjs'
import { promptHints, sessionHint, stopHook } from './hook.mjs'
import { readStdin } from './stdin.mjs'
import { hasHooks } from './hooks.mjs'
import { writeIndex } from './index.mjs'
import { init, machine, syncBrain, update } from './install.mjs'
import { userHooks, userSettingsFile } from './machine.mjs'
import { inboxLine as learnedLine, learn, parseSince } from './learn.mjs'
import { lint } from './lint.mjs'
import { loadNotes } from './notes.mjs'
import { pkg } from './package.mjs'
import { codeRoots, projectRepos } from './projects.mjs'
import { describeRemote, setRemoteEnabled } from './remote.mjs'
import { search } from './search.mjs'
import { stagedSecrets } from './secrets.mjs'
import { checkSources, readSources } from './sources.mjs'
import { status } from './status.mjs'

const HELP = `brain ${pkg.version}: a personal memory any LLM can read

  brain init [dir]             create a brain (default ~/brain)
  brain home                   the brain's path (from any folder: the one this machine remembers)
  brain update [--force] [--commit]
                               update the CLI, then the brain's managed files (skills, AGENTS.md block, hooks);
                               --commit commits them (only them) in the brain
  brain update --check         whether a newer version is published
  brain sync [--force] [--commit]
                               update the managed files only, from the installed CLI
  brain search <words> [--limit n] [--json]
                               notes ranked by path, title, tags, summary and body
  brain capture <text>         append to today's inbox (notes/inbox/), saved and pushed at once; stdin when no text
  brain index                  regenerate _index.md
  brain lint [--json]          possible secrets, frontmatter, broken links, duplicate titles (exit 1 on errors)
  brain secrets --staged       refuse a commit adding a possible secret (the brain's pre-commit hook)
  brain status [--json]        inbox items, lint problems, days since the last tidying, whether it is due
  brain garden --plan          the tidying's work: inbox, recent saves, lint, notes to split, archive or reread
  brain garden --done          record that the brain was just tidied (the brain-garden skill's last step)
  brain learn [--since 7d|<date>] [--dry-run] [--budget <chars>] [--json]
                               by hand: facts about you from your agent sessions on this machine (new or grown since
                               the last run, the last week the first time; Claude Code), found by a small model, into
                               notes/inbox/<date>-learned.md for the tidying to file; --dry-run writes nothing
  brain feedback <text>        queue what got in the way of the brain itself (CLI, skills, rules), for its maintainers
  brain feedback --list|--send the queue; --send makes each item an issue of the brain's repository (gh)
  brain backup [--pull] [--no-push]
                               commit every change (secrets refused), push when there is a remote; --pull first
                               brings what other machines pushed
  brain web                    open the viewer (starts the daemon if needed)
  brain daemon start|stop|restart|status|log
                               the machine's daemon: the viewer on 127.0.0.1, pull and save every 15 min, nightly
                               tidying when due (\`schedule\` in ~/.config/brain/config.json); log: its log file;
                               every one restarts a daemon on stale code first; status exits 3 when it is stopped
  brain daemon restart-if-stale
                               restart a running daemon on other code (version, build) or another brain
  brain daemon autostart [on|off]
                               start the daemon at login (Startup folder, LaunchAgent, systemd user service)
  brain daemon dev             a dev instance of this checkout's code in the foreground, beside the machine's daemon
                               (its own name brain@<branch>, port and caches; jobs and Remote Control off unless
                               asked), restarted on every change; from another clone every daemon command acts on it
  brain daemon remote [on|off] the daemon keeps Claude Code's Remote Control running in the brain (\`claude
                               remote-control\`): chat with it from claude.ai/code or the Claude app; off by default
  brain sources [--check] [--json]
                               the tools in sources.md; --check runs each one's access check (brain-connect skill)
  brain projects [--local] [--json]
                               project notes and their clones on this machine (repos: in a note); --local: every
                               clone under the code roots, with its note if any (~/.config/brain/config.json codeRoots)
  brain hooks [install|uninstall]
                               the user-level hooks (~/.claude/settings.json): in every project, a hint to save what
                               looks like a correction, rule or preference of yours; on by default, kept by update
  brain hook prompt|session|stop [--json] [--user]
                               agent hooks (Claude Code, Codex; --json for Gemini CLI): notes for the prompt and the
                               learning hint; pull and chores at start; save after a reply; --user: the user-level
                               one (the learning hint only, outside the brain)

The brain is the nearest folder holding .brain/manifest.json, else $BRAIN_HOME, else ~/brain.`

function parse(args) {
  const flags = {}
  const rest = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--limit' || arg === '--budget') flags[arg.slice(2)] = Number(args[++i])
    else if (arg === '--since') flags.since = args[++i]
    else if (arg.startsWith('--')) flags[arg.slice(2)] = true
    else rest.push(arg)
  }
  return { flags, rest }
}

const commands = {
  init: ({ rest }) => init(rest[0]),
  update: async ({ flags }) => {
    const home = requireHome()
    await update(home, { force: flags.force, check: flags.check, commit: flags.commit })
    // After an npm update, the new CLI's `brain sync` already restarted it: then this finds it current.
    const restarted = !flags.check && (await brainDaemon(home).restartIfStale())
    if (restarted) log(restarted)
  },
  sync: async ({ flags }) => {
    const home = requireHome()
    syncBrain(home, { force: flags.force, commit: flags.commit })
    machine(home)
    const restarted = await brainDaemon(home).restartIfStale()
    if (restarted) log(restarted)
  },
  home: () => console.log(requireHome()),

  search: ({ rest, flags }) => {
    if (rest.length === 0) throw new BrainError('usage: brain search <words>')
    const hits = search(loadNotes(requireHome()), rest.join(' '), { limit: flags.limit || 10 })
    if (flags.json) return console.log(JSON.stringify(hits, null, 2))
    if (hits.length === 0) return log('no note matches')
    for (const hit of hits) {
      console.log(`${hit.rel}  (${hit.score})${hit.summary ? `  ${hit.summary}` : ''}`)
      if (hit.snippet) console.log(`    > ${hit.snippet}`)
    }
  },

  capture: async ({ rest }) => {
    const text = rest.length ? rest.join(' ') : await readStdin()
    if (!text.trim()) throw new BrainError('usage: brain capture <text> (or pipe it on stdin)')
    const { rel, warning } = captureAndSave(requireHome(), text)
    if (warning) log(warning)
    console.log(rel)
  },

  index: () => {
    const home = requireHome()
    const notes = loadNotes(home)
    log(`_index.md ${writeIndex(home, notes) ? 'written' : 'unchanged'} (${notes.length} notes)`)
  },

  lint: ({ flags }) => {
    const home = requireHome()
    const issues = lint(home, loadNotes(home))
    if (flags.json) console.log(JSON.stringify(issues, null, 2))
    else for (const { rel, level, message } of issues) console.log(`${rel}: ${level}: ${message}`)
    const errors = issues.filter((i) => i.level === 'error').length
    if (!flags.json) log(`${errors} error(s), ${issues.length - errors} warning(s)`)
    if (errors) process.exitCode = 1
  },

  secrets: ({ flags }) => {
    if (!flags.staged) throw new BrainError('usage: brain secrets --staged (the notes themselves: brain lint)')
    const found = stagedSecrets(requireHome())
    for (const { rel, line, kind, preview } of found) console.error(`${rel}:${line}: possible ${kind} (${preview})`)
    if (found.length) {
      log('commit refused: remove these values and name the vault item instead (a false positive: git commit --no-verify)')
      process.exitCode = 1
    }
  },

  status: ({ flags }) => {
    const home = requireHome()
    const s = status(home, loadNotes(home))
    const g = gitState(home)
    if (flags.json) return console.log(JSON.stringify({ ...s, git: g }, null, 2))
    console.log(`${s.notes} notes, ${s.inbox} inbox items, ${s.errors} lint errors, ${s.warnings} warnings, last tidied: ${s.lastGarden ?? 'never'}`)
    console.log(s.due ? `tidying due: ${s.reasons.join(', ')} (brain-garden skill)` : 'nothing to tidy')
    if (!g) console.log('backup: no git repository (`git init`, then a private remote)')
    else if (!g.remote) console.log(`backup: no remote, nothing leaves this machine (${g.dirty} unsaved files)`)
    else console.log(`backup: ${g.dirty} unsaved files, ${g.ahead} commits to push, ${g.behind} to pull`)
  },

  backup: ({ flags }) => {
    const home = requireHome()
    if (flags['push-only']) {
      if (!pushNow(home)) process.exitCode = 1
      return
    }
    // --pull: what other machines pushed first (the daemon's scheduled run).
    const pulled = flags.pull ? pull(home) : { ok: true, changed: false }
    if (pulled.conflict) throw new BrainError('pulling hit a conflict (a note changed here and on another machine): nothing was changed, the next session resolves it')
    const { committed, pushed, refused } = backup(home, { push: flags['no-push'] ? 'none' : 'sync' })
    if (refused) throw new BrainError(`commit refused:\n${refused}`)
    const done = [pulled.changed && 'pulled', committed && `saved ${committed}`, pushed && 'pushed'].filter(Boolean)
    log(done.length ? done.join(', ') : 'nothing new')
  },

  daemon: async ({ rest }) => {
    // Stopping, or checking with no brain around (CI's build): the daemon needs no home then.
    const home = ['run', 'start', 'restart', 'autostart', 'remote'].includes(rest[0]) ? requireHome() : findHome()
    const daemon = brainDaemon(home)
    // The module's verbs, output (asked on stdout, done on stderr) and exit codes, as every local daemon; plus brain's.
    process.exitCode = await runDaemonCommand(daemon, rest, {
      notice: log,
      run: () => runDaemon(home),
      commands: { remote: { usage: 'remote [on|off]', run: ([arg]) => remoteCommand(daemon, arg) } },
      status: async () => {
        for (const job of await daemon.request('/api/jobs', undefined, { timeoutMs: 3000 })) {
          const last = job.lastRun ? `${new Date(job.lastRun).toLocaleString()}: ${job.ok ? 'ok' : 'FAILED'}, ${job.summary}` : 'never ran'
          console.log(`  ${job.id.padEnd(7)} ${job.schedule.padEnd(24)} ${job.state === 'idle' ? last : job.state}`)
        }
        await printRemote(daemon)
      },
    })
  },

  web: async () => {
    const daemon = brainDaemon(requireHome())
    const { restarted } = await daemon.ensure()
    if (restarted) log(restarted)
    openUrl(daemon.url())
    log(`viewer: ${daemon.url()}`)
  },

  sources: async ({ flags }) => {
    const home = requireHome()
    if (!flags.check) {
      const tools = readSources(home)
      if (flags.json) return console.log(JSON.stringify(tools, null, 2))
      for (const { name, fields } of tools) console.log(`${name}${fields.cli ? `  (${fields.cli})` : ''}`)
      return tools.length || log('no tool in sources.md yet: connect one (brain-connect skill)')
    }
    const results = await checkSources(home)
    if (flags.json) return console.log(JSON.stringify(results, null, 2))
    const marks = { ok: 'ok     ', login: 'LOGIN  ', missing: 'MISSING', unchecked: '?      ' }
    for (const { name, state, detail } of results) console.log(`${marks[state]} ${name}${detail ? `  ${detail}` : ''}`)
    if (results.some((r) => r.state === 'login' || r.state === 'missing')) process.exitCode = 1
  },

  projects: ({ flags }) => {
    const { projects, others } = projectRepos(loadNotes(requireHome()))
    if (flags.local) {
      const rows = [
        ...projects.flatMap((p) => p.repos.filter((r) => r.path).map((r) => ({ ...r, note: p.note }))),
        ...others.map((r) => ({ ...r, note: null })),
      ].sort((a, b) => a.path.localeCompare(b.path))
      if (flags.json) return console.log(JSON.stringify(rows, null, 2))
      for (const { path, origin, note } of rows) console.log(`${path}  ${origin ?? '(no origin)'}  ${note ?? '-'}`)
      return log(`${rows.length} clones under ${codeRoots().join(', ') || 'no code root'}, ${others.length} in no project note`)
    }
    if (flags.json) return console.log(JSON.stringify(projects, null, 2))
    for (const p of projects) {
      console.log(`${p.slug}  [${p.status ?? '?'}]  ${p.note}`)
      for (const r of p.repos) console.log(`  ${r.path ?? 'not cloned here'}${r.origin ? `  ${r.origin}` : ''}`)
      if (!p.repos.length) console.log('  no repo (`repos:` in its note)')
    }
    if (!projects.length) log('no project note yet (brain-setup, or the brain-projects skill)')
  },

  garden: ({ flags }) => {
    const home = requireHome()
    if (flags.plan) return console.log(formatPlan(home, gardenPlan(home, loadNotes(home))))
    if (!flags.done) throw new BrainError('usage: brain garden --plan|--done (tidying itself is the brain-garden skill)')
    markGardened(home, loadNotes(home))
    log('tidying recorded')
  },

  learn: async ({ flags }) => {
    const home = requireHome()
    const result = await learn(home, { since: parseSince(flags.since), dryRun: flags['dry-run'], budget: flags.budget || undefined, log })
    if (flags.json) return console.log(JSON.stringify(result, null, 2))
    if (result.skipped) return log(`skipped: ${result.skipped}`)
    const marks = { new: flags['dry-run'] ? 'would add' : 'added', merged: 'merged', duplicate: 'known', dropped: 'dropped', task: 'task', secret: 'SECRET' }
    for (const f of result.facts) console.log(`${marks[f.status].padEnd(9)} ${learnedLine(f)}`)
    const count = (status) => result.facts.filter((f) => f.status === status).length
    if (result.warning) log(result.warning)
    if (result.failed) process.exitCode = 1
    log(
      `${count('new')} new facts${flags['dry-run'] ? ' (dry run: nothing written)' : result.written ? ` in ${result.written}` : ''}; ` +
        `${count('merged')} merged, ${count('duplicate') + count('dropped')} known or dropped, ${count('task')} task details, ${count('secret')} dropped for a secret; ` +
        `${result.sessions} sessions, ${result.calls} calls${result.failed ? ` (${result.failed} failed)` : ''}, ` +
        `${result.tokens.input + result.tokens.output} tokens, $${result.cost}, ${Math.round(result.ms / 1000)}s`,
    )
  },

  feedback: ({ rest, flags }) => {
    const home = requireHome()
    if (flags.send) {
      const results = sendFeedback(home)
      for (const r of results) console.log(r.url ? `sent: ${r.url}` : r.skipped ? `skipped (${r.skipped}): ${r.text}` : `failed (${r.error}): ${r.text}`)
      return log(results.length ? `${results.filter((r) => r.url).length} of ${results.length} sent` : 'nothing queued')
    }
    if (flags.list || !rest.length) {
      const items = readFeedback(home)
      for (const i of items) console.log(`${i.date} ${i.text}`)
      return log(`${items.length} queued${items.length ? ': `brain feedback --send` once the owner agrees' : ''}`)
    }
    log(`queued (${addFeedback(home, rest.join(' '))} waiting): sent as an issue once the owner agrees`)
  },

  hook: async ({ rest, flags }) => {
    const hooks = { prompt: promptHints, session: sessionHint, stop: stopHook }
    if (!hooks[rest[0]]) throw new BrainError('usage: brain hook prompt|session|stop [--json] [--user]')
    // A hook must never break the session: any failure prints nothing.
    try {
      const input = JSON.parse((await readStdin()) || '{}')
      const out = await hooks[rest[0]](input, { user: flags.user })
      const { text = '', stderr = '', exitCode = 0 } = typeof out === 'string' ? { text: out } : out
      // --json: agents that read context from JSON only (Gemini CLI); the others take plain text.
      if (text && flags.json) {
        console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: text } }))
      } else if (text) console.log(text)
      if (stderr) console.error(stderr)
      process.exitCode = exitCode
    } catch {}
  },

  hooks: ({ rest }) => {
    if (rest[0] && rest[0] !== 'install' && rest[0] !== 'uninstall') throw new BrainError('usage: brain hooks [install|uninstall]')
    const home = requireHome()
    const changed = userHooks(home, rest[0] ? { enabled: rest[0] === 'install' } : {})
    if (changed) log(changed)
    log(`user-level hooks ${hasHooks(userSettingsFile()) ? 'on' : 'off'} (${userSettingsFile()})`)
  },

  help: () => console.log(HELP),
  version: () => console.log(pkg.version),
}

/** `brain daemon remote [on|off]`: turns Remote Control on or off in the machine config, the daemon follows. */
async function remoteCommand(daemon, arg) {
  if (arg === 'on' || arg === 'off') {
    log(`remote control ${arg} (${setRemoteEnabled(arg === 'on')})`)
    if (arg === 'on' && !(await daemon.running())) {
      const { pid } = await daemon.start()
      log(`daemon started: ${daemon.url()} (PID ${pid})`)
      await new Promise((resolve) => setTimeout(resolve, 1000))
    } else if (await daemon.running()) {
      await daemon.request('/api/remote', {}, { timeoutMs: 3000 }).catch(() => {
        throw new DaemonError('the running daemon predates Remote Control: `brain daemon restart`')
      })
    }
  } else if (arg) throw new DaemonError('usage: brain daemon remote [on|off]')
  await printRemote(daemon)
}

/** Remote Control's state, from the running daemon (an older one has none: it says to restart it). */
async function printRemote(daemon) {
  if (!(await daemon.running())) return describeRemote(null).forEach((line) => console.log(line))
  const state = await daemon.request('/api/remote', undefined, { timeoutMs: 3000 }).catch(() => undefined)
  if (state === undefined) return console.log('remote control: the running daemon predates it (`brain daemon restart`)')
  for (const line of describeRemote(state)) console.log(line)
}

export async function main(argv) {
  const [name = 'help', ...args] = argv
  const command = commands[name === '--help' || name === '-h' ? 'help' : name === '--version' ? 'version' : name]
  if (!command) throw new BrainError(`unknown command "${name}": brain help`)
  await command(parse(args))
}
