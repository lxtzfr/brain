---
name: brain-connect
description: Connect a tool to the brain through its CLI - find and install its official CLI, have the owner log in, find the read commands worth knowing, and record them in sources.md; a tool without a CLI gets a small Node CLI whose key comes from the vault. Use when the owner wants the brain to reach a tool, app or service (GitHub, Cloudflare, Bitwarden, Vercel, Stripe, Notion...), or a check says a CLI is missing or logged out (connecte, branche, ajoute l'outil, utilise la CLI de).
---

# Connect a tool

The brain never copies a tool's data: it records how to read it. `sources.md` is that record; `brain sources
--check` runs every tool's access check.

## 1. Is it there already?

`brain sources --check`. Listed and `ok`: nothing to do but add the commands the owner now needs (step 4).
`LOGIN`: step 3. `MISSING`: step 2.

## 2. The CLI

- The tool's **official** CLI, as its docs name it today (a web search, never memory: vendors replace their CLIs),
  published by the vendor itself (npm maintainers, its GitHub org). A well-maintained community CLI only when there
  is no official one, named as such.
- Not installed: the owner checks it first. Show them the package, who publishes it (npm maintainers, the
  vendor's GitHub org) and the vendor's docs page naming it, with the install command for this OS (`npm i -g`,
  `brew`, `winget`, `scoop`, the vendor's installer). Install on their yes, then check `<cli> --version`.
- No CLI at all, but an API: step 5.

## 3. Log in: the owner does it

- Never ask for, type or store a password or token. The owner runs the CLI's own login (`gh auth login` or its
  equivalent), in their terminal or in the session with `! <command>`; its credentials stay in the CLI's store.
- A tool that only takes a token: it goes in the owner's vault (Bitwarden, 1Password...), named the way their vault
  already names items; the CLI reads it from an environment variable or the vault command at run time.
- Then the access check, read-only (`gh auth status`). It must fail when logged out: try it before recording it.
  Some status commands exit 0 logged out: then a small read that needs the login (list the account's projects).

## 4. Record it in sources.md

Find the read commands the owner will need (`<cli> --help`, `<cli> <group> --help`), and try one or two on real data
before writing them. Then one section, kept short:

```markdown
## <tool>
cli: <command> (how it is installed; login: <its login command>)
check: <read-only command that fails when logged out>
read: <commands run freely, with their placeholders>
write (ask first): <commands that change, deploy, delete, pay or send>
account: <the account or org the owner uses; several: which one when>
secret: <vault item holding a token, when the CLI needs one; never the token>
```

- `read`: run freely. `write (ask first)`: anything that changes, deploys, deletes, pays or sends: ask first, unless
  the owner's rules (AGENTS.md, below the managed block) allow it.
- A tool used by one project: mention it in that project's note too (`[[sources]]`, the commands that matter there).
- `brain sources --check`: the new tool says `ok`.

## 5. No CLI: a small one in the brain

- Copy [tool-template.mjs](tool-template.mjs) to `tools/<tool>.mjs`, set its API base URL, auth header, token
  variable and vault command, and write one command per read the owner needs (output JSON). Writes only when asked,
  each behind its own command.
- The token: from its environment variable, else the vault command (`bw get password <item>`,
  `op read op://<vault>/<item>/<field>`). Never in the file, never in a note.
- Its section in sources.md: `cli: node tools/<tool>.mjs`, `check: node tools/<tool>.mjs check`, then read/write.
- Try `check` and one read for real.

## 6. Done

One line to the owner: the tool, its state (`ok`, or what they must run to log in), the commands now known.
Live data stays in the tool: answer from it, never copy it into a note.
