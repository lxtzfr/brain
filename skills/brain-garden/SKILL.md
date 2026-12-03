---
name: brain-garden
description: Tidy the brain - file the inbox, review what was saved lately, merge duplicates, split notes grown too big, add missing links, fix lint, flag stale projects, then commit. Runs on its own when the session start says tidying is due, or at night from the daemon; also when asked to tidy, clean up, reorganise or review the brain (range mon brain, fais le ménage, réorganise ma mémoire).
---

# Tidy the brain

Run it whole, without asking: every change is in git, and the report says what moved. Ask only about what needs the
owner's judgement (step 6), all at once, at the end. In a background agent when the session start asked for it.

1. **State**: `brain status`, `brain lint`, `git status` (uncommitted changes from another session: leave them alone,
   commit only your own paths).
2. **Inbox**: file every item of `notes/inbox/` as the brain-capture skill says (the note it belongs to, updated rather
   than duplicated), then delete the filed lines and the inbox files left empty. An item too vague to file: keep it
   and list it in the report.
3. **Review recent saves**: `git log --since="<last tidied>" --name-only` (`brain status` gives the date). Agents save
   facts without asking, so remove what turned out trivial, temporary or wrong (a passing mood, a one-off detail), and
   fix what an agent misunderstood.
4. **Structure**:
   - same subject in two notes: merge into the better-named one, rewrite the links (`brain search`, grep `[[slug]]`);
   - a note over ~200 lines or covering several subjects: split it, linking the parts;
   - notes about related things that don't link each other: add `[[slug]]` where a reader would need it;
   - a note in the wrong folder (a person under `notes/`): move it, fix the links;
   - facts copied from a live source (`sources.md` reads it): replace them with the pointer.
5. **Lint**: fix every error, and the warnings worth it (summaries first: search and the index rely on them).
6. **Flag, don't decide**: projects `status: active` with no update in 90 days, contradictions between notes, people
   or projects with no note that the notes keep mentioning, tools whose `brain sources --check` says `LOGIN` or
   `MISSING`. Each becomes one question (or the command the owner must run) for the owner.
7. **Close**: `brain index`, `brain lint` (no errors), `brain garden --done`, then commit your paths:
   `garden: <what changed, in a few words>`, then `brain backup` (pushes it).
8. **Report** in a few lines: what was filed, merged, removed and split, then the questions from step 6.
