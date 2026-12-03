---
name: brain-skill
description: Create, improve or retire the owner's own skills - turn a procedure that worked, a request made again and again or a correction into a skill, and propose one at the end of a task when it would help. Use when asked to make or change a skill, automate a workflow, or remember how to do something (crée un skill, automatise ça, retiens la procédure, la prochaine fois fais pareil).
---

# The owner's skills

A skill is a procedure an agent loads only when a request matches its description: it keeps sessions light. A rule
that applies to every task is not a skill: it goes in AGENTS.md, under the managed block, in one line.

## When to propose one

At the end of a task, in one line (name, what it would cover, the words that would trigger it), when:
- the owner asked for the same kind of thing at least twice;
- a procedure of several steps worked and will come back (a deploy, a report, a setup);
- the owner had to correct the approach: the skill, or a rule, would have prevented it.

Create it only on their go.

## Create or change

1. List `.claude/skills/` and read the skills close to the need: extend one before adding one.
2. Name: kebab-case, what it does (`deploy-site`, `weekly-review`), never the `brain-` prefix (managed skills).
3. `.claude/skills/<name>/SKILL.md`:
   - frontmatter `name` (the folder's) and `description` (under 1024 characters): what it covers, then "Use when..."
     with the words the owner actually uses, in their languages;
   - the body: imperative steps, exact commands, the checks that prove it worked, what to ask before acting;
   - under ~150 lines. Long reference material goes in files next to it (`reference.md`), read only when a step
     needs them; a step a script does better (deterministic, repeated) is a Node script in the skill's folder.
4. Secrets: never in a skill. Name the vault item, or the CLI whose own login holds them (`sources.md`).
5. Check the description against three requests the owner might type: it must match them, and not unrelated ones.
6. Tell the owner the skill's name and how to trigger it.

## Retire

A skill unused for months, or merged into another: delete its folder (git keeps the history) and say so.

## Managed skills

`brain-*` skills belong to `brain update`: never edit them. A fix or an idea for one is proposed to the brain project
(an issue on its repository); meanwhile, an own skill can cover the gap.
