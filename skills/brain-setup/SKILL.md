---
name: brain-setup
description: Set up or refresh the brain - interview the owner, write me/ and projects/, find the CLIs installed on the machine and fill sources.md. Use when the brain is new or nearly empty, or when asked to set up, onboard, fill or refresh it (configure mon brain, présente-toi, remplis ma mémoire, mets à jour mes projets).
---

# Set up the brain

The goal is a brain an agent can act on from the first session: who the owner is, what they work on, where things
live and which tools reach them. Ask, never guess; write only what the owner confirmed.

## 1. See what is there

- `brain lint`, then list `me/`, `projects/`, `sources.md`. A brain that already has notes: fill the gaps and ask
  before rewriting anything.

## 2. Interview

Short rounds of 3-4 questions, in the owner's language; skip what the notes already answer.

1. Who: the name to use, role, what they do, timezone, the languages they speak and want notes in (that one also
   in `.brain/config.json` as `"language": "French"`: what `brain learn` writes in).
2. How to work with them: tone, level of detail, what to do without asking and what to ask first, pet peeves.
3. What they work on: each project in one line, its status (active, paused, idea), where the code, tasks and
   deploys live.
4. People they work with often (optional): name, role, how they relate to the projects.
5. What they want the brain for: what they keep forgetting, what they repeat to every new session.
6. Which AI agents they use (Claude Code, Codex, Gemini CLI): `agents` in `.brain/config.json` (`brain init` put
   the ones installed here), then `brain sync` installs each one's skills and hooks. Codex asks the owner to trust
   the project's hooks once (`/hooks`).

## 3. Scan, with their go

- Code: `brain projects --local` lists the clones under the usual code folders. Others elsewhere: ask, and record
  them for this machine in `~/.config/brain/config.json` (`{ "codeRoots": ["<dir>", ...] }`). For each clone, read
  its README and package manifest, then propose a project list; the owner picks what goes in.
- Tools: the services the projects use (their remotes, deploy and CI configs, scripts, dependencies) and the ones
  the owner names when asked (hosting, DNS, vault, trackers). Connect each one the brain-connect skill's way (its
  official CLI checked by the owner, their login, a sources.md entry); list the ones waiting for a login.

## 4. Write

- `me/profile.md` (who) and `me/preferences.md` (how to work with them): short, prescriptive, frontmatter as AGENTS.md
  says.
- `projects/<slug>/README.md` for each project kept:

  ```markdown
  ---
  summary: <what it is, in one line>
  type: project
  status: active
  tags: [<stack>, <domain>]
  updated: YYYY-MM-DD
  repos:
    - <each of its repos' clone URL, as `git remote get-url origin` gives it>
  ---
  # <Name>

  <What and why, 2-3 lines.>

  ## Where
  - Code: the repos above (`brain projects` finds their clones on each machine); worked on through brain-projects.
  - Tasks, deploys, monitoring: <tool + the sources.md entry that reads it>

  ## Subjects
  - [[<subject>]]: <one line> (one `projects/<slug>/<subject>.md` per subject, holding its dated decisions:
    `- YYYY-MM-DD: <decision>, because <why> (rejected: <option>)`; its `type: subject`, `type: project` is the
    README's only)
  ```

- `sources.md`: written by the brain-connect steps above; `brain sources --check` passes.

## 5. Finish

- `brain index`, `brain lint` (fix its errors).
- Tell the owner what was written, what is missing, and which CLIs need a login.
- The daemon: offer `brain daemon autostart on` (at login: the viewer, `brain web`, a pull-and-save every 15 minutes
  and the nightly tidying when due); with their go, run it and give them the viewer's URL.
- Backup: the brain commits and pushes itself after each reply. No remote yet (`git remote`): offer to create a
  private one (`gh repo create <owner>/brain-data --private --source . --push`, or their host of choice), never a
  public one; with their go, create it and run `brain backup`. `brain status` shows what is not pushed.
