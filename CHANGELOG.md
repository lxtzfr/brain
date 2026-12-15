# Changelog

What each version brings to a brain. `brain update` prints the sections between the brain's version and the new one,
for the agent running it: a `BREAKING:` line says what to change in the brain, and the agent does it.

## 0.25.2

- The viewer and the tray icon say Brain (the tray menu: Open Brain); commands, folders and logs keep `brain`.
  Nothing to change in the brain.

## 0.25.1

- The brain's own Claude Code hooks (`.claude/settings.json`: prompt notes, session chores, autosave) are as light as
  the user-level one: one entry (`bin/brain.mjs hook ...`) that loads only what each hook needs, run as
  `node <CLI> hook ...` (no shell nor `brain` shim). The prompt hook takes about half the time (~200 ms down to
  ~100 ms here). No behaviour change; `brain sync` rewrites the brain's `.claude/settings.json` (git-ignored, per
  machine). Codex and Gemini CLI hooks keep their `brain hook ...` command lines.

## 0.25.0

- The brain learns during the conversation, no longer at night: when your message looks like a correction, a rule or
  a preference (French and English cues: "non, ...", "pas comme ça", "jamais", "arrête de", "je préfère", "from now
  on", "never push"...; no model call, a few microseconds), the prompt hook adds one line telling the agent to save it
  in the brain right away if it lasts beyond the task (`brain-capture`: the right note, dated, with the why). Most
  messages, requests, get nothing.
- In every project, not only the brain: `brain sync` / `brain update` add a user-level Claude Code hook to
  `~/.claude/settings.json` (merged with your own hooks, run in exec form: about the cost of starting Node). Outside
  the brain it only gives that hint (saved with `brain capture` through the user-level `brain` skill); the brain's
  chores (pull, tidying, autosave) stay in the brain. `brain hooks uninstall` removes it and keeps it off on this
  machine, `brain hooks install` puts it back.
- The daemon's nightly `learn` job is gone (`learn`, `learnModel`, `learnBudget` in `schedule` are ignored).
  `brain learn` stays, by hand, to catch up on past sessions: its first run on a machine reads the last week.

## 0.24.0

- `brain learn` keeps only facts useful to later sessions on other tasks: corrections and their why, decisions with a
  lasting effect, preferences and habits, your tools, accounts and infrastructure, what a project is (its stack, its
  rules). The model and the review tag each fact with its scope (owner, setup, project, feature, task), and the
  details of one part of a project or of one task (a pin, a material, an address, how one module works) are dropped;
  `--dry-run` lists them as `task`.
- Notes in another language than the brain's (`"language"` in `.brain/config.json`) are translated by the tidying, a
  few per run (the ones untouched longest first), keeping links, frontmatter keys, code and commands as they are:
  `brain garden --plan` lists them, the `brain-garden` skill translates them, and the nightly tidying runs while some
  wait. Nothing happens when `language` is not set.

## 0.23.0

- `brain learn`: the brain learns about you from your agent sessions, not only when an agent remembers to save. It reads
  this machine's Claude Code sessions new or grown since its last run (never before the daemon first started learning
  on this machine: no backlog; `--since 7d` reads further back by hand), keeps only your
  own messages and the agent's words around them (never tool calls or their output), and has a small model
  (`claude -p --model haiku`, no tools, nothing saved) find durable facts: your corrections to agents and why,
  decisions, preferences and habits, what blocked an agent. A last call merges rewordings and drops what your notes
  already say. Facts are written in your notes' language (`"language"` in `.brain/config.json`, else the one most
  notes are in). Each new fact goes to `notes/inbox/<date>-learned.md` with its source (and `check <note>` when it may
  update or contradict that note: named only when it is close enough, a project's own notes for a fact naming it);
  a fact holding a possible secret is dropped. `--dry-run` prints them only,
  `--since 7d` rereads a period.
- The daemon runs it every night at 02:30, before the tidying (`learn`, `learnModel`, `learnBudget` in `schedule`;
  `"learn": 0` turns it off). The `brain-garden` skill files learned items like any capture and turns uncertain
  (`learned?`) or contradicting ones into questions in its report.

## 0.22.0

- `brain search`, the prompt hint and the viewer's search are more tolerant: accent- and case-insensitive as before,
  plus light stemming for French and English (plurals, verb and noun endings: "rangé", "rangement", "ranger" meet;
  so do "notes"/"note" and "tidying"/"tidy"), and prefix matching only for longer words.
- The rules agents follow (the `brain` block of AGENTS.md and the user-level `brain` skill) say: when `brain search`
  finds nothing fitting, read `_index.md` at once and pick by meaning, instead of retrying with other word sets.

## 0.21.0

- A project note may name several repos: `repos:` in its frontmatter, a list of clone URLs (`repo:` still works).
  `brain projects` lists each project with all its clones; `--local` now maps each clone to its project's README
  (it could pick a subject note of the project).
- The viewer's Projects page shows a row per project with a card per repo (path to copy, forge link, current branch,
  last activity), then the clones no note claims, each with a prompt to copy to start its note or file it under a
  project. The Sources page shows compact cards, each tool's access checked on opening, its commands on click.
- `brain lint` warns on a subject note typed `project` (only the project's README is) and on a `repos:` entry that is
  not a git remote.
- BREAKING: in each project README, list every remote of the project in `repos:` (`repo:` can stay for the first);
  set `type: subject` on the notes under `projects/<slug>/` other than the README that say `type: project`.

## 0.20.1

- Remote Control's log (`~/.cache/brain/logs/remote-control.log`) no longer grows without bound: its screen redraws are
  written once (ANSI codes stripped, a changed line kept) and the file moves to `remote-control.old.log` past 1 MB while
  the daemon runs. Nothing to change in a brain; the old log can be deleted.

## 0.20.0

- `brain daemon dev`: for brain's own developers, a dev instance of a clone's code runs beside the machine's daemon
  (`brain@<branch>`, its own port and caches, a marked tray icon, never at login), restarted on every change; its
  scheduled jobs and Remote Control stay off unless run by hand. From a clone other than the one the daemon runs
  (or with `BRAIN_DEV=1`), every `brain daemon` command acts on that dev instance; `restart` there no longer moves the
  machine's daemon (`BRAIN_DEV=0 brain daemon restart` does). Every daemon command says when the machine's daemon runs
  from a folder that no longer exists. Nothing to change in a brain.

## 0.19.1

- A `brain` command run from a git hook of another repository (a clone's commit hook, a worktree's included) now
  always commits and pushes in the brain, never in the repository that ran the hook. Nothing to change in a brain.

## 0.19.0

- The daemon is driven like every other local daemon: every `brain daemon` command (and `brain web`) first restarts a
  daemon running older code, `brain daemon status` exits 3 when the daemon is stopped (it used to exit 0) and says
  when the login item is outdated (`brain daemon autostart on` rewrites it, and now also starts the daemon). The tray
  menu gains Open log and Restart. The log stays `~/.cache/brain/daemon.log`, now kept under 5 MB (one previous file
  kept), and honours `XDG_CACHE_HOME`. This update restarts a running daemon once. Nothing to change in a brain's notes.

## 0.18.0

- The daemon runs on a shared daemon module: same viewer, jobs, tray icon and login item, and it now also restarts
  when the CLI's code changed without a new version (a developer's clone, a rebuilt viewer), not only after an
  update or for another brain. New: `brain daemon restart-if-stale`, and `brain daemon log` (its log file's path).
  A daemon busy for a few seconds is no longer taken for stopped (never started twice), and a daemon running another
  install's or clone's code is left alone by `restart-if-stale` (`brain daemon restart` moves it).
  `/api/health` also gives the daemon's `name`, `buildId`, `port`, `startedAt` and `codeDir`. The macOS and Linux login items
  now write the daemon's output to its log (run `brain daemon autostart on` again to get it; the old item keeps
  working). This update restarts a running daemon once. Nothing to change in a brain's notes.

## 0.17.1

- The viewer's Remote Control panel shows "Open" and a copy button instead of the whole claude.ai/code link, and no
  longer its PID. Nothing to change in a brain's notes.

## 0.17.0

- Chat with the brain from the phone: `brain daemon remote on` (or the switch on the viewer's home page) has the
  daemon keep Claude Code's Remote Control running in the brain (`claude remote-control --name brain --spawn
  worktree`), restarted when it exits. Off by default, per machine. `brain daemon status` and the home page show its
  state and claude.ai/code link, and the fix when it cannot start (for "Workspace not trusted": run `claude` once in
  the brain's folder and accept). Nothing to change in a brain's notes.

## 0.16.0

- The viewer's inbox notes can be edited where they are read: each capture of an inbox note's page has a delete
  button, and the note can be deleted whole (each deletion is committed). A note left without any capture goes with
  its last one. Nothing to change in a brain's notes.

## 0.15.1

- Two subjects in one note are split however short the note; never one file per decision or date (a decision
  replaced is rewritten: git keeps the old one). The tidying plan now lists project READMEs still holding dated
  decisions, to move into subject notes.

## 0.15.0

- Smaller notes: one subject per note, under 80 lines (agents read a matching note whole). A project's README is its
  hub (what, status, where, links); each subject gets `projects/<slug>/<subject>.md` with its state and dated
  decisions. Tidying splits a note from 80 lines (was 200).
- `[[slug]]` finds a note of the linking note's folder first: a project's subjects link each other by name.
  BREAKING: a project README holding several subjects' decisions: split it into `projects/<slug>/<subject>.md` notes,
  one per subject, linked from the README (or leave it to the next tidying).

## 0.14.1

- The CLI now installs from GitHub releases (`brain.tgz`, built by CI with the viewer inside) instead of the
  repository, which no longer holds the viewer's build. `brain update` and the installers take the latest release;
  `brain update --check` reads it.
  BREAKING: a CLI installed from the repository before 0.14.1 updates itself from the repository once more, without
  the viewer (`brain web` says "not built"): run `brain update` a second time, it then installs the release.

## 0.14.0

- Todos: a todo is `- [ ] <text> due:YYYY-MM-DD` (date optional) in its project's tracker or note, else
  `notes/todo.md` (AGENTS.md, brain-capture). The viewer's new Todos page lists every checkbox line of the notes
  (not the inbox), late, today, coming then undated, to check off, delete or add; each change is committed.
  BREAKING: todos already written with another date format (`deadline 2026-12-04`, `(due Friday)`): rewrite them
  as `due:YYYY-MM-DD`, an absolute date.

## 0.13.2

- Viewer: clicking a note in the graph opens it again (a drag still only moves the graph).

## 0.13.1

- Shortest path: a tool not in `sources.md` gets its official CLI, installed once the owner checked it (package,
  publisher, docs), and the owner's login (brain-connect),
  never a key hunted in the vault or files to call its API by hand; a task that took a detour records the direct way
  at once (`sources.md`, the project's note). In AGENTS.md and in the `brain` skill other projects use.
- brain-connect and brain-setup no longer list CLIs (such a list ages: Cloudflare's is now `cf`, not `wrangler`):
  the official CLI is found in the vendor's docs at the time. An access check must fail when logged out (some
  status commands exit 0: then a small read). A `cloudflare` section in sources.md on a global wrangler: move it
  to `cf` (`npm i -g cf`, `cf auth login`, check `cf zones list`).

## 0.13.0

- Tidying costs fewer tokens: `brain garden --plan` lists the work (inbox, notes saved since the last tidying, lint,
  notes to split, projects to archive or ask about, the oldest notes to reread), and the agent reads only those. It
  is due on a full inbox, after a week with saves, or after a month; a week of nothing no longer starts an agent, nor
  does an empty plan. The nightly run uses Sonnet (`gardenModel` in the machine's `schedule`).
- Tidying now archives projects unchanged for 6 months (`status: archived`) and rereads the 5 notes longest unread
  each time, dropping what is no longer true; a note deleted is named in the report (git keeps it).
- `brain feedback`: agents queue what got in the way of the brain itself; the tidying asks the owner whether to send
  the queue as issues to the brain's repository (`brain feedback --send`, with `gh`).

## 0.12.0

- Windows: a tray icon (the brain logo) while the daemon runs (synced, running or failed at a glance; click to open the viewer; run a
  job now or stop the daemon from its menu; a notification when a job fails or the tidying is done). `"tray": false`
  in ~/.config/brain/config.json turns it off.
- To the agent running this update: tell the owner in one line that the brain now has a tray icon, under the `^` of
  the taskbar until they drag it out.

## 0.11.1

- Windows: the daemon no longer flashes a terminal window each time it runs git (every 15 minutes) or checks a tool.

## 0.11.0

- The viewer is redesigned: a home page (capture, what needs attention, recent notes, the last tidying report,
  automations, the brain's history), a notes tree in the sidebar, notes with their neighbourhood graph, links in and
  out and properties, a `Ctrl K` palette (search, pages, capture, sync now), light and dark themes.

## 0.10.0

- A daemon per machine with a web viewer: `brain web` opens it (notes with links and backlinks, search, links graph,
  projects, sources and their checks, inbox, lint, a capture box), live as notes change. `brain daemon
  start|stop|status`, `brain daemon autostart on` to start it at login. It stays on 127.0.0.1.
- Scheduled jobs in the daemon (`schedule` in ~/.config/brain/config.json): `brain backup --pull` every 15 minutes,
  and the tidying at 03:00 when due, run unattended by `claude -p`; its report (`.brain/reports/`) is relayed by the
  next session start. One machine tidies per night.
- `brain backup --pull` pulls before saving. `brain update` and `brain sync` restart a daemon running an older version.
- To the agent running this update: tell the owner in one line that `brain web` opens the viewer, and offer
  `brain daemon autostart on` (pull-and-save every 15 minutes, nightly tidying).

## 0.9.1

- Search rule: agents search in the notes' language (the owner's, whatever the conversation's) and retry with
  synonyms before concluding the brain does not know; captures from other projects are written in the owner's
  language too.

## 0.9.0

- Other agents: `agents` in `.brain/config.json` (`brain init` lists the ones installed; Claude Code by default).
  Codex and Gemini CLI get the `brain-*` skills in `.agents/skills`, their hooks (Codex: `.codex/hooks.json`, trusted
  once with `/hooks`; Gemini CLI: `.gemini/settings.json`, `--json` output) and Gemini CLI a `GEMINI.md` importing
  AGENTS.md; the user-level `brain` skill goes to `~/.agents/skills` for them. Dropping an agent removes what was
  installed for it.
- Agents without the brain's hooks (Cursor and others reading AGENTS.md) are told to run `brain status`,
  `brain search` and `brain backup` themselves. Cursor-specific skills and hooks are not installed: its docs could
  not be checked.

## 0.8.0

- `brain-projects` skill: work on a project from the brain by handing it to an agent (questions, reviews, small
  changes) or to a session started in the repo with `claude -p` (its own hooks, skills and permissions), one per repo
  in parallel; inside a repo its rules win; decisions come back into the project's note.
- `brain projects [--local]`: each project note with its clone on this machine, matched by the note's `repo:` URL
  (any form: ssh, https, scp-like); `--local` lists every clone under the code roots (`codeRoots` in
  `~/.config/brain/config.json`, else the usual folders).
- Project notes carry `repo:` (the clone URL) instead of a machine path: `brain-setup` writes it.

## 0.7.0

- The brain from any project: a user-level `brain` skill (`~/.claude/skills/brain`, installed by `brain sync`) lets
  any session search the brain and save to it. A `brain` skill of the owner's own is never touched; opt out with
  `{ "globalSkill": false }` in `.brain/config.json`.
- The machine remembers its brain (`brain init` / `sync`), so `brain` commands work from any folder; `brain home`
  prints where it is.
- `brain capture` saves and pushes at once (no brain session needed behind it), and refuses a possible secret.

## 0.6.0

- `brain-connect` skill: connects a tool through its official CLI (installs it, the owner logs in, the read and
  write commands go in `sources.md`); a tool without a CLI gets a small Node CLI in `tools/`, its token read from the
  vault at run time. `brain-setup` connects the CLIs it finds this way; `brain-garden` reports tools logged out.
- `brain sources [--check]`: the tools in `sources.md`, and each one's access check run in parallel (ok, login needed,
  CLI missing).
- Notes and `sources.md` written with Windows line endings (CRLF) are read correctly.

## 0.5.0

- Autosave: after each reply in a brain session (Claude Code `Stop` hook), every change is committed
  (`brain: save <files>`) and pushed in the background when the brain has a remote; a commit refused for a secret
  goes back to the agent to fix. Agents never ask to save, commit or push any more.
- Session start pulls what another machine pushed (`git pull --rebase`); a conflict is rolled back and handed to a
  background agent.
- `brain backup [--no-push]`; `brain status` shows unsaved files and commits to push or pull; `brain sync --commit`
  pushes too. Opt out in `.brain/config.json`: `{ "autoSave": false }` or `{ "autoPush": false }`.
- No remote yet: `brain-setup` offers to create a private one.

## 0.4.0

- Secrets: `brain lint` reports a possible secret (tokens, API keys, private keys, URL passwords, assigned
  passwords) as an error, never showing it; a pre-commit hook in the brain (`brain secrets --staged`, installed by
  sync, per machine) refuses a commit that adds one. Remove the value and name the vault item instead.

## 0.3.0

- `brain sync --commit` / `brain update --commit`: commit the managed files that changed, and only them (the
  owner's work in progress stays out). Session-start updates use it.
- For brain developers: `pnpm setup:hooks` in the clone makes every commit, amend, pull, rebase or branch switch
  sync the developer's brain from the clone and commit it there.

## 0.2.0

- `brain-garden` skill: tidies the brain (files the inbox, reviews recent saves, merges, splits, links, commits).
  A session start asks for it in the background once 10 inbox items wait or a week passed (`brain status`).
- Agents save durable facts the owner states without asking, and say so in one line.
- Updates: a session start says when a newer version is published (checked once a day) or when the brain lags behind
  the CLI; the agent runs `brain update` / `brain sync` in the background. `brain update --check` asks now.
- `brain sync` refuses a CLI older than the brain (a brain synced on another machine is never downgraded).

## 0.1.0

- `brain` CLI: `init`, `update`, `sync`, `search`, `capture`, `index`, `lint`, and the prompt hook.
- Skills `brain-setup`, `brain-capture`, `brain-skill`.
