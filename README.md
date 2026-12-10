# brain

Your memory, in a folder any LLM can read: Markdown notes about you, your projects, people and ideas, plus skills that
teach an agent (Claude Code, Codex, Gemini CLI, Cursor...) to search it, fill it and keep it tidy.

**[brain.lxtz.fr](https://brain.lxtz.fr)**: a tour of the viewer.

- **No duplicated data**: live data stays in its app. The brain records which CLI reads it (`gh`, `cf`, `bw`...)
  in `sources.md`, and agents run those commands. A tool not there yet gets its official CLI, installed once you checked it, never a
  key dug out of your vault; a task that took a detour leaves the direct way behind for the next session.
- **Light sessions**: nothing is loaded up front but a short `AGENTS.md`. A hook adds the paths of the notes matching
  each prompt; skills load only when a request matches them.
- **Learns as you talk**: when a message of yours looks like a correction, a rule or a preference ("non, pas comme
  ça", "jamais sans me demander", "from now on..."), a hook tells the agent to save it if it lasts beyond the task:
  local word cues, no model call, in every project's Claude Code sessions (`brain hooks`), not only the brain's.
- **Tidies itself**: agents save what you tell them without asking, and a background agent files, merges and
  prunes it when it is due.
- **No secrets**: `brain lint` and a pre-commit hook refuse tokens, keys and passwords; notes name the vault item.
- **Saves itself**: after each reply, changes are committed and pushed to your (private) remote; a session starts
  by pulling what another machine pushed. Opt out in `.brain/config.json` (`autoSave`, `autoPush`).
- **A viewer and a daemon**: `brain web` opens your notes, their links graph, search, projects and tools in the
  browser; the same daemon pulls and saves every 15 minutes, tidies at night when it is due, and shows a tray icon
  on Windows.
- **Yours**: plain files in a git repository you push wherever you want, or nowhere.

## Install

Needs Node.js 20+.

```sh
# macOS, Linux, WSL
curl -fsSL https://raw.githubusercontent.com/lxtzfr/brain/main/install.sh | sh
```

```powershell
# Windows
irm https://raw.githubusercontent.com/lxtzfr/brain/main/install.ps1 | iex
```

This installs the `brain` CLI and creates `~/brain` (set `BRAIN_HOME` for another folder). Then open a session there
(`cd ~/brain && claude`) and say "set up my brain": the agent interviews you, lists your projects and finds the CLIs
on your machine.

## Commands

| Command | What |
|---------|------|
| `brain init [dir]` | create a brain (default `~/brain`) |
| `brain update [--force]` | update the CLI, then the brain's managed files, and print the changelog |
| `brain update --check` | whether a newer version is published |
| `brain sync [--force]` | update the managed files from the installed CLI |
| `… --commit` | with `update` or `sync`: commit the managed files that changed in the brain, and only them |
| `brain search <words>` | notes ranked by path, title, tags, summary, body; accent-, case- and inflection-tolerant, French and English (`--json`, `--limit n`) |
| `brain home` | the brain's path, from any folder |
| `brain capture <text>` | append to today's inbox, saved and pushed at once, filed later by an agent |
| `brain hooks [install|uninstall]` | the user-level Claude Code hook (`~/.claude/settings.json`, merged with your own hooks): in every project, when your message looks like a correction, rule or preference, a one-line hint to save it in the brain; silent otherwise, and in the brain itself (its own hooks do it there). On by default, kept by `brain update`; `uninstall` keeps it off on this machine |
| `brain learn [--since 7d] [--dry-run]` | by hand (learning is live, see `brain hooks`), to catch up on past sessions: facts about you that help any later session (your corrections to agents, lasting decisions, preferences, your tools and accounts, what a project is; never the details of one task) from this machine's Claude Code sessions, new or grown since the last run (the first: the last week, `--since` reads further back), found by a small model (`haiku`) into `notes/inbox/<date>-learned.md`, in your notes' language (`language` in `.brain/config.json`, else the one most notes are in); `--dry-run` only prints them |
| `brain index` | regenerate `_index.md` |
| `brain lint` | possible secrets, missing frontmatter, broken links, duplicate titles |
| `brain status` | inbox items, lint problems, last tidying, unsaved files, commits to push or pull |
| `brain sources [--check]` | the tools in `sources.md`; `--check` runs their access checks |
| `brain projects [--local]` | project notes and their clones on this machine (the remotes in a note's `repos:`); `--local`: every clone, with its note |
| `brain backup [--pull] [--no-push]` | commit every change (secrets refused) and push; the Stop hook runs it after each reply; `--pull` first brings other machines' changes |
| `brain web` | open the viewer (starts the daemon if needed) |
| `brain daemon start|stop|restart|status|log` | the machine's daemon: viewer, scheduled jobs; `log`: its log file; `status` exits 3 when it is stopped |
| `brain daemon restart-if-stale` | restart a running daemon on older code (version, build) or serving another brain |
| `brain daemon autostart [on|off]` | start the daemon at login |
| `brain daemon remote [on|off]` | the daemon keeps Claude Code's Remote Control running in the brain: chat with it from claude.ai/code or the Claude app |
| `brain garden --plan` | the tidying's work list: inbox, recent saves, lint, notes to split, projects to archive, old notes to reread, notes to translate into your `language` (a few per run) |
| `brain garden --done` | record a tidying (the `brain-garden` skill's last step) |
| `brain feedback <text>` | queue what got in the way of the brain itself; `--list`, `--send` (issues on this repository with `gh`, once you agree) |

## A brain

```
~/brain
├─ AGENTS.md          rules for every agent (a managed block, then yours); CLAUDE.md imports it
├─ sources.md         tools and CLIs, how to read them
├─ me/                you: profile, preferences
├─ projects/<slug>/   README.md per project (what, status, where things live), one note per subject
├─ people/  notes/    everything else; notes/inbox/ for raw captures
├─ _index.md          generated
└─ .claude/           skills (brain-* are managed) and hooks (prompt hints, learning hint, session chores, autosave; Claude Code's run
                       as `node <CLI> hook ...`: no shell, each loads only what it needs)
```

Skills shipped: `brain-setup` (interview, projects, CLIs), `brain-capture` (file something in the right note),
`brain-connect` (reach a tool through its CLI, or a small one when it has none), `brain-projects` (hand work on a repo to an agent
or a session started there, bring decisions back), `brain-skill` (turn a workflow into your own skill), `brain-garden` (file the inbox, review recent saves, merge,
split, link, translate notes not in your `language`, archive projects unchanged for 6 months, reread the oldest notes and drop what is no longer true,
commit). Tidying runs by itself: when a session starts and the inbox holds 10 items, a week passed with saves, or a
month passed, the agent runs `brain-garden` in the background. It reads only what `brain garden --plan` names, and
nothing starts when the plan is empty.

The brain improves itself: when the CLI, a rule or a `brain-*` skill gets in the way, the agent queues it with
`brain feedback`; the tidying asks you whether to send the queue as issues to this repository, whose fixes come back
with `brain update`. Your own skills have no `brain-` prefix: `brain update` never
touches them, nor anything outside the managed files. A managed skill you edit is kept as is (`--force` overwrites).

## Agents

AGENTS.md is the shared rulebook, read by most agents. `agents` in `.brain/config.json` says which ones the brain
sets up further (`brain init` fills it with those installed; then `brain sync`):

| Agent | Skills | Hooks (prompt hints, session chores, autosave) |
|-------|--------|------|
| `claude` (Claude Code) | `.claude/skills` | `.claude/settings.json` |
| `codex` (Codex) | `.agents/skills` | `.codex/hooks.json` (trust it once with `/hooks`) |
| `gemini` (Gemini CLI) | `.agents/skills`, `GEMINI.md` imports AGENTS.md | `.gemini/settings.json` |

Any other agent that reads AGENTS.md runs `brain status`, `brain search` and `brain backup` itself, as AGENTS.md
tells it.

## Viewer and daemon

`brain web` starts the daemon (one per machine, on `127.0.0.1:3201`, reachable from this machine only) and opens
the viewer: a home page (a capture box, what needs attention, recent notes, the last tidying report, scheduled jobs,
the brain's history), every note rendered with its links, backlinks and neighbourhood (an inbox note's captures can be deleted there), a notes tree, search
(`Ctrl K` anywhere: notes, pages, actions), a graph of the `[[links]]`, projects with their repos (path, forge, branch; the
clones no note claims last, with a prompt to start one), the tools of `sources.md` with their access state at a glance, and the todos: every `- [ ]` line of the notes (`due:YYYY-MM-DD`
sorts them: late, today, coming), to check off, delete or add (to `notes/todo.md`), each change committed. Light and dark. Pages update as notes change on disk.

The daemon also runs, per machine (`schedule` in `~/.config/brain/config.json`, `0` or `false` turns a job off):

| Job | Default | What |
|-----|---------|------|
| `sync` | every 15 min | `brain backup --pull`: what other machines pushed comes in, what changed here goes out |
| `garden` | `"03:00"`, when due or notes wait to be translated | `claude -p` runs `brain-garden` unattended (model: `gardenModel`, `"sonnet"`; `"default"` for your account's); its report reaches your next session |

The tidying files captures and learned facts (`brain learn`) alike; one marked uncertain, or that contradicts the note it names,
becomes a question in its report, never a decision. Only one machine tidies a night (a lock in `.brain/state.json`, pushed first). `brain daemon autostart on` starts the
daemon at login (Startup folder on Windows, LaunchAgent on macOS, systemd user service on Linux; `status` says when
that item is outdated, `autostart on` rewrites it); `brain update`, `brain sync`, `brain web` and every `brain daemon`
command restart it when it runs older code (another version or build) or serves another brain. Its port:
`BRAIN_PORT`, or `port` in the same config file; its log: `brain daemon log` (`~/.cache/brain/daemon.log`, kept under
5 MB with one previous file).

Working on brain itself: `brain daemon dev` in a clone other than the one running your daemon (or with `BRAIN_DEV=1`)
runs a dev instance beside it, `brain@<branch>` with its own port and caches, restarted on every change of the code;
its scheduled jobs and Remote Control stay off unless you run them, and it never starts at login.

On Windows the daemon shows a tray icon while it runs: its state (synced, running, failed), a click opens the viewer,
the menu runs a job now, opens the log, restarts or stops the daemon, and a notification says when a job fails or the
tidying is done. Windows 11 first
puts it under the `^` of the taskbar: drag it out to keep it in sight. `"tray": false` in the same config file turns
it off.

### Remote Control: the brain from your phone

`brain daemon remote on` (or the switch on the viewer's home page) has the daemon run Claude Code's Remote Control in
the brain, `claude remote-control --name brain --spawn worktree`: open the `brain` environment in claude.ai/code or
the Claude app and chat with your brain on your subscription, no API key. Off by default, per machine
(`"remoteControl": { "enabled": true, "name": "brain", "spawn": "worktree" }` in `~/.config/brain/config.json`).

The daemon restarts it when it exits (5 s, doubling up to 10 min) and stops it with itself. `brain daemon status`
and the home page show its state, PID and claude.ai/code link; its output goes to `~/.cache/brain/logs/remote-control.log` (screen redraws logged once, ANSI stripped, capped at 1 MB, one `.old.log` kept).
A failure retrying cannot fix stops it and says the fix: `claude` not installed or logged out, Remote Control disabled
for the account, or "Workspace not trusted": run `claude` once in the brain's folder and accept the trust dialog
(on Windows the folder's key in `~/.claude.json` needs an upper-case drive letter, `C:/...`), then
`brain daemon remote on` again.

## From any project

`brain sync` installs one small user-level skill, `brain` (`~/.claude/skills/brain`): a session in any repo can
search your brain (`brain search`) and save to it (`brain capture`), at the cost of one skill description in its
context. Turn it off with `{ "globalSkill": false }` in `.brain/config.json`.

## Updates

Nothing to remember: when a session starts in the brain, the hook checks (once a day) whether a newer version is
published, and the agent runs `brain update` in the background, applies what the [changelog](CHANGELOG.md) says and
commits. On a second machine, a brain pulled from git that is newer than the local CLI is never downgraded: `brain
sync` refuses until `brain update` brings the CLI up.

## Contributing

`pnpm test`, `pnpm check:leaks`, `pnpm typecheck`; the viewer: `pnpm web:dev` (Vite on `WEB_PORT`, 3200, `/api`
proxied to the daemon), `pnpm web:build` builds it (git-ignored; the git hooks rebuild it when `web/` changed). Pushing a new version to
`main` releases it: CI tests, builds the viewer and attaches the packed CLI to a `v<version>` release, which the
installers and `brain update` install. `pnpm link --global` makes `brain` run your clone, and `pnpm setup:hooks` syncs your
brain from it on every commit. Rules: [`CLAUDE.md`](CLAUDE.md).

## License

MIT
