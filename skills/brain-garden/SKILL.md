---
name: brain-garden
description: Tidy the brain - file the inbox, review what was saved lately, merge duplicates, split notes grown too big, add missing links, fix lint, translate notes into the brain's language, archive dead projects, reread the oldest notes and drop what is no longer true, then commit. Runs on its own when the session start says tidying is due, or at night from the daemon; also when asked to tidy, clean up, reorganise or review the brain (range mon brain, fais le ménage, réorganise ma mémoire).
---

# Tidy the brain

Run it whole, without asking: every change is in git, and the report says what moved. Ask only about what needs the
owner's judgement, all at once, at the end. In a background agent when the session start asked for it.

Tokens are the cost: `brain garden --plan` already found the work. Read only the notes it names (and, to merge or
link, the ones `brain search` finds for them); never browse folders or the whole history.

1. **Plan**: `brain garden --plan`. "Nothing to tidy": run `brain garden --done` and stop. Check `git status`:
   uncommitted changes from another session stay alone; commit only your own paths.
2. **Inbox**: file every item as the brain-capture skill says (the note it belongs to, updated rather than
   duplicated), then delete the filed lines and the inbox files left empty. An item too vague to file: keep it and
   list it in the report. `learned` items come from the owner's agent sessions (`brain learn`): file a clear one like
   any capture (a correction or preference in `me/`, a decision in its project's subject); one marked `learned?`, or
   one contradicting the note its `check` names, becomes a question in the report, never a decision; drop one that
   is a detail of one task (a part, a value, an address, what one feature does) rather than a correction, a lasting
   decision, a preference, a tool or account, or what a project is. Their source (agent/project, session, date) does not go into the note.
3. **Saved since the last tidying**: agents save facts without asking, so remove what turned out trivial, temporary
   or wrong (a passing mood, a one-off detail), and fix what an agent misunderstood. `git log -p -1 -- <note>` shows
   what changed when the note alone does not say.
4. **Structure**, for the notes in the plan:
   - same subject as another note: merge into the better-named one, rewrite the links (`brain search`, grep `[[slug]]`);
   - over 80 lines or several subjects, however short: split it by subject, linking the parts; never one file per
     decision or date: a subject's file holds its current state, a decision replaced is rewritten, not kept beside;
   - a project README holding decisions: it stays the hub (what, status, where, links), each subject with its
     decisions moves to `projects/<slug>/<subject>.md`; a todo found among them becomes a `- [ ]` line;
   - related notes that don't link each other: add `[[slug]]` where a reader would need it;
   - in the wrong folder (a person under `notes/`): move it, fix the links;
   - facts copied from a live source (`sources.md` reads it): replace them with the pointer.
5. **Lint**: fix every error, and the warnings worth it (summaries first: search and the index rely on them).
6. **Archive**: each project the plan lists as unchanged for 180 days: `status: archived`, `updated` today, one dated
   line saying so. It stays searchable; the owner reopens it by changing the status.
7. **Reread** the oldest notes the plan hands out, each against what newer notes say:
   - a fact no longer true: fix it, or remove it when nothing replaces it;
   - a decision replaced since: keep one dated line pointing to the new one, drop the rest;
   - a note wholly obsolete (an abandoned idea, a tool gone): delete it, fix the links; git keeps it, the report names
     it so the owner can bring it back;
   - still right: leave it as is (`brain garden --done` records it as reread).
8. **Translate** each note the plan lists as not in the brain's language: rewrite its prose (title, summary and body)
   in that language, same meaning, nothing added or dropped; keep the file name, frontmatter keys, `[[links]]`, code,
   commands, paths, names and `key:` field lines (sources.md) as they are. Only those notes: the rest wait for the
   next runs.
9. **Ask, don't decide**: active projects unchanged for 90 days (the plan's list), contradictions between notes,
   people or projects the notes keep mentioning without a note, tools whose `brain sources --check` says `LOGIN` or
   `MISSING`. Each becomes one question (or the command the owner must run).
10. **Feedback**: when the plan lists some, `brain feedback --list`. With the owner there: show them the items, and on
   their yes run `brain feedback --send`. In a scheduled run: one question in the report ("send these N suggestions
   to the brain's maintainers?"). When this skill or the plan misled you, `brain feedback "<what, what would have
   helped>"` before closing.
11. **Close**: `brain index`, `brain lint` (no errors), `brain garden --done`, then commit your paths:
    `garden: <what changed, in a few words>`, then `brain backup` (pushes it).
12. **Report** in a few lines, in the owner's language: what was filed, merged, split, translated, archived, removed and deleted,
    then the questions.
