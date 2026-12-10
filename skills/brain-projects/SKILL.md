---
name: brain-projects
description: Work on the owner's project repos from the brain - find a project's clone, hand the work to an agent or a session started in that repo (which follows the repo's own rules), run several repos in parallel, and bring decisions back into the project's note. Use when a request is about a project's code, issues, builds or deploys rather than the notes (travaille sur, corrige dans, regarde le repo, fais-le sur mes projets).
---

# Work on a project from the brain

The brain holds what the code cannot say (why, decisions, status); the code lives in its repo, under that repo's own
rules. The brain session stays light and directs: the work happens in the repo.

## 1. Find it

- `brain projects`: each project note and its clones on this machine (matched by the remotes in the note's
  `repos:`).
- Not cloned here: clone it into the code root the owner's notes give (`me/`), or the first of `brain projects
  --local`'s roots, then say where.
- No note yet: `brain projects --local` lists every clone (`-` for none); a clone of an existing project gets its
  remote added to that note's `repos:`, else create the note (the brain-setup template) before handing work over, so
  its decisions have a home.
- Read the note: decisions, how the owner works on it, where tasks and deploys live.

## 2. Hand it over

Pick by what the work needs:

- **An agent** (the Agent tool): questions, reviews, analysis, small changes. Its brief, complete since it knows
  nothing else: the repo's absolute path; "first read its CLAUDE.md, CLAUDE.local.md and AGENTS.md (and the files
  they import with `@path`), list `.claude/skills/` and read the skills the task matches: inside the repo, its rules
  win over the brain's"; the task and what the note says about it; what to return (findings, files changed,
  commits, decisions taken, open questions).
- **A session in the repo**: substantial work that needs the repo's own setup loaded as when the owner opens it
  (its hooks, skills, permissions, MCP servers: builds, dev servers, commits). Run it in the background from the
  repo: `claude -p "<the same brief>" --model <model>`. Stopped on a permission: give the owner the command, never
  widen permissions yourself.
- **Model**: the owner's rules first; otherwise a fast model to search and read, a balanced one for code changes
  and reviews, the strongest for design and hard debugging. Name it in the brief.
- **Several repos**: one agent or session per repo, all launched together; the brain session waits, then
  consolidates. A change spanning repos says so in each brief, with what the others do.

## 3. In the repo, its rules

Commits, branches, tickets, tests and pushes follow the repo's CLAUDE.md / AGENTS.md. Nothing is pushed or deployed
unless they (or the owner) say so.

## 4. Bring it back

- Into the project's note, the brain-capture way: decisions dated with their why, status changes, where something
  now lives. `updated:` set to today. Never what the code or the repo's docs already say.
- To the owner: a few lines per repo (what was done, what is waiting for them), questions last.
