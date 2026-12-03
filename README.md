# brain

Your memory, in a folder any LLM can read: Markdown notes about you, your projects, people and ideas, plus skills that
teach an agent (Claude Code, Codex, Gemini CLI, Cursor...) to search it, fill it and keep it tidy.

- **No duplicated data**: live data stays in its app. The brain records which CLI reads it (`gh`, `wrangler`, `bw`...)
  in `sources.md`, and agents run those commands.
- **Light sessions**: nothing is loaded up front but a short `AGENTS.md`. A hook adds the paths of the notes matching
  each prompt; skills load only when a request matches them.
- **Tidies itself**: agents save what you tell them without asking, and a background agent files, merges and
  prunes it when it is due.
- **No secrets**: `brain lint` and a pre-commit hook refuse tokens, keys and passwords; notes name the vault item.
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
| `brain search <words>` | notes ranked by path, title, tags, summary, body (`--json`, `--limit n`) |
| `brain capture <text>` | append to today's inbox, filed later by an agent |
| `brain index` | regenerate `_index.md` |
| `brain lint` | possible secrets, missing frontmatter, broken links, duplicate titles |
| `brain status` | inbox items, lint problems, days since the last tidying, whether it is due |
| `brain garden --done` | record a tidying (the `brain-garden` skill's last step) |

## A brain

```
~/brain
├─ AGENTS.md          rules for every agent (a managed block, then yours); CLAUDE.md imports it
├─ sources.md         tools and CLIs, how to read them
├─ me/                you: profile, preferences
├─ projects/<slug>/   one README.md per project: what, status, decisions, where things live
├─ people/  notes/    everything else; notes/inbox/ for raw captures
├─ _index.md          generated
└─ .claude/           skills (brain-* are managed) and hooks
```

Skills shipped: `brain-setup` (interview, projects, CLIs), `brain-capture` (file something in the right note),
`brain-skill` (turn a workflow into your own skill), `brain-garden` (file the inbox, review recent saves, merge,
split, link, commit). Tidying runs by itself: when a session starts and the inbox holds 10 items or the last
tidying is a week old, the agent runs `brain-garden` in the background. Your own skills have no `brain-` prefix: `brain update` never
touches them, nor anything outside the managed files. A managed skill you edit is kept as is (`--force` overwrites).

## Updates

Nothing to remember: when a session starts in the brain, the hook checks (once a day) whether a newer version is
published, and the agent runs `brain update` in the background, applies what the [changelog](CHANGELOG.md) says and
commits. On a second machine, a brain pulled from git that is newer than the local CLI is never downgraded: `brain
sync` refuses until `brain update` brings the CLI up.

## Contributing

`pnpm test`, `pnpm check:leaks`; `pnpm link --global` makes `brain` run your clone, and `pnpm setup:hooks` syncs your
brain from it on every commit. Rules: [`CLAUDE.md`](CLAUDE.md).

## License

MIT
