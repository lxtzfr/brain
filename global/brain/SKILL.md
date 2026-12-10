---
name: brain
description: The owner's memory (their brain), from any project - look up who they are, their other projects, past decisions, preferences, people and tools, and save a fact, decision or idea for later. Use when the owner refers to something decided or known outside this repo, another project, a person, a preference, or says remember or note this (retiens, note dans mon brain, qu'est-ce que j'avais décidé, comme sur mon autre projet).
---
<!-- Managed by `brain sync` (the brain CLI): never edit it, it is rewritten. -->

# The brain, from another project

The brain is a folder of Markdown notes: `brain home` prints where. Inside it, its AGENTS.md rules apply instead of
this skill.

## Look something up

- `brain search <words>`: note paths (relative to `brain home`), titles, summaries. Read only the notes that match;
  never load whole folders. It matches words, not meaning: search in the owner's language (the notes'). Nothing
  fitting: read `<brain home>/_index.md` (every note, one line each) right away and pick by meaning, no retries.
- This repo's own note: `brain search <repo or project name>`, then `projects/<slug>/README.md` (decisions, where
  things live, how the owner works on it).
- Live data (issues, deploys, accounts) is not in notes: the brain's `sources.md` says which CLI reads it. A tool
  not listed there: its official CLI, installed once the owner checked it (package, publisher, docs), and their
  login (the brain's brain-connect skill); never hunt a key in the vault or files to call its API by hand; then add
  it to `sources.md`.

## Save something

- A durable fact, decision or idea (about this project, the owner, a person), or a correction or preference about how
  they want agents to work (a `[brain] this message looks like...` line flags one: save it if it lasts beyond the task
  and no rule of this repo records it): `brain capture "<project>: <what>, because <why>"`, in the owner's language. It lands in the brain's inbox, is saved and pushed at once, and the next tidying files it. Do it
  without asking, then say so in one line.
- A change to a note itself (a decision rewritten, a project's status): edit the note under `brain home` following
  the brain's AGENTS.md, then `brain lint` and `brain backup`.
- Never a secret (password, token, key): `brain capture` refuses one; name the vault item instead.
- The brain itself got in the way (a `brain` command failed or misled): `brain feedback "<what, what would have
  helped>"`, in English, no personal detail.
