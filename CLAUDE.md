# brain

The product: a CLI (`brain`) and skills that turn a folder of Markdown notes into a memory any LLM can read. This
repo is the source; each user's brain is a separate folder (`~/brain`) that `brain init` creates and `brain update`
keeps in sync. Public repo: generic, for anyone.

## Layout

- `bin/brain.mjs` -> `lib/cli.mjs` (commands) -> one module per concern in `lib/` (no barrel).
- `skills/<name>/SKILL.md`: copied into a brain's `.claude/skills/` by `lib/sync.mjs`, tracked by hash in its
  `.brain/manifest.json`.
- `lib/agents.mjs`: what each supported agent reads (skills folder, context file, hooks file and events), from its
  official docs: a change there cites the doc. Adding an agent is an entry there, then its tests.
- `lib/daemon.mjs` (one per machine: `brain daemon run`; its config for the daemon module, below) -> `server.mjs`
  (JSON API, SSE, the viewer's files) and `scheduler.mjs` (jobs per machine, `claude -p` for the tidying);
  `remote.mjs` (keeps `claude remote-control` running); `tray.mjs` (what the Windows tray icon shows, and its menu).
- `src/my-stack/daemon/`: the shared daemon module (the `daemon` verbs, output and exit codes, health, shutdown, Host
  and JSON checks, detached start, restart when stale, log, login item, tray and its base menu), copied in: never
  edited here (its header says where it comes from). `lib/daemon.mjs` gives it brain's config; `lib/cli.mjs` passes
  `runDaemonCommand` only brain's own parts (`run`, `remote`, the status's jobs), `lib/tray.mjs` only brain's tray state
  and items.
- `lib/signal.mjs` (an owner's message that looks like a correction, rule or preference: words only) -> `live.mjs`
  (the learning hint, in every project through the user-level hook `machine.mjs` installs): on every prompt, so
  `bin/brain.mjs` loads only it, never the whole CLI. Tuned on real sessions: precision first.
- `lib/garden.mjs`: the tidying's plan (what `brain-garden` reads, so it never explores: the tokens it costs);
  `status.mjs` says when it is due. `feedback.mjs`: the queue of product feedback, sent as issues here.
- `lib/proc.mjs`: every process the CLI starts (a test checks it), hidden: on Windows the console-less daemon would
  flash a window per `git`. The daemon module starts its own (the daemon, the tray host, a browser), hidden too.
- `web/`: the viewer, TanStack Start in SPA mode + Mantine + TanStack Query, built into `web/build` (git-ignored: in the
  released package; served by the daemon; `web/dist` only prerenders the shell). Its types of the API live in `web/src/api.ts`.
- `global/brain/SKILL.md`: the user-level skill (any project reaches the brain), installed by `lib/machine.mjs`
  from the CLI's commands only, never from `sync()`: tests must not touch the machine.
- `template/`: `agents.md` (the managed block of a brain's AGENTS.md: the rules every agent there follows),
  `gitignore` (managed block), `sources.md` (written once).
- `install.sh` / `install.ps1`: the one-line installers (npm install from GitHub, then `brain init`).
- `docs/`: the showcase page at brain.lxtz.fr (GitHub Pages); its screenshots come from `pnpm screenshots`
  (`scripts/screenshots.mjs`: the real viewer over a made-up brain in a temp folder, `pnpm web:build` first).

## Rules

- Zero runtime dependencies, Node 20+, ESM `.mjs`: the CLI installs in seconds and runs anywhere. The viewer's
  packages are devDependencies: `web/build` is never committed. CI builds it into the released package; in a dev
  clone, the git hooks rebuild it when `web/` changed (`scripts/web-stamp.mjs --stale`).
- The daemon's API stays local: Host header checked, POST JSON only. Live data is pushed (`/api/events`), never polled.
- Generic: no personal data, private project, host or e-mail in any committed file (`pnpm check:leaks`, terms in the
  git-ignored `.leak-terms`). Examples use placeholders (`acme`, `example.com`).
- A fresh clone must work alone: the only copied code committed is `src/my-stack/daemon/` (in the package's
  `files`); any other copy stays local and git-ignored, and nothing committed uses it.
- A brain's files belong to its owner except what sync manages: the `brain-*` skills, the `brain` blocks of AGENTS.md
  and .gitignore, CLAUDE.md's `@AGENTS.md` line, the hook entries in `.claude/settings.json`. Sync never overwrites
  anything else, nor a managed copy edited by hand (unless `--force`).
- Context is the budget: `template/agents.md` is loaded in every session of every brain, the skills' descriptions
  too. Every line there must earn its place; a procedure only some tasks need is a skill.
- Skills: English, frontmatter `name` (folder) + `description` (what, then "Use when..." with the words a request
  would use, French included), imperative body under ~150 lines, `brain-` prefix (it marks them managed).
- A change to a command, a skill or the managed files updates `README.md` (users) in the same commit.
- Releases: every commit that changes what a brain gets (CLI, skills, templates) bumps `package.json`'s version
  (minor: a feature, patch: a fix) and adds its `CHANGELOG.md` section, written for the agent that runs the update:
  what changed for the owner, and a `BREAKING: <what to change in the brain>` line when notes or skills must move.
  Installed brains learn of it on their next session start (a test checks the two versions match). Pushed to `main`,
  a version not released yet is released by CI (`.github/workflows/ci.yml`): tag `v<version>`, `brain.tgz` attached,
  its changelog section as notes; installs and `brain update` take the latest release. Never tag by hand.
- `pnpm test` (node:test, `test/`) covers every command's logic; a bug fixed gets a test.

## Commands

- `pnpm test`, `pnpm check:leaks`, `pnpm typecheck`; `pnpm web:dev` (`porlocal run web`), `pnpm web:build` (then
  `brain daemon restart-if-stale`: it restarts this clone's daemon when its code changed).
- Try the daemon without touching yours: `node bin/brain.mjs daemon dev` from a worktree (or `BRAIN_DEV=1`): a dev
  instance `brain@<branch>` beside it (own port, caches; jobs and Remote Control off unless asked), restarted on every
  change, ended by Ctrl+C or `daemon stop`. Every daemon command from that clone acts on it, never on yours.
  `lib/daemon.mjs` reads `daemon.dev` for what stays off in dev.
- `pnpm link --global`: `brain` on this machine runs this clone (`brain update` then syncs from it, never npm).
- `pnpm setup:hooks` (once per clone): every commit, amend, pull, rebase or branch switch here runs
  `brain sync --commit` on your brain (`$BRAIN_HOME`, else `~/brain`): it always runs what is committed here (in the
  main clone only: a linked worktree's branch never reaches the brain).
  A commit that changes what a brain gets still bumps the version (the changelog is printed then).

## Task index

| When you... | Do |
|-------------|----|
| add a command | a module in `lib/`, its entry in `lib/cli.mjs` (and `HELP`), a test, a line in `README.md` |
| add or change a skill | `skills/<name>/SKILL.md`; try it in a brain after `brain sync` |
| change what every agent in a brain must do | `template/agents.md`, kept short |
| change the viewer | `web/src/routes/*` (one per page), `web/src/api.ts`; `pnpm web:build`, check it in a browser |
| add a scheduled job | `jobsFor` in `lib/scheduler.mjs`, a default in `SCHEDULE_DEFAULTS`, a test, the README's job table |
| change a managed file's handling | `lib/sync.mjs` + `test/sync.test.mjs`: never touch user-owned content |
