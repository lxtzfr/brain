---
name: brain-capture
description: Save something into the brain - a fact, idea, decision, todo, preference, person or project update - in the note it belongs to, updating rather than duplicating. Use when the owner says remember, note, save, keep in mind, or shares something worth keeping (retiens, note ça, garde en mémoire, j'ai décidé, ajoute à mon brain).
---

# Capture into the brain

1. What is it? A fact about the owner (`me/`), a project update or decision (`projects/<slug>/README.md`), a person
   (`people/<slug>.md`), an idea or topic (`notes/<topic>.md`), a todo (the project's tracker when it has one, its
   note otherwise, `notes/todo.md` for the owner's own: `- [ ] <text> due:YYYY-MM-DD`, the date absolute and
   optional; the viewer's Todos page reads that format).
2. Refuse secrets: a password, token or key is never written, not even partly. Offer to name the vault item instead.
3. Live data (an issue's status, a version, a balance) is not copied: write where it lives and the command that
   reads it (`sources.md`).
4. Find the note: `brain search <key words>`. One that covers the subject gets the update, in its own section, its
   wording tightened if needed: never a second note on the same subject. A project's new subject (a feature, a
   choice of tool, a release process) gets its own `projects/<slug>/<subject>.md` (`type: subject`), linked from the
   README; a note past 80 lines is split by subject. A new repo of a project: its remote goes in the README's `repos:`.
5. Write it:
   - a new note gets the frontmatter AGENTS.md lists, a `summary` that says what the note answers;
   - `updated:` set to today on every note touched;
   - a decision: `- YYYY-MM-DD: <decision>, because <why> (rejected: <option>)`;
   - a fact that replaces an older one: replace it, don't append a contradiction;
   - link related notes with `[[slug]]`.
6. Not sure where it goes, or no time to file it: `brain capture "<text>"` (today's inbox); it gets filed later.
7. `brain lint`; `brain index` when a note was added, moved or removed.
8. Confirm in one line: what was saved, and where.

When the owner states something durable in passing (a preference, a decision, a correction of how you work, a new
project) without asking to save it, save it right away, no need to ask, and say so in one line at the end of the reply
(what, where). A `[brain] this message looks like...` line flags such a message from its words alone: you judge. Save
how the owner wants things done beyond this task (with the why they gave); not a detail of the task at hand, nor a
rule they just had written into a repo's own rules. Never a secret.
