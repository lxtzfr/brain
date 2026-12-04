import { autostartEnabled, disableAutostart, enableAutostart } from './autostart.mjs'
import { backup, gitState, pull, pushNow } from './backup.mjs'
import { captureAndSave } from './capture.mjs'
import { addFeedback, readFeedback, sendFeedback } from './feedback.mjs'
import { formatPlan, gardenPlan, markGardened } from './garden.mjs'
import { applyRemote, daemonHealth, daemonJobs, daemonLog, daemonRemote, daemonUrl, restartIfStale, runDaemon, startDaemon, stopDaemon } from './daemon.mjs'
import { BrainError, log } from './errors.mjs'
import { requireHome } from './home.mjs'
import { promptHints, readStdin, sessionHint, stopHook } from './hook.mjs'
import { writeIndex } from './index.mjs'
import { init, machine, syncBrain, update } from './install.mjs'
import { lint } from './lint.mjs'
import { loadNotes } from './notes.mjs'
import { pkg } from './package.mjs'
import { codeRoots, localRepos, projects } from './projects.mjs'
import { describeRemote, setRemoteEnabled } from './remote.mjs'
import { search } from './search.mjs'
import { stagedSecrets } from './secrets.mjs'
import { checkSources, readSources } from './sources.mjs'
import { status } from './status.mjs'
import { start } from './proc.mjs'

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
  brain feedback <text>        queue what got in the way of the brain itself (CLI, skills, rules), for its maintainers
  brain feedback --list|--send the queue; --send makes each item an issue of the brain's repository (gh)
  brain backup [--pull] [--no-push]
                               commit every change (secrets refused), push when there is a remote; --pull first
                               brings what other machines pushed
  brain web                    open the viewer (starts the daemon if needed)
  brain daemon start|stop|restart|status
                               the machine's daemon: the viewer on 127.0.0.1, pull and save every 15 min, nightly
                               tidying when due (\`schedule\` in ~/.config/brain/config.json)
  brain daemon autostart [on|off]
                               start the daemon at login (Startup folder, LaunchAgent, systemd user service)
  brain daemon remote [on|off] the daemon keeps Claude Code's Remote Control running in the brain (\`claude
                               remote-control\`): chat with it from claude.ai/code or the Claude app; off by default
  brain sources [--check] [--json]
                               the tools in sources.md; --check runs each one's access check (brain-connect skill)
  brain projects [--local] [--json]
                               project notes and where each one's clone is on this machine; --local: every clone
                               under the code roots, with its note if any (~/.config/brain/config.json codeRoots)
  brain hook prompt|session|stop [--json]
                               agent hooks (Claude Code, Codex; --json for Gemini CLI): notes for the prompt; pull
                               and chores at start; save after a reply

The brain is the nearest folder holding .brain/manifest.json, else $BRAIN_HOME, else ~/brain.`

function parse(args) {
  const flags = {}
  const rest = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--limit') flags.limit = Number(args[++i])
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
    const restarted = !flags.check && (await restartIfStale(home))
    if (restarted) log(restarted)
  },
  sync: async ({ flags }) => {
    const home = requireHome()
    syncBrain(home, { force: flags.force, commit: flags.commit })
    machine(home)
    const restarted = await restartIfStale(home)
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
    const [action = 'status', arg] = rest
    if (action === 'run') return runDaemon(requireHome())
    if (action === 'start') {
      const { started, pid, home, version } = await startDaemon(requireHome())
      return log(`${started ? 'started' : 'already running'}: ${daemonUrl()} (PID ${pid}, ${version}, ${home})`)
    }
    if (action === 'stop') {
      const pid = await stopDaemon()
      return log(pid ? `stopped (PID ${pid})` : 'not running')
    }
    if (action === 'restart') {
      await stopDaemon()
      const { pid } = await startDaemon(requireHome())
      return log(`restarted: ${daemonUrl()} (PID ${pid})`)
    }
    if (action === 'autostart') {
      if (arg === 'on') {
        log(`starts at login: ${enableAutostart()}`)
        const { pid } = await startDaemon(requireHome())
        return log(`running: ${daemonUrl()} (PID ${pid})`)
      }
      if (arg === 'off') return log(`no longer starts at login (${disableAutostart()} removed)`)
      return log(`starts at login: ${autostartEnabled() ? 'yes' : 'no'} (\`brain daemon autostart on|off\`)`)
    }
    if (action === 'remote') {
      if (arg === 'on' || arg === 'off') {
        log(`remote control ${arg} (${setRemoteEnabled(arg === 'on')})`)
        if (arg === 'on' && !(await daemonHealth())) {
          const { pid } = await startDaemon(requireHome())
          log(`daemon started: ${daemonUrl()} (PID ${pid})`)
          await new Promise((resolve) => setTimeout(resolve, 1000))
        } else if (await daemonHealth()) {
          await applyRemote().catch(() => {
            throw new BrainError('the running daemon predates Remote Control: `brain daemon restart`')
          })
        }
      } else if (arg) throw new BrainError('usage: brain daemon remote [on|off]')
      return printRemote()
    }
    if (action !== 'status') throw new BrainError('usage: brain daemon start|stop|restart|status|run|autostart|remote [on|off]')
    const health = await daemonHealth()
    console.log(health ? `running: ${daemonUrl()} (PID ${health.pid}, ${health.version}, ${health.home})` : `not running (\`brain daemon start\`; log: ${daemonLog()})`)
    console.log(`starts at login: ${autostartEnabled() ? 'yes' : 'no'}`)
    if (!health) return
    for (const job of await daemonJobs()) {
      const last = job.lastRun ? `${new Date(job.lastRun).toLocaleString()}: ${job.ok ? 'ok' : 'FAILED'}, ${job.summary}` : 'never ran'
      console.log(`  ${job.id.padEnd(7)} ${job.schedule.padEnd(24)} ${job.state === 'idle' ? last : job.state}`)
    }
    await printRemote()
  },

  web: async () => {
    await startDaemon(requireHome())
    const url = daemonUrl()
    openBrowser(url)
    log(`viewer: ${url}`)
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
    const repos = localRepos()
    const list = projects(loadNotes(requireHome()), repos)
    if (flags.local) {
      const noteByPath = new Map(list.filter((p) => p.path).map((p) => [p.path, p.note]))
      const rows = repos.map((r) => ({ ...r, note: noteByPath.get(r.path) ?? null }))
      if (flags.json) return console.log(JSON.stringify(rows, null, 2))
      for (const { path, origin, note } of rows) console.log(`${path}  ${origin ?? '(no origin)'}  ${note ?? '-'}`)
      return log(`${rows.length} clones under ${codeRoots().join(', ') || 'no code root'}`)
    }
    if (flags.json) return console.log(JSON.stringify(list, null, 2))
    for (const p of list) console.log(`${p.slug}  [${p.status ?? '?'}]  ${p.path ?? 'not cloned here'}${p.repo ? `  ${p.repo}` : ''}`)
    if (!list.length) log('no project note yet (brain-setup, or the brain-projects skill)')
  },

  garden: ({ flags }) => {
    const home = requireHome()
    if (flags.plan) return console.log(formatPlan(home, gardenPlan(home, loadNotes(home))))
    if (!flags.done) throw new BrainError('usage: brain garden --plan|--done (tidying itself is the brain-garden skill)')
    markGardened(home, loadNotes(home))
    log('tidying recorded')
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
    if (!hooks[rest[0]]) throw new BrainError('usage: brain hook prompt|session|stop [--json]')
    // A hook must never break the session: any failure prints nothing.
    try {
      const input = JSON.parse((await readStdin()) || '{}')
      const out = await hooks[rest[0]](input)
      const { text = '', stderr = '', exitCode = 0 } = typeof out === 'string' ? { text: out } : out
      // --json: agents that read context from JSON only (Gemini CLI); the others take plain text.
      if (text && flags.json) {
        console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: text } }))
      } else if (text) console.log(text)
      if (stderr) console.error(stderr)
      process.exitCode = exitCode
    } catch {}
  },

  help: () => console.log(HELP),
  version: () => console.log(pkg.version),
}

/** Remote Control's state, from the running daemon (an older one has none: it says to restart it). */
async function printRemote() {
  if (!(await daemonHealth())) return describeRemote(null).forEach((line) => console.log(line))
  const state = await daemonRemote().catch(() => undefined)
  if (state === undefined) return console.log('remote control: the running daemon predates it (`brain daemon restart`)')
  for (const line of describeRemote(state)) console.log(line)
}

function openBrowser(url) {
  const [command, args] =
    process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]]
  start(command, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
}

export async function main(argv) {
  const [name = 'help', ...args] = argv
  const command = commands[name === '--help' || name === '-h' ? 'help' : name === '--version' ? 'version' : name]
  if (!command) throw new BrainError(`unknown command "${name}": brain help`)
  await command(parse(args))
}
